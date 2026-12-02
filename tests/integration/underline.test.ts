import { describe, it, expect } from 'vitest'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { DrawPdf } from '../../src/core/draw/DrawPdf'
import { ZERO } from '../../src/dataset/constant/Common'
import { TextDecorationStyle } from '../../src/dataset/enum/Text'

// pdf.js flat path data: 0 = moveTo (x, y), 1 = lineTo (x, y)
const MOVE_TO = 0
const LINE_TO = 1

const UNDERLINE_COLOR = '#ff0000'

// Path ops of every path stroked in the underline colour on page 1.
async function underlinePaths(style: TextDecorationStyle) {
  const instance = new DrawPdf(
    { underlineColor: UNDERLINE_COLOR, pageNumber: { disabled: true } },
    {
      main: [
        { value: ZERO },
        ...[...'Wavy underline'].map(value => ({
          value,
          underline: true,
          textDecoration: { style }
        }))
      ]
    }
  )
  instance.render()
  const bytes = new Uint8Array(
    instance.getPdf().output('arraybuffer') as ArrayBuffer
  )
  const doc = await getDocument({ data: bytes, verbosity: 0 }).promise
  const opList = await (await doc.getPage(1)).getOperatorList()
  const paths: number[][] = []
  let stroke = ''
  const stack: string[] = []
  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i]
    const args = opList.argsArray[i]
    if (fn === OPS.save) {
      stack.push(stroke)
    } else if (fn === OPS.restore) {
      stroke = stack.pop() ?? stroke
    } else if (fn === OPS.setStrokeRGBColor) {
      stroke = String(args[0]).toLowerCase()
    } else if (fn === OPS.constructPath && stroke === UNDERLINE_COLOR) {
      const data = Array.from(args[1][0] as ArrayLike<number>)
      const ops: number[] = []
      for (let c = 0; c < data.length;) {
        ops.push(data[c])
        c += data[c] === MOVE_TO || data[c] === LINE_TO ? 3 : 7
      }
      paths.push(ops)
    }
  }
  return paths
}

// Underline._drawWave (copied from upstream) starts its path with lineTo, which
// a canvas takes as a moveTo; PdfRenderer replays it that way for jsPDF.
describe('wavy underline', () => {
  it('draws the wave as one path starting with a moveTo', async () => {
    const paths = await underlinePaths(TextDecorationStyle.WAVY)
    expect(paths).toHaveLength(1)
    const [wave] = paths
    expect(wave[0]).toBe(MOVE_TO)
    expect(wave.length).toBeGreaterThan(20)
    expect(wave.slice(1).every(op => op === LINE_TO)).toBe(true)
  })
})
