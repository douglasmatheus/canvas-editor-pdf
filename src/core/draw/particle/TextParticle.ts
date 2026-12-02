import type { Context2d } from 'jspdf'
import type { IRenderContext } from '../../render/model/RenderContext'
import { DisplayList } from '../../render/model/DisplayList'
import { setCanvasFont, TextMeasurer } from '../../layout/TextMeasurer'
import { PUNCTUATION_LIST } from '../../../dataset/constant/Common'
import { TabStopLeader } from '../../../dataset/enum/TabStop'
import { IRowElement } from '../../../interface/Row'
import { ITextMetrics } from '../../../interface/Text'
import { DrawPdf } from '../DrawPdf'
import { DeepRequired } from '../../../interface/Common'
import { IElement } from '../../../interface/Element'
import { IEditorOption } from '../../../interface/Editor'
import { ElementType } from '../../../dataset/enum/Element'
import { RenderMode } from '../../../dataset/enum/Editor'
// canvas-editor-pdf: see _renderDirectional
import { RowFlex } from '../../../dataset/enum/Row'
import { JOINING_SCRIPT_REG } from '../../../utils/script'
import { TextDirection } from '../../../dataset/enum/TextDirection'
import {
  isControlOptionGap,
  NativeTextShaper
} from '../../bidi/shape/NativeTextShaper'
import { BidiResolver } from '../../bidi/resolver/BidiResolver'
import { getBidiRunDirection } from '../../bidi/resolver/BidiGeometry'
import { ResolvedTextDirection } from '../../bidi/types'

export interface IMeasureWordResult {
  width: number
  endElement: IElement | null
}

interface IDirectionRecord {
  element: IRowElement
  x: number
  y: number
}

export class TextParticle {
  private draw: DrawPdf
  private options: DeepRequired<IEditorOption>

  private ctx2d: IRenderContext
  private curX: number
  private curY: number
  private text: string
  private bold?: boolean
  // private size: number
  private italic?: boolean
  private curStyle: string
  private curColor?: string
  private curDirection: TextDirection = TextDirection.LTR
  private directionRecords: IDirectionRecord[]
  private textMeasurer: TextMeasurer
  private nativeTextShaper: NativeTextShaper | null = null
  private bidiResolver: BidiResolver | null = null

  constructor(draw: DrawPdf) {
    this.draw = draw
    this.options = draw.getOptions()
    this.ctx2d = new DisplayList()
    this.curX = -1
    this.curY = -1
    this.text = ''
    this.bold = false
    // this.size = this.options.defaultSize
    this.italic = false
    this.curStyle = ''
    this.directionRecords = []
    this.textMeasurer = draw.getTextMeasurer()
  }

  public measureBasisWord(
    ctx2d: Context2d | IRenderContext,
    font: string
  ): ITextMetrics {
    return this.textMeasurer.measureBasis(font, this._getMeasureCtx(ctx2d))
  }

  public measureWord(
    ctx2d: Context2d | IRenderContext,
    elementList: IElement[],
    curIndex: number
  ): IMeasureWordResult {
    const LETTER_REG = this.draw.getLetterReg()
    let width = 0
    let endElement: IElement | null = null
    let i = curIndex
    while (i < elementList.length) {
      const element = elementList[i]
      if (
        (element.type && element.type !== ElementType.TEXT) ||
        !LETTER_REG.test(element.value)
      ) {
        endElement = element
        break
      }
      const direction =
        element.direction ?? this.options.defaultDirection ?? TextDirection.LTR
      width +=
        direction === TextDirection.LTR
          ? this.measureText(ctx2d, element).width
          : this.measureTextInContext(ctx2d, elementList, i, direction)
      i++
    }
    return {
      width,
      endElement
    }
  }

  public measurePunctuationWidth(
    ctx2d: Context2d | IRenderContext,
    element: IElement
  ): number {
    if (!element || !PUNCTUATION_LIST.includes(element.value)) return 0
    ctx2d.font = this.draw.getFont(element)
    return this.measureText(ctx2d, element).width
  }

