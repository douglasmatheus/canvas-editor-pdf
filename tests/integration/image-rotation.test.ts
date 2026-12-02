import { describe, it, expect } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { DrawPdf } from '../../src/core/draw/DrawPdf'
import { ZERO } from '../../src/dataset/constant/Common'
import { ElementType } from '../../src/dataset/enum/Element'
import type { IElement } from '../../src/interface/Element'

// 100x100 PNG: red top-left, green top-right, blue bottom-left, black
// bottom-right quadrant.
function quadrants(): string {
  const canvas = createCanvas(100, 100)
  const ctx = canvas.getContext('2d')
  const fill = (color: string, x: number, y: number) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, 50, 50)
  }
  fill('#ff0000', 0, 0)
  fill('#00ff00', 50, 0)
  fill('#0000ff', 0, 50)
  fill('#000000', 50, 50)
  return canvas.toDataURL('image/png')
}

interface IBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

// Rasterize page 1 and return the bounding box of each quadrant colour.
async function colourBoxes(image: Partial<IElement>) {
  const instance = new DrawPdf(
    { pageNumber: { disabled: true } },
    {
      main: [
        { value: ZERO },
        {
          type: ElementType.IMAGE,
          value: quadrants(),
          width: 200,
          height: 100,
          ...image
        }
      ]
    }
  )
  instance.render()
  const bytes = new Uint8Array(
    instance.getPdf().output('arraybuffer') as ArrayBuffer
  )
  const doc = await getDocument({ data: bytes, verbosity: 0 }).promise
  const page = await doc.getPage(1)
  const viewport = page.getViewport({ scale: 1 })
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
  const { width } = canvas
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  const boxes: Record<'red' | 'green' | 'blue' | 'black', IBox | null> = {
    red: null,
    green: null,
    blue: null,
    black: null
  }
  const grow = (key: keyof typeof boxes, x: number, y: number) => {
    const box = boxes[key]
    if (!box) {
      boxes[key] = { minX: x, minY: y, maxX: x, maxY: y }
      return
    }
    box.minX = Math.min(box.minX, x)
    box.minY = Math.min(box.minY, y)
    box.maxX = Math.max(box.maxX, x)
    box.maxY = Math.max(box.maxY, y)
  }
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
    const x = (i / 4) % width
    const y = Math.floor(i / 4 / width)
    if (r > 200 && g < 60 && b < 60) grow('red', x, y)
    else if (g > 200 && r < 60 && b < 60) grow('green', x, y)
    else if (b > 200 && r < 60 && g < 60) grow('blue', x, y)
    else if (r < 40 && g < 40 && b < 40) grow('black', x, y)
  }
  return boxes
}

function centre(box: IBox | null) {
  expect(box).not.toBeNull()
  return { x: (box!.minX + box!.maxX) / 2, y: (box!.minY + box!.maxY) / 2 }
}

// canvas-editor d927998f (#1523): `imgRotation` turns the image clockwise
// about its centre; an inline image takes the rotated bounding box in the row.
describe('image rotation', () => {
  it('draws the image unrotated without imgRotation', async () => {
    const boxes = await colourBoxes({})
    const red = centre(boxes.red)
    const green = centre(boxes.green)
    const blue = centre(boxes.blue)
    expect(green.x).toBeGreaterThan(red.x)
    expect(blue.y).toBeGreaterThan(red.y)
  })

  it('turns the image a quarter clockwise and lays out its rotated box', async () => {
    const boxes = await colourBoxes({ imgRotation: 90 })
    const red = centre(boxes.red)
    const green = centre(boxes.green)
    const blue = centre(boxes.blue)
    // top-left red → top-right, top-right green → bottom-right,
    // bottom-left blue → top-left
    expect(red.x).toBeGreaterThan(blue.x)
    expect(Math.abs(red.y - blue.y)).toBeLessThan(2)
    expect(green.y).toBeGreaterThan(red.y)
    expect(Math.abs(green.x - red.x)).toBeLessThan(2)
    // a 200x100 image turned upright is about twice as tall as it is wide,
    // and its left edge stays at the margin where the unrotated one starts
    const all = [boxes.red!, boxes.green!, boxes.blue!, boxes.black!]
    const minX = Math.min(...all.map(b => b.minX))
    const maxX = Math.max(...all.map(b => b.maxX))
    const minY = Math.min(...all.map(b => b.minY))
    const maxY = Math.max(...all.map(b => b.maxY))
    const ratio = (maxY - minY) / (maxX - minX)
    expect(ratio).toBeGreaterThan(1.9)
    expect(ratio).toBeLessThan(2.1)
    const unrotated = await colourBoxes({})
    expect(Math.abs(minX - unrotated.red!.minX)).toBeLessThan(2)
  })

  it('crops, then turns, the image', async () => {
    const boxes = await colourBoxes({
      imgRotation: 90,
      imgCrop: { x: 0, y: 0, width: 50, height: 50 }
    })
    // only the red quadrant is left; it fills the upright 100x200 box
    expect(boxes.green).toBeNull()
    expect(boxes.blue).toBeNull()
    const red = boxes.red!
    const ratio = (red.maxY - red.minY) / (red.maxX - red.minX)
    expect(ratio).toBeGreaterThan(1.9)
    expect(ratio).toBeLessThan(2.1)
  })
})
