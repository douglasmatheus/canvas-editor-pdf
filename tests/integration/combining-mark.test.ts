import { describe, it, expect } from 'vitest'
import { resolve } from 'node:path'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { DrawPdf } from '../../src/core/draw/DrawPdf'
import { ZERO } from '../../src/dataset/constant/Common'
import { TextDirection } from '../../src/dataset/enum/TextDirection'
import type { IElement } from '../../src/interface/Element'
import { splitText } from '../../src/utils'

interface IRun {
  x: number
  y: number
  text: string
}

// Every text run drawn on page 1: its start (Td) in PDF points and its glyphs.
async function render(text: string, font = 'Arial') {
  const main: IElement[] = [
    { value: ZERO, direction: TextDirection.RTL },
    // one element per grapheme, as the editor stores text
    ...splitText(text).map(value => ({
      value,
      font,
      direction: TextDirection.RTL
    }))
  ]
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
  const opList = await (await doc.getPage(1)).getOperatorList()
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
      const value = (args[0] as Array<{ unicode?: string } | number>)
        .map(glyph => (typeof glyph === 'object' ? glyph.unicode || '' : ''))
        .join('')
      if (value.trim()) runs.push({ x, y, text: value })
    }
  }
  return runs
}

const run = (runs: IRun[], text: string) =>
  runs.find(item => item.text === text)!

// jsPDF has no mark positioning: Hebrew points and Arabic harakat are drawn
// as a second pass over the letters (src/core/render/pdf/CombiningMark.ts).
describe('combining marks', () => {
  it('draws the letters of a pointed Hebrew word as the unpointed word', async () => {
    const plain = await render('שלום')
    const pointed = await render('שָׁלוֹם')
    // same letters, same place: the points take no room
    expect(pointed[0]).toEqual(plain[0])
    // and each point is drawn on its own, over the word
    const marks = pointed.slice(1)
    expect(marks.map(mark => mark.text).sort()).toEqual(['ָ', 'ֹ', 'ׁ'].sort())
    const right = Math.max(...marks.map(mark => mark.x))
    for (const mark of marks) {
      expect(mark.x).toBeGreaterThanOrEqual(plain[0].x - 1)
      expect(mark.x).toBeLessThanOrEqual(right)
    }
  })

  it('keeps Arabic letters joined around harakat', async () => {
    const plain = await render('محمد')
    const vowelled = await render('مُحَمَّد')
    expect(vowelled[0].text).toBe(plain[0].text)
    expect(vowelled[0].x).toBeCloseTo(plain[0].x, 3)
  })

  it('stacks a fatha above a shadda on the same letter', async () => {
    const runs = await render('مَّ')
    const shadda = run(runs, 'ّ')
    const fatha = run(runs, 'َ')
    expect(fatha.y).toBeGreaterThan(shadda.y)
  })

  it('puts the shin dot right of the sin dot', async () => {
    const shin = run(await render('שׁ'), 'ׁ')
    const sin = run(await render('שׂ'), 'ׂ')
    expect(shin.x).toBeGreaterThan(sin.x)
  })

  it('gives no room to a letter the font lacks', async () => {
    // Arial has no alef wasla (U+0671), which jsPDF leaves out
    const kasraOffset = async (text: string) => {
      const runs = await render(text)
      return run(runs, 'ِ').x - runs[0].x
    }
    expect(await kasraOffset('بِ ٱل')).toBeCloseTo(await kasraOffset('بِ ل'), 3)
  })

  it('draws a kasra below and a fatha above the letter', async () => {
    const above = run(await render('بَ'), 'َ')
    const below = run(await render('بِ'), 'ِ')
    expect(above.y).toBeGreaterThan(below.y)
  })
})