  public measureText(
    ctx2d: Context2d | IRenderContext,
    element: IElement
  ): ITextMetrics {
    return this.textMeasurer.measure(
      element.value === `\n` ? { ...element, value: '' } : element,
      ctx2d.font,
      this._getMeasureCtx(ctx2d)
    )
  }

  public measureTextInContext(
    ctx2d: Context2d | IRenderContext,
    elementList: IElement[],
    index: number,
    direction: TextDirection
  ): number {
    this.nativeTextShaper ??= new NativeTextShaper()
    return this.nativeTextShaper.measureElement(
      this._getMeasureCtx(ctx2d),
      elementList,
      index,
      element => this.draw.getFont(element),
      direction
    )
  }

  public clearNativeTextShaperCache(): void {
    this.nativeTextShaper?.clear()
  }

  // canvas-editor-pdf: upstream measures on the very canvas its caller just
  // set the font on. ctx2d here is jsPDF's Context2d (or a DisplayList), which
  // can't measure, so carry its font over to the platform measuring canvas.
  private _getMeasureCtx(
    ctx2d: Context2d | IRenderContext
  ): CanvasRenderingContext2D {
    const measureCtx = this.draw.getFakeCtx()
    setCanvasFont(measureCtx, ctx2d.font)
    return measureCtx
  }

  public getBasisWordBoundingBoxAscent(
    ctx2d: Context2d | IRenderContext,
    font: string
  ): number {
    return this.measureBasisWord(ctx2d, font).actualBoundingBoxAscent
  }

  public complete() {
    this._render()
    this.text = ''
    // 默认 LTR 高频刷新复用同一数组，避免每次 complete 都产生新分配
    this.directionRecords.length = 0
  }

  // 制表位前导符：TAB 推进空隙的点线/连字符/下划线填充
  public renderTabLeader(
    ctx: IRenderContext,
    element: IRowElement,
    x: number,
    y: number
  ) {
    const leader = element.tabLeader
    const width = element.metrics.width
    if (!width || !leader || leader === TabStopLeader.NONE) return
    const { scale, defaultColor, underlineColor } = this.options
    ctx.save()
    if (leader === TabStopLeader.UNDERLINE) {
      // 与文本下划线同位同粗
      ctx.strokeStyle = element.color || underlineColor
      ctx.lineWidth = scale
      const adjustY = Math.floor(y + 2 * ctx.lineWidth) + 0.5
      ctx.beginPath()
      ctx.moveTo(x, adjustY)
      ctx.lineTo(x + width, adjustY)
      ctx.stroke()
    } else {
      const char = leader === TabStopLeader.DOT ? '.' : '-'
      ctx.font = element.style
      ctx.fillStyle = element.color || defaultColor
      const charWidth =
        this.textMeasurer.measureText(char, ctx.font).width * scale
      if (charWidth > 0) {
        // 整串一次绘制，避免逐字符 fillText 的绘制开销
        const count = Math.floor(width / charWidth)
        if (count > 0) {
          const text = char.repeat(count)
          const textWidth =
            this.textMeasurer.measureText(text, ctx.font).width * scale
          ctx.fillText(text, x + (width - textWidth) / 2, y)
        }
      }
    }
    ctx.restore()
  }

