import { describe, it, expect } from 'vitest'
import { resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { DrawPdf } from '../../src/core/draw/DrawPdf'
import { ZERO } from '../../src/dataset/constant/Common'
import { TextDirection } from '../../src/dataset/enum/TextDirection'
import type { IElement } from '../../src/interface/Element'

// Default right margin, in editor pixels.
const MARGIN_RIGHT = 120

async function render(main: IElement[]) {
  const instance = new DrawPdf(
    { pageNumber: { disabled: true } },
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
  return { instance, page, opList: await page.getOperatorList() }
}

// The decompressed page content streams of the document (text only: binary
// font data can hold a line that reads "q").
function contentList(instance: DrawPdf): string[] {
  const pdf = Buffer.from(
    instance.getPdf().output('arraybuffer') as ArrayBuffer
  ).toString('latin1')
  const list: string[] = []
  // read each stream by its /Length: compressed data can end in CR or LF
  for (const match of pdf.matchAll(/\/Length (\d+)\b[^>]*>>\s*stream\s/g)) {
    const start = match.index! + match[0].length
    const data = pdf.slice(start, start + Number(match[1]))
    let content: string
    try {
      content = inflateSync(Buffer.from(data, 'latin1')).toString('latin1')
    } catch {
      continue // not a deflated stream
    }
    if (/^[\t\n\r\x20-\x7e]*$/.test(content)) list.push(content)
  }
  return list
}

// canvas-editor-pdf only: the layout measures text on the platform canvas and
// jsPDF draws it (src/core/draw/particle/TextParticle.ts, PdfRenderer.ts).
describe('text drawing', () => {
  it('draws left-to-right text letter by letter whatever the family case', async () => {
    const letters = (font: string): IElement[] =>
      [...'abc'].map(value => ({ value, font }))
    // the text of each fill that draws a letter
    const fills = (opList: { fnArray: number[]; argsArray: any[] }) =>
      opList.fnArray
        .map((fn, index) =>
          fn === OPS.showText
            ? (opList.argsArray[index][0] as Array<{ unicode?: string }>)
                .map(glyph => glyph.unicode || '')
                .join('')
            : ''
        )
        .filter(text => /[abc]/.test(text))
    const upper = await render([{ value: ZERO }, ...letters('Arial')])
    const lower = await render([{ value: ZERO }, ...letters('arial')])
    expect(fills(upper.opList)).toEqual(['a', 'b', 'c'])
    expect(fills(lower.opList)).toEqual(['a', 'b', 'c'])
  })

  it('sets the exact font size, not one rounded down to a whole point', async () => {
    const { opList } = await render([
      { value: ZERO },
      { value: 'a', font: 'Arial', size: 18 }
    ])
    const sizes = opList.fnArray
      .map((fn, index) => (fn === OPS.setFont ? opList.argsArray[index][1] : 0))
      .filter(Boolean)
    // 18px is 13.5pt; jsPDF's context2d used to write 13
    expect(sizes).toContain(13.5)
    expect(sizes).not.toContain(13)
  })

  it('restores every graphics state it saves', async () => {
    const { instance } = await render([
      { value: ZERO },
      ...[...'some text'].map(value => ({ value, font: 'Arial' }))
    ])
    // count q and Q in the page content itself: pdf.js closes what is left
    // open when it reads a page
    const content = contentList(instance).join('\n')
    const saves = content.match(/^q\s*$/gm)?.length ?? 0
    const restores = content.match(/^Q\s*$/gm)?.length ?? 0
    expect(saves).toBeGreaterThan(0)
    expect(saves).toBe(restores)
  })

  it('ends a right-to-left line at the right margin', async () => {
    const rtl = { direction: TextDirection.RTL }
    const { instance, page } = await render([
      { value: ZERO, ...rtl },
      ...[...'שלום עולם, זה טקסט'].map(value => ({
        value,
        font: 'Arial',
        size: 18,
        ...rtl
      }))
    ])
    const ratio = page.view[2] / instance.getWidth()
    const content = await page.getTextContent()
    const right = Math.max(
      ...content.items
        .filter(item => 'str' in item && item.str.trim())
        .map(item => ('str' in item ? item.transform[4] + item.width : 0))
    )
    expect(right).toBeCloseTo(page.view[2] - MARGIN_RIGHT * ratio, 0)
  })
})
