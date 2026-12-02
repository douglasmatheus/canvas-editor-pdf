import { describe, it, expect } from 'vitest'
import { resolve } from 'node:path'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { DrawPdf } from '../../src/core/draw/DrawPdf'
import { ZERO } from '../../src/dataset/constant/Common'
import { ElementType } from '../../src/dataset/enum/Element'
import { RowFlex } from '../../src/dataset/enum/Row'
import { TextDirection } from '../../src/dataset/enum/TextDirection'
import type { IEditorOption } from '../../src/interface/Editor'
import type { IElement } from '../../src/interface/Element'

interface IRun {
  x: number
  y: number
  text: string
}

// Every text run drawn on page 1, as painted: its start (Td) in PDF points
// and its glyphs in content-stream order, i.e. left to right on the page.
async function render(main: IElement[], options: IEditorOption = {}) {
  const instance = new DrawPdf(
    { pageNumber: { disabled: true }, ...options },
    { main },
    { loadDefaultFonts: true, fontSource: { dir: resolve('public/font') } }
  )
  await instance.defaultFontsLoadedPromise
  instance.render()
  const bytes = new Uint8Array(
    instance.getPdf().output('arraybuffer') as ArrayBuffer
  )
  const doc = await getDocument({ data: bytes, verbosity: 0 }).promise
  const page = await doc.getPage(1)
  const opList = await page.getOperatorList()
  const runs: IRun[] = []
  let x = 0
  let y = 0
  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i]
    const args = opList.argsArray[i]
    if (fn === OPS.moveText) {
      x = args[0]
      y = args[1]
    } else if (fn === OPS.showText) {
      const text = (args[0] as Array<{ unicode?: string } | number>)
        .map(glyph => (typeof glyph === 'object' ? glyph.unicode || '' : ''))
        .join('')
      if (text.trim()) runs.push({ x, y, text })
    }
  }
  // pdf points per editor pixel
  const ratio = page.view[2] / instance.getWidth()
  return { runs, ratio, pageWidth: page.view[2], instance }
}

// The text of one line as seen on the page, left to right.
function visualLine(runs: IRun[]): string {
  return [...runs]
    .sort((a, b) => a.x - b.x)
    .map(run => run.text)
    .join('')
}

const rtl = (value: string, extra: Partial<IElement> = {}): IElement[] =>
  [...value].map(char => ({
    value: char,
    font: 'Arial',
    direction: TextDirection.RTL,
    ...extra
  }))

// canvas-editor 860459c9 (#451): `direction` on elements and
// `options.defaultDirection`. A right-to-left row is laid out from the right
// margin, and each run is painted in visual order.
describe('bidi text', () => {
  it('paints a Hebrew word right to left from the right margin', async () => {
    const { runs, ratio, pageWidth } = await render([
      { value: ZERO, direction: TextDirection.RTL },
      ...rtl('שלום')
    ])
    // ם is the last letter, so it is painted leftmost
    expect(visualLine(runs)).toBe('םולש')
    // the row hugs the right margin (default margins: 100px)
    const rightMargin = 100 * ratio
    expect(runs[0].x).toBeGreaterThan(pageWidth / 2)
    expect(runs[0].x).toBeLessThan(pageWidth - rightMargin)
  })

  it('keeps numbers left to right inside a right-to-left row', async () => {
    const { runs } = await render([
      { value: ZERO, direction: TextDirection.RTL },
      ...rtl('שלום 123')
    ])
    expect(visualLine(runs).replace(/\s/g, '')).toBe('123םולש')
  })

  it('mirrors brackets in a right-to-left run', async () => {
    const { runs } = await render([
      { value: ZERO, direction: TextDirection.RTL },
      ...rtl('(שלום)')
    ])
    expect(visualLine(runs)).toBe('(םולש)')
  })

  it('shapes Arabic and paints it right to left', async () => {
    const { runs } = await render([
      { value: ZERO, direction: TextDirection.RTL },
      ...rtl('مرحبا')
    ])
    // presentation forms, left to right: final alef, medial beh, initial
    // hah, final reh, initial meem
    expect(visualLine(runs)).toBe('ﺎﺒﺣﺮﻣ')
  })

  it('applies options.defaultDirection to elements without one', async () => {
    const { runs } = await render(
      [
        { value: ZERO },
        ...[...'שלום'].map(value => ({ value, font: 'Arial' }))
      ],
      { defaultDirection: TextDirection.RTL }
    )
    expect(visualLine(runs)).toBe('םולש')
  })

  it('aligns RowFlex.START right and RowFlex.END left in a right-to-left row', async () => {
    const start = await render([
      { value: ZERO, direction: TextDirection.RTL, rowFlex: RowFlex.START },
      ...rtl('שלום', { rowFlex: RowFlex.START })
    ])
    const end = await render([
      { value: ZERO, direction: TextDirection.RTL, rowFlex: RowFlex.END },
      ...rtl('שלום', { rowFlex: RowFlex.END })
    ])
    expect(start.runs[0].x).toBeGreaterThan(start.pageWidth / 2)
    expect(end.runs[0].x).toBeLessThan(end.pageWidth / 2)
  })

  it('mirrors the columns of a right-to-left table', async () => {
    // (a table without its own direction follows its first cell's)
    const cell = (value: string, direction?: TextDirection) => ({
      colspan: 1,
      rowspan: 1,
      value: [{ value, font: 'Arial', direction }]
    })
    const table = (direction?: TextDirection): IElement[] => [
      { value: ZERO },
      {
        type: ElementType.TABLE,
        value: '',
        direction,
        colgroup: [{ width: 100 }, { width: 100 }],
        trList: [
          { height: 40, tdList: [cell('א', direction), cell('ב', direction)] }
        ]
      },
      { value: ZERO }
    ]
    const x = (runs: IRun[], text: string) =>
      runs.find(run => run.text === text)!.x
    const ltr = (await render(table())).runs
    const rtlTable = (await render(table(TextDirection.RTL))).runs
    // first column on the left, then on the right
    expect(x(ltr, 'א')).toBeLessThan(x(ltr, 'ב'))
    expect(x(rtlTable, 'א')).toBeGreaterThan(x(rtlTable, 'ב'))
  })

  it('puts line numbers right of the text on a right-to-left page', async () => {
    const options = { lineNumber: { disabled: false } }
    const main = [{ value: ZERO }, ...rtl('שלום')]
    const number = (runs: IRun[]) => runs.find(run => run.text === '1')!.x
    const ltrPage = await render(main, options)
    const rtlPage = await render(main, {
      ...options,
      defaultDirection: TextDirection.RTL
    })
    expect(number(ltrPage.runs)).toBeLessThan(ltrPage.pageWidth / 2)
    expect(number(rtlPage.runs)).toBeGreaterThan(rtlPage.pageWidth / 2)
  })
})