  public record(
    ctx2d: IRenderContext,
    element: IRowElement,
    x: number,
    y: number
  ) {
    this.ctx2d = ctx2d
    const direction =
      element.direction ?? this.options.defaultDirection ?? TextDirection.LTR
    // canvas-editor-pdf: differs from upstream, where only an element with a
    // direction other than LTR is directional. Here every element of a row
    // that has a direction is: drawRow gives it its bidi level, which is how
    // it is told apart. That is for the LTR elements of a left-to-right row
    // holding right-to-left text, which LayoutEngine gives direction LTR (see
    // _setRowDirection), so their Hebrew or Arabic words are drawn in visual
    // order. In an RTL or AUTO row it also takes in an element without a
    // direction of its own (the leading ZERO, which draws nothing), which
    // Position has already placed in visual order anyway.
    const isBidiRowElement = element.bidiLevel !== undefined
    // 普通 LTR 兼容模式保持逐元素立即绘制；方向文本必须保留完整 run
    if (
      this.options.renderMode === RenderMode.COMPATIBILITY &&
      direction === TextDirection.LTR &&
      !isBidiRowElement
    ) {
      if (this.directionRecords.length) this.complete()
      this._setCurXY(x, y)
      this.text = element.value
      this.curStyle = element.style
      this.curColor = element.color
      this.bold = element.bold
      // this.size = element.size || this.options.defaultSize
      this.italic = element.italic
      this.complete()
      return
    }
    const isDirectional = direction !== TextDirection.LTR || isBidiRowElement
    if (this.text && isDirectional !== !!this.directionRecords.length) {
      this.complete()
    }
    // 主动完成的重设起始点
    if (!this.text) {
      this._setCurXY(x, y)
      this.curDirection = direction
    }
    if (isDirectional) {
      const hasLayoutBoundary =
        element.left ||
        element.width ||
        (element.letterSpacing && !isControlOptionGap(element))
      if (this.text && hasLayoutBoundary) {
        this.complete()
        this._setCurXY(x, y)
        this.curDirection = direction
      }
      this.directionRecords.push({ element, x, y })
      this.curX = Math.min(this.curX, x)
      this.text += element.value
      this.curStyle = element.style
      this.curColor = element.color
      return
    }
    // canvas-editor-pdf: differs from upstream, which fills a run of elements
    // that share a style and colour at once. Here the layout measures text on
    // the platform canvas but jsPDF draws it, and the two do not agree on
    // every width (a family or face jsPDF lacks falls back to another font,
    // and so on), so a run would drift from the places the layout gave its
    // letters. Each element is filled on its own, at its place. Directional
    // text keeps runs (above): it is shaped and reordered as a whole. This
    // used to happen by accident: the style was stored lowercased and never
    // matched again, so a family named in lowercase ('arial') drew runs.
    if (this.text) {
      this.complete()
      this._setCurXY(x, y)
    }
    this.text += element.value
    this.curStyle = element.style
    this.curColor = element.color
    this.bold = element.bold
    this.italic = element.italic
  }

  private _setCurXY(x: number, y: number) {
    this.curX = x
    this.curY = y
  }

  private _resolveDirection(): ResolvedTextDirection {
    if (this.curDirection === TextDirection.AUTO) {
      return (this.bidiResolver ??= new BidiResolver()).resolveDirection(
        this.text,
        this.curDirection
      )
    }
    return this.curDirection === TextDirection.RTL
      ? TextDirection.RTL
      : TextDirection.LTR
  }

  private _setDirectionState(
    direction: ResolvedTextDirection,
    style: string,
    color?: string
  ): void {
    // canvas-editor-pdf: jsPDF picks the face through setFont, as _render does
    const [fontStyle, fontFamily] = style.toLowerCase().split('px ')
    this.ctx2d.font = style.toLowerCase()
    this.ctx2d.setFont(
      fontFamily,
      /\bitalic\b/.test(fontStyle) ? 'italic' : '',
      /\bbold\b/.test(fontStyle) ? 'bold' : 'normal'
    )
    this.ctx2d.fillStyle = color || this.options.defaultColor
    this.ctx2d.direction = direction
    this.ctx2d.textAlign = 'left'
  }

  private _fillText(text: string, x: number, y: number): void {
    this.ctx2d.fillText(text, x, y)
  }

