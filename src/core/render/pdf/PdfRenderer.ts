import type { Context2d, jsPDF } from 'jspdf'
import { DisplayList, IRenderMethodName } from '../model/DisplayList'
import { IRenderPattern } from '../model/RenderContext'
import { fillTextWithMarks, hasCombiningMark } from './CombiningMark'
import { RIGHT_TO_LEFT_REG } from '../../../utils/script'

// jsPDF document calls recorded alongside the Context2d ones
const DOCUMENT_METHOD_LIST: IRenderMethodName[] = [
  'setFont',
  'setGState',
  'setCharSpace',
  'addImage'
]

// Context2d methods that leave the path with a current point (see the
// lineTo branch in render)
const PATH_METHOD_LIST: IRenderMethodName[] = [
  'moveTo',
  'lineTo',
  'arc',
  'quadraticCurveTo',
  'bezierCurveTo',
  'rect',
  'closePath'
]

// From upstream's feature/pdf PdfCanvas (44584893): jsPDF's context2d can't
// parse an unquoted multi-word family ('16px Microsoft YaHei') and falls back
// to its default font, which garbles CJK text. Quote the family.
function quoteFontFamily(value: string): string {
  const pxIndex = value.indexOf('px ')
  if (~pxIndex) {
    const prefix = value.slice(0, pxIndex + 2)
    let family = value.slice(pxIndex + 3).trim()
    if (
      family.includes(' ') &&
      !family.startsWith('"') &&
      !family.startsWith("'")
    ) {
      family = `"${family}"`
    }
    return `${prefix} ${family}`
  }
  return value
}

// Canvas transform [a, b, c, d, e, f], tracked while replaying (see
// _drawRotatedImage)
type IMatrix = [number, number, number, number, number, number]

// Canvas state jsPDF's context2d does not keep, tracked while replaying
interface IReplayState {
  matrix: IMatrix
  direction?: CanvasDirection
  font?: string
}

type IBidiDirection = 'ltr' | 'rtl'

// jsPDF's bidi engine options for text() (see _fillDirectionalText)
const BIDI_OPTIONS: Record<IBidiDirection, object> = {
  ltr: {
    isInputVisual: false,
    isOutputVisual: true,
    isInputRtl: false,
    isOutputRtl: false,
    isSymmetricSwapping: true
  },
  rtl: {
    isInputVisual: false,
    isOutputVisual: true,
    isInputRtl: true,
    isOutputRtl: false,
    isSymmetricSwapping: true
  }
}

// A PDF text string: UTF-16BE with its byte order mark, as hex
function toPdfTextString(text: string): string {
  let hex = 'FEFF'
  for (let i = 0; i < text.length; i++) {
    hex += text.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')
  }
  return `<${hex}>`
}

