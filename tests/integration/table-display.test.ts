import { describe, it, expect } from 'vitest'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { DrawPdf } from '../../src/core/draw/DrawPdf'
import { ElementType } from '../../src/dataset/enum/Element'
import { TableDisplay } from '../../src/dataset/enum/table/Table'
import { VerticalAlign } from '../../src/dataset/enum/VerticalAlign'
import type { IElement } from '../../src/interface/Element'

// Default page geometry, in editor pixels.
const MARGIN_LEFT = 120
// Default table cell padding: [top, right, bottom, left].
const TD_PADDING_LEFT = 5
// Default minimum row height.
const TR_HEIGHT = 42

const table = (
  attr: Partial<IElement> = {},
  rowCount = 1,
  colWidths = [100, 100]
): IElement => ({
  type: ElementType.TABLE,
  value: '',
  colgroup: colWidths.map(width => ({ width })),
  trList: Array.from({ length: rowCount }, (_, r) => ({
    height: TR_HEIGHT,
    tdList: colWidths.map((_, c) => ({
      colspan: 1,
      rowspan: 1,
      value: [{ value: `Cell${'AB'[c]}${r}` }]
    }))
  })),
  ...attr
})

// Text, a table, text, then a second paragraph.
const doc = (tableElement: IElement, prefix = 'Before'): IElement[] => [
  { value: prefix },
  tableElement,
  { value: 'After' },
  { value: '\nNext' }
]

interface IGlyph {
  str: string
  page: number
  // left edge and baseline, in editor pixels from the page's top-left
  x: number
  y: number
  width: number
}

async function render(
  main: IElement[],
  options: Record<string, unknown> = {}
): Promise<IGlyph[]> {
  const instance = new DrawPdf(
    { pageNumber: { disabled: true }, ...options },
    { main }
  )
  instance.render()
  const bytes = new Uint8Array(
    instance.getPdf().output('arraybuffer') as ArrayBuffer
  )
  const pdf = await getDocument({ data: bytes, verbosity: 0 }).promise
  const glyphs: IGlyph[] = []
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p)
    const pdfPerPx = page.view[2] / instance.getWidth()
    const height = page.view[3]
    const content = await page.getTextContent()
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue
      glyphs.push({
        str: item.str.replace(/\s/g, ''),
        page: p,
        x: item.transform[4] / pdfPerPx,
        y: (height - item.transform[5]) / pdfPerPx,
        width: item.width / pdfPerPx
      })
    }
  }
  return glyphs
}

const find = (glyphs: IGlyph[], str: string): IGlyph => {
  const glyph = glyphs.find(glyph => glyph.str.includes(str))
  if (!glyph) {
    throw new Error(
      `"${str}" not found in ${JSON.stringify(glyphs.map(g => g.str))}`
    )
  }
  return glyph
}