  private _renderDirectional(direction: ResolvedTextDirection): void {
    const records = this.directionRecords
    // canvas-editor-pdf: differs from upstream. A justified directional row
    // is stretched by widening its spaces (justifyDirectionalText), but a run
    // is filled as one string with natural spaces, so the whole stretch of a
    // run piles up at its end. Where the text has no joining script, a space
    // of a justified row ends the run and is not filled (it draws nothing):
    // each word is filled at the place the layout gives it, which is exact
    // there. Arabic-script text keeps whole runs, as upstream: its letters
    // join, and NativeTextShaper may only get a run's total width right.
    const canSplitAtSpace = !records.some(record =>
      JOINING_SCRIPT_REG.test(record.element.value)
    )
    const isJustifiedSpace = (record: IDirectionRecord) =>
      canSplitAtSpace &&
      (record.element.rowFlex === RowFlex.JUSTIFY ||
        record.element.rowFlex === RowFlex.ALIGNMENT) &&
      /^\s+$/u.test(record.element.value)
    let start = 0
    while (start < records.length) {
      const first = records[start]
      const element = first.element
      if (isJustifiedSpace(first)) {
        start++
        continue
      }
      let end = start + 1
      while (end < records.length) {
        const previous = records[end - 1]
        const current = records[end]
        if (
          current.element.style !== element.style ||
          current.element.bidiLevel !== previous.element.bidiLevel ||
          isJustifiedSpace(current)
        ) {
          break
        }
        if (current.element.bidiLevel === undefined) {
          const previousWidth = previous.element.metrics.width
          const currentWidth = current.element.metrics.width
          const isAdjacent =
            Math.abs(previous.x + previousWidth - current.x) < 0.01 ||
            Math.abs(current.x + currentWidth - previous.x) < 0.01
          if (!isAdjacent) break
        }
        end++
      }
      let text = ''
      let minX = Infinity
      const firstColor = element.color || this.options.defaultColor
      let hasMultipleColors = false
      for (let i = start; i < end; i++) {
        const record = records[i]
        text += record.element.justifyValue ?? record.element.value
        minX = Math.min(minX, record.x)
        const color = record.element.color || this.options.defaultColor
        if (color !== firstColor) hasMultipleColors = true
      }
      const lastElement = records[end - 1].element
      const runDirection = getBidiRunDirection(element.bidiLevel, direction)
      // RTL 选项尾部间距位于视觉左缘，绘制时让出间距但保留完整连写
      const trailingOptionGap =
        direction === TextDirection.RTL && isControlOptionGap(lastElement)
          ? (lastElement.letterSpacing || 0) * this.options.scale
          : 0
      const x = minX + trailingOptionGap
      if (!hasMultipleColors) {
        this.ctx2d.save()
        this._setDirectionState(runDirection, element.style, element.color)
        // 同一行可能拆成多个 run，每个 run 使用自己的首元素作为稳定来源
        this._fillText(text, x, first.y)
        this.ctx2d.restore()
      } else {
        // 颜色不是字体整形边界：完整 run 重复绘制并裁剪到各颜色元素
        const colorGroups = new Map<string, IDirectionRecord[]>()
        for (let i = start; i < end; i++) {
          const record = records[i]
          const color = record.element.color || this.options.defaultColor
          const colorGroup = colorGroups.get(color) || []
          colorGroup.push(record)
          colorGroups.set(color, colorGroup)
        }
        for (const [color, colorGroup] of colorGroups) {
          this.ctx2d.save()
          this._setDirectionState(runDirection, element.style, color)
          this.ctx2d.beginPath()
          for (const record of colorGroup) {
            const { metrics } = record.element
            const height = metrics.height * 2
            this.ctx2d.rect(
              record.x,
              record.y - metrics.boundingBoxAscent - metrics.height,
              metrics.width,
              height + metrics.height
            )
          }
          this.ctx2d.clip()
          this.ctx2d.fillText(text, x, first.y)
          this.ctx2d.restore()
        }
      }
      start = end
    }
  }

  private _render() {
    if (!this.text || !~this.curX || !~this.curY) return
    if (this.directionRecords.length) {
      this._renderDirectional(this._resolveDirection())
      return
    }
    this.ctx2d.save()
    // if (this.curStyle.includes('Microsoft YaHei')) {
    //   this.curStyle = this.curStyle.replace('Microsoft YaHei', 'Yahei')
    // }
    // canvas-editor-pdf: jsPDF picks the face through setFont. (No second
    // save here, as upstream: one used to be left open on every fill.)
    const style = this.curStyle.toLowerCase()
    this.ctx2d.font = style
    const fontWeight = this.bold ? 'bold' : 'normal'
    const fontItalic = this.italic ? 'italic' : ''
    this.ctx2d.setFont(style.split('px ')[1], fontItalic, fontWeight)
    this.ctx2d.fillStyle = this.curColor || this.options.defaultColor
    this._fillText(this.text, this.curX, this.curY)
    this.ctx2d.restore()
  }
}