export class PdfRenderer {
  public render(ctx: Context2d, pdf: jsPDF, displayList: DisplayList): void {
    const operations = displayList.getOperations()
    let state: IReplayState = { matrix: [1, 0, 0, 1, 0, 0] }
    const stateStack: IReplayState[] = []
    let hasCurrentPoint = false
    let previousFillText: unknown[] | null = null
    for (let i = 0; i < operations.length; i++) {
      const operation = operations[i]
      const matrix = state.matrix
      const isFirstPoint = operation.type === 'lineTo' && !hasCurrentPoint
      if (operation.type === 'beginPath') {
        hasCurrentPoint = false
      } else if (
        operation.type !== 'set' &&
        PATH_METHOD_LIST.includes(operation.type)
      ) {
        hasCurrentPoint = true
      }
      if (operation.type === 'save') {
        stateStack.push(state)
      } else if (operation.type === 'restore') {
        state = stateStack.pop() || { matrix: [1, 0, 0, 1, 0, 0] }
      } else if (operation.type === 'translate') {
        const [x, y] = operation.args as number[]
        const [a, b, c, d, e, f] = matrix
        state = {
          ...state,
          matrix: [a, b, c, d, e + a * x + c * y, f + b * x + d * y]
        }
      } else if (operation.type === 'rotate') {
        const [angle] = operation.args as number[]
        const [a, b, c, d, e, f] = matrix
        const cos = Math.cos(angle)
        const sin = Math.sin(angle)
        state = {
          ...state,
          matrix: [
            a * cos + c * sin,
            b * cos + d * sin,
            c * cos - a * sin,
            d * cos - b * sin,
            e,
            f
          ]
        }
      } else if (operation.type === 'scale') {
        const [x, y] = operation.args as number[]
        const [a, b, c, d, e, f] = matrix
        state = { ...state, matrix: [a * x, b * x, c * y, d * y, e, f] }
      }
      if (
        operation.type === 'drawImage' &&
        (state.matrix[1] || state.matrix[2])
      ) {
        this._drawRotatedImage(ctx, pdf, state.matrix, operation.args)
        continue
      }
      if (operation.type === 'fillText') {
        const args = operation.args
        // TextParticle paints a run of several colours by filling the whole
        // run once per colour, clipped to that colour's letters
        const isRepeat =
          !!previousFillText &&
          args.length === previousFillText.length &&
          args.every((arg, index) => arg === previousFillText![index])
        this._fillText(ctx, pdf, state.direction, args, isRepeat)
        previousFillText = args
        continue
      }
      if (operation.type === 'set') {
        const value = operation.value
        if (operation.property === 'font') {
          ctx.font = quoteFontFamily(value as string)
          state = { ...state, font: value as string }
          this._setExactFontSize(pdf, value as string)
          continue
        }
        if (operation.property === 'direction') {
          state = { ...state, direction: value as CanvasDirection }
          continue
        }
        ;(ctx as any)[operation.property] = this._isRenderPattern(value)
          ? (ctx as any).createPattern(value.image, value.repetition)
          : value
      } else if (DOCUMENT_METHOD_LIST.includes(operation.type)) {
        ;(pdf as any)[operation.type](...operation.args)
      } else if (isFirstPoint) {
        // A canvas treats a lineTo with no current point as a moveTo (the
        // wavy underline starts its path that way); jsPDF's context2d records
        // a line from nowhere and throws when the path is stroked.
        ;(ctx as any).moveTo(...operation.args)
      } else if (operation.type === 'rect') {
        // From upstream's feature/pdf DisplayListReplayer: jsPDF's rect never
        // closes the path (it retraces the top edge instead), so the corner
        // where it starts is left unjoined. Draw it as a closed path.
        const [x, y, width, height] = operation.args as number[]
        ctx.moveTo(x, y)
        ctx.lineTo(x + width, y)
        ctx.lineTo(x + width, y + height)
        ctx.lineTo(x, y + height)
        ctx.closePath()
      } else {
        ;(ctx as any)[operation.type](...operation.args)
      }
      // jsPDF's context2d restore sets the saved font again, size rounded
      if (operation.type === 'restore' && state.font) {
        this._setExactFontSize(pdf, state.font)
      }
    }
  }

  // jsPDF's context2d sets the font size in whole points, rounded down
  // (Math.floor(px * scaleFactor)): 18px became 13pt instead of 13.5, so text
  // came out smaller than the layout measured it and a run fell short of its
  // place. Set the exact size after it.
  private _setExactFontSize(pdf: jsPDF, font: string): void {
    const size = /(\d*\.?\d+)px/.exec(font)
    if (size) pdf.setFontSize(Number(size[1]) * pdf.internal.scaleFactor)
  }

