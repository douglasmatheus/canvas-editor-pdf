import { describe, it, expect } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { DrawPdf } from '../../src/core/draw/DrawPdf'
import { ElementType } from '../../src/dataset/enum/Element'
import type { IElement } from '../../src/interface/Element'

// Default page geometry, in editor pixels.
const MARGIN_LEFT = 120
const MARGIN_TOP = 100

const textBox = (text: string, attr: Partial<IElement> = {}): IElement => ({
  type: ElementType.TEXT_BOX,
  value: '',
  width: 200,
  height: 100,
  valueList: [{ value: text }],
  ...attr,
  textBox: {
    x: 300,
    y: 400,
    ...attr.textBox
  }
})

// pdf.js merges the letters of a run into one item.
interface IGlyph {
  str: string
  // left edge and baseline, in editor pixels from the page's top-left
  x: number
  y: number
  width: number
}

interface IRendered {
  instance: DrawPdf
  glyphs: IGlyph[]
  text: string
  // RGB of the pixel at (x, y), in editor pixels
  pixel: (x: number, y: number) => [number, number, number]
}

async function render(main: IElement[]): Promise<IRendered> {
  const instance = new DrawPdf({ pageNumber: { disabled: true } }, { main })
  instance.render()
  const bytes = new Uint8Array(
    instance.getPdf().output('arraybuffer') as ArrayBuffer
  )
  const doc = await getDocument({ data: bytes, verbosity: 0 }).promise
  const page = await doc.getPage(1)
  const pdfPerPx = page.view[2] / instance.getWidth()
  const height = page.view[3]
  const content = await page.getTextContent()
  const glyphs: IGlyph[] = []
  for (const item of content.items) {
    if (!('str' in item) || !item.str.trim()) continue
    glyphs.push({
      str: item.str.replace(/\s/g, ''),
      x: item.transform[4] / pdfPerPx,
      y: (height - item.transform[5]) / pdfPerPx,
      width: item.width / pdfPerPx
    })
  }
  // One raster pixel per editor pixel.
  const viewport = page.getViewport({ scale: 1 / pdfPerPx })
  const canvas = createCanvas(
    Math.ceil(viewport.width),
    Math.ceil(viewport.height)
  )
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({
    canvasContext: ctx as unknown as CanvasRenderingContext2D,
    viewport,
    canvas: canvas as unknown as HTMLCanvasElement
  }).promise
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  const pixel = (x: number, y: number): [number, number, number] => {
    const i = (Math.round(y) * canvas.width + Math.round(x)) * 4
    return [data[i], data[i + 1], data[i + 2]]
  }
  return {
    instance,
    glyphs,
    text: glyphs.map(glyph => glyph.str).join(''),
    pixel
  }
}

const isDark = ([r, g, b]: [number, number, number]) => r + g + b < 384