const plain = (value: string, extra: Partial<IElement> = {}): IElement[] =>
  [...value].map(char => ({ value: char, font: 'Arial', ...extra }))

// canvas-editor-pdf only: in the editor a browser canvas reorders a Hebrew or
// Arabic word inside a left-to-right paragraph by itself; jsPDF does not, so
// LayoutEngine sends such a row down the bidi path (_setRowDirection).
describe('right-to-left words in a left-to-right paragraph', () => {
  it('paints a Hebrew word right to left without any direction', async () => {
    const { runs } = await render([{ value: ZERO }, ...plain('a שלום b')])
    expect(visualLine(runs).replace(/\s/g, '')).toBe('aםולשb')
  })

  it('does the same with direction ltr', async () => {
    const ltr = { direction: TextDirection.LTR }
    const { runs } = await render([
      { value: ZERO, ...ltr },
      ...plain('a שלום b', ltr)
    ])
    expect(visualLine(runs).replace(/\s/g, '')).toBe('aםולשb')
  })

  it('lays an Arabic word out as an auto paragraph does', async () => {
    // measured inside its word: measured letter by letter the Arabic word is
    // narrower than drawn and runs into the next one
    const text = 'a محمد no'
    const implicit = await render([{ value: ZERO }, ...plain(text)])
    const auto = { direction: TextDirection.AUTO }
    const explicit = await render([
      { value: ZERO, ...auto },
      ...plain(text, auto)
    ])
    const x = (runs: IRun[], value: string) =>
      runs.find(run => run.text.includes(value))!.x
    expect(x(implicit.runs, 'no')).toBeCloseTo(x(explicit.runs, 'no'), 0)
  })

  it('leaves a paragraph without right-to-left text as it was', async () => {
    const { instance } = await render([{ value: ZERO }, ...plain('Hello')])
    const row = instance.getPageRowList()[0][0]
    expect(row.direction).toBeUndefined()
  })
})

// canvas-editor-pdf only: a justified directional row is stretched by widening
// its spaces; drawing a run as one string would pile the stretch up at its end
// (TextParticle._renderDirectional).
describe('justified directional rows', () => {
  it('paints each word of a justified Hebrew line where the layout puts it', async () => {
    const justify = { direction: TextDirection.RTL, rowFlex: RowFlex.JUSTIFY }
    const text = 'אחת שתיים שלוש'
    const { runs, ratio, instance } = await render([
      { value: ZERO, ...justify },
      ...rtl(text, { rowFlex: RowFlex.JUSTIFY })
    ])
    // the left edge of each word in the layout
    const wordLeftList: number[] = []
    let left = Infinity
    for (const position of instance.getPosition().getOriginalPositionList()) {
      if (position.value === ZERO) continue
      if (position.value === ' ') {
        wordLeftList.push(left)
        left = Infinity
      } else {
        left = Math.min(left, position.coordinate.leftTop[0])
      }
    }
    wordLeftList.push(left)
    const runXList = runs.map(run => run.x).sort((a, b) => a - b)
    const expected = wordLeftList.map(x => x * ratio).sort((a, b) => a - b)
    expect(runXList).toHaveLength(3)
    runXList.forEach((x, index) => expect(x).toBeCloseTo(expected[index], 1))
  })
})