  private _fillText(
    ctx: Context2d,
    pdf: jsPDF,
    direction: CanvasDirection | undefined,
    args: unknown[],
    isRepeat: boolean
  ): void {
    const text = args[0]
    // a canvas resolves direction 'inherit' to ltr when it has no element
    const bidiDirection: IBidiDirection = direction === 'rtl' ? 'rtl' : 'ltr'
    // jsPDF writes right-to-left text in visual order and Arabic in
    // presentation forms, and CombiningMark.ts draws marks apart from their
    // letters, so copying from the PDF would not give the text back. Mark it
    // with the text it stands for (a repeat stands for nothing: its text was
    // given by the first fill).
    const hasActualText =
      typeof text === 'string' && RIGHT_TO_LEFT_REG.test(text)
    if (hasActualText) {
      ;(pdf.internal as any).write(
        `/Span <</ActualText ${toPdfTextString(isRepeat ? '' : text)}>> BDC`
      )
    }
    try {
      if (
        !hasCombiningMark(text) ||
        !this._fillTextWithMarks(ctx, pdf, bidiDirection, args)
      ) {
        this._fillDirectionalText(ctx, pdf, bidiDirection, args)
      }
    } finally {
      if (hasActualText) (pdf.internal as any).write('EMC')
    }
  }

  // jsPDF's context2d has no direction: text() runs every string through its
  // bidi engine with the base direction guessed from the first strong
  // character and the input taken as already visual, which leaves an RTL
  // string in logical order. Tell the engine what a canvas knows from
  // ctx.direction — logical input, this base direction — for this call only.
  // (Arabic shaping happens before, on the logical string, as usual.)
  private _fillDirectionalText(
    ctx: Context2d,
    pdf: jsPDF,
    direction: IBidiDirection,
    args: unknown[]
  ): void {
    const pdfText = pdf.text
    pdf.text = function (this: jsPDF, ...textArgs: any[]) {
      textArgs[3] = { ...textArgs[3], ...BIDI_OPTIONS[direction] }
      return (pdfText as any).apply(this, textArgs)
    } as jsPDF['text']
    try {
      ;(ctx as any).fillText(...args)
    } finally {
      pdf.text = pdfText
    }
  }

  // Hebrew points and Arabic harakat: see CombiningMark.ts
  private _fillTextWithMarks(
    ctx: Context2d,
    pdf: jsPDF,
    direction: IBidiDirection,
    args: unknown[]
  ): boolean {
    const [text, x, y] = args as [string, number, number]
    return fillTextWithMarks(
      ctx,
      pdf,
      text,
      x,
      y,
      BIDI_OPTIONS[direction],
      letters => this._fillDirectionalText(ctx, pdf, direction, [letters, x, y])
    )
  }

  // jsPDF's context2d drawImage drops the rotation from the transform: it
  // places the image with the rest of the matrix and hands the angle to
  // addImage, which turns it about its bottom-left corner. Draw it with the
  // translation and scale only, inside a PDF transform that turns the page
  // about the canvas origin (e, f) — the same result as the full matrix.
  private _drawRotatedImage(
    ctx: Context2d,
    pdf: jsPDF,
    matrix: IMatrix,
    args: unknown[]
  ): void {
    const [a, b, c, d, e, f] = matrix
    const angle = Math.atan2(b, a)
    const scaleX = Math.hypot(a, b)
    const scaleY = Math.hypot(c, d)
    const k = pdf.internal.scaleFactor
    const pivotX = e * k
    const pivotY = pdf.internal.pageSize.getHeight() * k - f * k
    // canvas y points down, PDF y up: a clockwise turn on the canvas is a
    // rotation by -angle in PDF space
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    ctx.save()
    ctx.setTransform(scaleX, 0, 0, scaleY, e, f)
    pdf.saveGraphicsState()
    pdf.setCurrentTransformationMatrix(
      pdf.Matrix(
        cos,
        -sin,
        sin,
        cos,
        pivotX - cos * pivotX - sin * pivotY,
        pivotY + sin * pivotX - cos * pivotY
      )
    )
    ;(ctx as any).drawImage(...args)
    pdf.restoreGraphicsState()
    ctx.restore()
  }

  private _isRenderPattern(value: unknown): value is IRenderPattern {
    return (
      typeof value === 'object' &&
      value !== null &&
      'type' in value &&
      value.type === 'pattern'
    )
  }
}