describe('table display', () => {
  it('keeps a table on a row of its own by default', async () => {
    const glyphs = await render(doc(table()))
    const before = find(glyphs, 'Before')
    const cell = find(glyphs, 'CellA0')
    const after = find(glyphs, 'After')
    expect(cell.y).toBeGreaterThan(before.y)
    expect(after.y).toBeGreaterThan(cell.y)
    expect(cell.x).toBeCloseTo(MARGIN_LEFT + TD_PADDING_LEFT, 0)
  })

  it('puts a block table on the row of the text around it', async () => {
    const glyphs = await render(
      doc(table({ tableDisplay: TableDisplay.BLOCK }))
    )
    const before = find(glyphs, 'Before')
    const cellA = find(glyphs, 'CellA0')
    const cellB = find(glyphs, 'CellB0')
    const after = find(glyphs, 'After')
    const next = find(glyphs, 'Next')
    // same row as the text: the table starts where "Before" ends (pdf.js
    // measures that end in jsPDF's fallback font, hence the tolerance), and
    // "After" starts where the 200px-wide table ends
    expect(after.y).toBeCloseTo(before.y, 1)
    expect(
      Math.abs(cellA.x - TD_PADDING_LEFT - (before.x + before.width))
    ).toBeLessThan(10)
    expect(cellB.x).toBeCloseTo(cellA.x + 100, 0)
    expect(after.x).toBeCloseTo(cellA.x - TD_PADDING_LEFT + 200, 0)
    // the row is as tall as the table: the next paragraph goes below it
    expect(next.y - before.y).toBeGreaterThan(TR_HEIGHT)
  })

  it('aligns the table to the text by verticalAlign', async () => {
    // Baseline of the cell text relative to the baseline of the row's text.
    const cellOffset = async (verticalAlign?: VerticalAlign) => {
      const glyphs = await render(
        doc(
          table({ tableDisplay: TableDisplay.BLOCK, verticalAlign }, 2),
          'Before'
        )
      )
      return find(glyphs, 'CellA0').y - find(glyphs, 'Before').y
    }
    const top = await cellOffset()
    expect(await cellOffset(VerticalAlign.TOP)).toBeCloseTo(top, 3)
    const middle = await cellOffset(VerticalAlign.MIDDLE)
    const bottom = await cellOffset(VerticalAlign.BOTTOM)
    // the table moves up past the text as the alignment goes down
    expect(middle).toBeLessThan(top)
    expect(bottom).toBeLessThan(middle)
    // top to bottom: the table's height less the text's
    const tableHeight = 2 * TR_HEIGHT
    expect(top - bottom).toBeGreaterThan(tableHeight - 30)
    expect(top - bottom).toBeLessThan(tableHeight)
    // middle sits halfway
    expect(top - middle).toBeCloseTo((top - bottom) / 2, 3)
  })

  it('moves a block table that does not fit to the next row', async () => {
    const glyphs = await render(
      doc(
        table({ tableDisplay: TableDisplay.BLOCK }, 1, [200, 200]),
        'W'.repeat(20)
      )
    )
    const before = find(glyphs, 'WWW')
    const cell = find(glyphs, 'CellA0')
    const after = find(glyphs, 'After')
    expect(cell.y).toBeGreaterThan(before.y)
    expect(cell.x).toBeCloseTo(MARGIN_LEFT + TD_PADDING_LEFT, 0)
    // the text after the table stays on the table's row
    expect(after.x).toBeCloseTo(MARGIN_LEFT + 400, 0)
  })

  it('shrinks a block table wider than the row', async () => {
    const glyphs = await render(
      doc(table({ tableDisplay: TableDisplay.BLOCK }, 1, [500, 500]))
    )
    const cellA = find(glyphs, 'CellA0')
    const cellB = find(glyphs, 'CellB0')
    // the 554px-wide body takes both columns, halved
    expect(cellA.x).toBeCloseTo(MARGIN_LEFT + TD_PADDING_LEFT, 0)
    expect(cellB.x - cellA.x).toBeCloseTo(277, 0)
  })

  it('splits a block table across pages with its text', async () => {
    const glyphs = await render(
      doc(table({ tableDisplay: TableDisplay.BLOCK }, 40))
    )
    const before = find(glyphs, 'Before')
    const first = find(glyphs, 'CellA0')
    const last = find(glyphs, 'CellA39')
    const after = find(glyphs, 'After')
    expect(before.page).toBe(1)
    expect(first.page).toBe(1)
    expect(last.page).toBeGreaterThan(1)
    // the text after the table goes with the last fragment
    expect(after.page).toBe(last.page)
    expect(after.x).toBeCloseTo(first.x - TD_PADDING_LEFT + 200, 0)
    // continuation fragments keep the table's left edge
    expect(last.x).toBeCloseTo(first.x, 0)
    // no row lost or repeated
    for (let r = 0; r < 40; r++) {
      expect(
        glyphs.filter(glyph => glyph.str === `CellA${r}`),
        `CellA${r}`
      ).toHaveLength(1)
    }
  })
})
