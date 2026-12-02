import { describe, it, expect } from 'vitest'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { DrawPdf } from '../../src/core/draw/DrawPdf'
import { ZERO } from '../../src/dataset/constant/Common'
import { ControlType } from '../../src/dataset/enum/Control'
import { ElementType } from '../../src/dataset/enum/Element'
import { TextDecorationStyle } from '../../src/dataset/enum/Text'
import type { IControl } from '../../src/interface/Control'
import type { IElement } from '../../src/interface/Element'

const UNDERLINE_COLOR = '#ff0000'

async function render(control: Partial<IControl>) {
  const main: IElement[] = [
    { value: ZERO },
    {
      type: ElementType.CONTROL,
      value: '',
      control: {
        type: ControlType.TEXT,
        value: null,
        ...control
      } as IControl
    }
  ]
  const instance = new DrawPdf(
    { underlineColor: UNDERLINE_COLOR, pageNumber: { disabled: true } },
    { main }
  )
  instance.render()
  const bytes = new Uint8Array(
    instance.getPdf().output('arraybuffer') as ArrayBuffer
  )
  const doc = await getDocument({ data: bytes, verbosity: 0 }).promise
  return (await doc.getPage(1)).getOperatorList()
}

// lineTo count of every path stroked in the underline colour
async function underlineSegments(control: Partial<IControl>) {
  const opList = await render(control)
  let stroke = ''
  const stack: string[] = []
  let lines = 0
  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i]
    const args = opList.argsArray[i]
    if (fn === OPS.save) {
      stack.push(stroke)
    } else if (fn === OPS.restore) {
      stroke = stack.pop() ?? stroke
    } else if (fn === OPS.setStrokeRGBColor) {
      stroke = String(args[0]).toLowerCase()
    } else if (
      fn === OPS.constructPath &&
      args[0] !== OPS.fill &&
      stroke === UNDERLINE_COLOR
    ) {
      const coords = Array.from(args[1][0] as ArrayLike<number>)
      for (let c = 0; c < coords.length;) {
        if (coords[c] === 1) lines++
        c += coords[c] === 0 || coords[c] === 1 ? 3 : 1
      }
    }
  }
  return lines
}

// canvas-editor a431eb00 (#1530): `underline` and `textDecoration` are
// control styles, handed to the control's prefix, value and postfix.
describe('control underline', () => {
  it('draws the control underline in its textDecoration style', async () => {
    const value = [{ value: 'Underlined' }]
    const solid = await underlineSegments({ value, underline: true })
    const double = await underlineSegments({
      value,
      underline: true,
      textDecoration: { style: TextDecorationStyle.DOUBLE }
    })
    expect(solid).toBeGreaterThan(0)
    expect(double).toBe(solid * 2)
  })
})

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

// The text drawn on page 1 (glyphs of every run) and the x where the run
// holding `marker` starts, for an empty control followed by `marker`.
async function afterEmptyControl(
  placeholder: IControl['placeholder'],
  marker = 'X'
) {
  const instance = new DrawPdf(
    { pageNumber: { disabled: true } },
    {
      main: [
        { value: ZERO },
        {
          type: ElementType.CONTROL,
          value: '',
          control: {
            type: ControlType.TEXT,
            value: null,
            placeholder
          } as IControl
        },
        { value: marker }
      ]
    }
  )
  instance.render()
  const bytes = new Uint8Array(
    instance.getPdf().output('arraybuffer') as ArrayBuffer
  )
  const doc = await getDocument({ data: bytes, verbosity: 0 }).promise
  const opList = await (await doc.getPage(1)).getOperatorList()
  let x = 0
  let markerX: number | undefined
  let text = ''
  let images = 0
  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i]
    const args = opList.argsArray[i]
    if (fn === OPS.moveText) {
      x = args[0]
    } else if (fn === OPS.showText) {
      const run = (args[0] as Array<{ unicode?: string } | number>)
        .map(glyph => (typeof glyph === 'object' ? glyph.unicode || '' : ''))
        .join('')
      text += run
      if (run.includes(marker)) markerX = x
    } else if (fn === OPS.paintImageXObject) {
      images++
    }
  }
  return { text, markerX, images }
}

// The placeholder is editor-only: it is left out of the PDF and takes no room.
describe('control placeholder', () => {
  it('leaves a text placeholder out', async () => {
    const { text } = await afterEmptyControl('Type here')
    expect(text).not.toContain('Type')
  })

  // canvas-editor 11749a55 (#1528): a placeholder can be an element list
  it('leaves an image placeholder out without keeping its room', async () => {
    const image = await afterEmptyControl([
      { type: ElementType.IMAGE, value: PNG, width: 120, height: 60 }
    ])
    const text = await afterEmptyControl('Type here')
    expect(image.images).toBe(0)
    expect(image.markerX).toBeDefined()
    expect(image.markerX).toBeCloseTo(text.markerX!, 3)
  })
})
