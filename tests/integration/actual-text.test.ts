import { describe, it, expect } from 'vitest'
import { resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { DrawPdf } from '../../src/core/draw/DrawPdf'
import { ZERO } from '../../src/dataset/constant/Common'
import { TextDirection } from '../../src/dataset/enum/TextDirection'
import type { IElement } from '../../src/interface/Element'
import { splitText } from '../../src/utils'

const rtl = (text: string, extra: Partial<IElement> = {}): IElement[] =>
  splitText(text).map(value => ({
    value,
    font: 'Arial',
    direction: TextDirection.RTL,
    ...extra
  }))

// The ActualText of every marked-content span on the page, in stream order.
async function actualTextList(main: IElement[]): Promise<string[]> {
  const instance = new DrawPdf(
    { pageNumber: { disabled: true } },
    { main },
    { loadDefaultFonts: true, fontSource: { dir: resolve('public/font') } }
  )
  await instance.defaultFontsLoadedPromise
  instance.render()
  const pdf = Buffer.from(
    instance.getPdf().output('arraybuffer') as ArrayBuffer
  ).toString('latin1')
  const list: string[] = []
  // read each stream by its /Length: compressed data can end in \r or \n
  for (const match of pdf.matchAll(
    /\/Length (\d+)\b[^>]*>>\r?\nstream\r?\n/g
  )) {
    const start = match.index! + match[0].length
    const data = pdf.slice(start, start + Number(match[1]))
    let content: string
    try {
      content = inflateSync(Buffer.from(data, 'latin1')).toString('latin1')
    } catch {
      continue
    }
    for (const [, hex] of content.matchAll(
      /\/Span <<\/ActualText <([0-9A-F]*)>>> BDC/g
    )) {
      // UTF-16BE after the byte order mark
      const bytes = Buffer.from(hex.slice(4), 'hex')
      list.push(bytes.swap16().toString('utf16le'))
    }
  }
  return list
}

// jsPDF writes right-to-left text in visual order, Arabic in presentation
// forms, and marks apart from their letters; each such fill is marked with
// the text it stands for, which viewers that read ActualText copy instead.
describe('ActualText', () => {
  it('marks right-to-left text with its logical text', async () => {
    const list = await actualTextList([
      { value: ZERO, direction: TextDirection.RTL },
      ...rtl('مُحَمَّد')
    ])
    expect(list).toEqual(['مُحَمَّد'])
  })

  it('gives a run painted once per colour its text once', async () => {
    const list = await actualTextList([
      { value: ZERO, direction: TextDirection.RTL },
      ...rtl('אדום', { color: '#ff0000' }),
      ...rtl(' כחול', { color: '#0000ff' })
    ])
    expect(list).toEqual(['אדום כחול', ''])
  })

  it('leaves left-to-right text unmarked', async () => {
    const list = await actualTextList([
      { value: ZERO },
      ...splitText('Hello world').map(value => ({ value, font: 'Arial' }))
    ])
    expect(list).toEqual([])
  })
})