describe('text box', () => {
  it('draws its content inside the box, past the padding', async () => {
    const { glyphs, text } = await render([
      { value: 'body' },
      textBox('Hello', { textBox: { padding: [10, 10, 10, 20] } })
    ])
    expect(text).toContain('Hello')
    const first = glyphs.find(glyph => glyph.str === 'Hello')!
    // x + left padding
    expect(first.x).toBeCloseTo(320, 0)
    // below y + top padding, on the first row
    expect(first.y).toBeGreaterThan(410)
    expect(first.y).toBeLessThan(440)
  })

  it('wraps its content at the inner width', async () => {
    const { glyphs } = await render([
      textBox('word '.repeat(20), {
        width: 100,
        height: 200,
        textBox: { padding: [0, 0, 0, 0] }
      })
    ])
    const rows = new Set(glyphs.map(glyph => Math.round(glyph.y)))
    expect(rows.size).toBeGreaterThan(1)
    for (const glyph of glyphs) {
      expect(glyph.x).toBeGreaterThanOrEqual(300 - 0.5)
      expect(glyph.x).toBeLessThan(400)
    }
  })

  it('takes no room in the body', async () => {
    const withBox = await render([
      { value: 'AB' },
      textBox('Hello'),
      { value: 'CD' }
    ])
    const without = await render([{ value: 'AB' }, { value: 'CD' }])
    const body = (glyphs: IGlyph[]) =>
      glyphs.find(glyph => glyph.str === 'ABCD')!
    expect(body(withBox.glyphs).x).toBeCloseTo(body(without.glyphs).x, 3)
    expect(body(withBox.glyphs).y).toBeCloseTo(body(without.glyphs).y, 3)
    expect(body(withBox.glyphs).width).toBeCloseTo(
      body(without.glyphs).width,
      3
    )
  })

  it('sits at its anchor when x and y are not set', async () => {
    const { instance, glyphs } = await render([
      { value: 'AB' },
      {
        type: ElementType.TEXT_BOX,
        value: '',
        width: 200,
        height: 100,
        valueList: [{ value: 'Hello' }]
      }
    ])
    const elementList = instance.getOriginalElementList()
    const anchorIndex = elementList.findIndex(
      element => element.type === ElementType.TEXT_BOX
    )
    const positionList = instance.getPosition().getOriginalPositionList()
    // the anchor shares the position of the element before it ('B')
    expect(elementList[anchorIndex - 1].value).toBe('B')
    expect(positionList[anchorIndex].coordinate).toBe(
      positionList[anchorIndex - 1].coordinate
    )
    const [left, top] = positionList[anchorIndex].coordinate.leftTop
    expect(left).toBeGreaterThan(MARGIN_LEFT)
    expect(top).toBeGreaterThanOrEqual(MARGIN_TOP)
    const hello = glyphs.find(glyph => glyph.str === 'Hello')!
    // anchor + default padding
    expect(hello.x).toBeCloseTo(left + 5, 0)
    expect(hello.y).toBeGreaterThan(top + 5)
    expect(hello.y).toBeLessThan(top + 40)
  })

  it('paints its background and border', async () => {
    const { pixel } = await render([
      textBox('', {
        textBox: {
          borderColor: '#ff0000',
          borderWidth: 4,
          backgroundColor: '#ffff00'
        }
      })
    ])
    // border: x 300..304
    expect(pixel(302, 450)).toEqual([255, 0, 0])
    expect(pixel(498, 450)).toEqual([255, 0, 0])
    expect(pixel(400, 402)).toEqual([255, 0, 0])
    expect(pixel(400, 498)).toEqual([255, 0, 0])
    // background inside
    expect(pixel(400, 450)).toEqual([255, 255, 0])
    // nothing outside
    expect(pixel(295, 450)).toEqual([255, 255, 255])
    expect(pixel(400, 505)).toEqual([255, 255, 255])
  })

  it('uses the default colours', async () => {
    const { pixel } = await render([textBox('')])
    // #F5F8FF, give or take the rasterizer's rounding
    const [br, bg, bb] = pixel(400, 450)
    expect(Math.abs(br - 0xf5)).toBeLessThanOrEqual(2)
    expect(Math.abs(bg - 0xf8)).toBeLessThanOrEqual(2)
    expect(Math.abs(bb - 0xff)).toBeLessThanOrEqual(2)
    // #4182D9, 1px at x = 300
    const [r, g, b] = pixel(300, 450)
    expect(b).toBeGreaterThan(r)
    expect(b).toBeGreaterThan(g)
  })

  it('clips content past its bottom edge', async () => {
    const { pixel } = await render([
      textBox(Array(20).fill('Line').join('\n'), {
        height: 40,
        textBox: { backgroundColor: 'transparent' }
      })
    ])
    let inside = 0
    let below = 0
    for (let y = 400; y < 600; y++) {
      for (let x = 300; x < 400; x++) {
        if (!isDark(pixel(x, y))) continue
        if (y < 440) inside++
        else below++
      }
    }
    expect(inside).toBeGreaterThan(0)
    expect(below).toBe(0)
  })

  it('is left out when hidden', async () => {
    const { text, pixel } = await render([
      { value: 'body' },
      textBox('Hello', { hide: true, textBox: { backgroundColor: '#ffff00' } })
    ])
    expect(text).not.toContain('Hello')
    expect(pixel(400, 450)).toEqual([255, 255, 255])
  })

  it('keeps its attributes and content in getValue', async () => {
    const { instance } = await render([
      { value: 'body' },
      textBox('Hello', { textBox: { borderColor: '#ff0000' } })
    ])
    const box = instance
      .getValue()
      .main.find(element => element.type === ElementType.TEXT_BOX)!
    expect(box.width).toBe(200)
    expect(box.height).toBe(100)
    expect(box.textBox).toEqual({ x: 300, y: 400, borderColor: '#ff0000' })
    expect(box.valueList!.map(element => element.value).join('')).toBe('Hello')
  })
})
