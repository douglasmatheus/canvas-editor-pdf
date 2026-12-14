import { describe, it, expect, vi } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { DrawPdf } from '../../src/core/draw/DrawPdf'
import { ImageDisplay } from '../../src/dataset/enum/Common'
import { ElementType } from '../../src/dataset/enum/Element'
import { ShapeType } from '../../src/dataset/enum/Shape'
import type { IElement } from '../../src/interface/Element'
import type { ICustomShape, IShapeAttr } from '../../src/interface/Shape'

// Default page geometry, in editor pixels.
const MARGIN_LEFT = 120
const MARGIN_TOP = 100

const YELLOW = '#ffff00'
const RED = '#ff0000'

// A floating shape at (300, 400), 100 × 70.
const shape = (
  attr: Partial<IShapeAttr> = {},
  element: Partial<IElement> = {}
): IElement => ({
  type: ElementType.SHAPE,
  value: '',
  width: 100,
  height: 70,
  ...element,
  shape: {
    type: ShapeType.RECT,
    x: 300,
    y: 400,
    fillColor: YELLOW,
    strokeWidth: 0,
    ...attr
  }
})

// A shape in the text flow (shapeDisplay BLOCK or INLINE): no x / y.
const flowShape = (
  shapeDisplay: ImageDisplay,
  element: Partial<IElement> = {},
  attr: Partial<IShapeAttr> = {}
): IElement => ({
  type: ElementType.SHAPE,
  value: '',
  width: 60,
  height: 30,
  shapeDisplay,
  ...element,
  shape: { type: ShapeType.RECT, fillColor: YELLOW, strokeWidth: 0, ...attr }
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
  // index in the page's operator list of the first fill in `color`, and of
  // the first text shown
  firstFill: (color: string) => number
  firstText: number
}

async function render(
  main: IElement[],
  // called between construction and render(), e.g. to register shapes
  setup?: (instance: DrawPdf) => void
): Promise<IRendered> {
  const instance = new DrawPdf({ pageNumber: { disabled: true } }, { main })
  setup?.(instance)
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
  const opList = await page.getOperatorList()
  const fills: { color: string; index: number }[] = []
  let fill = ''
  let firstText = -1
  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i]
    const args = opList.argsArray[i]
    if (fn === OPS.setFillRGBColor) {
      fill = String(args[0]).toLowerCase()
    } else if (fn === OPS.constructPath && args[0] === OPS.fill) {
      fills.push({ color: fill, index: i })
    } else if (fn === OPS.showText && firstText < 0) {
      firstText = i
    }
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
    pixel,
    firstFill: color =>
      fills.find(item => item.color === color)?.index ?? -1,
    firstText
  }
}

const WHITE: [number, number, number] = [255, 255, 255]
const YELLOW_RGB: [number, number, number] = [255, 255, 0]

describe('shape', () => {
  it('fills and strokes the shape at x and y', async () => {
    const { pixel } = await render([
      { value: 'body' },
      shape({ strokeColor: RED, strokeWidth: 4 })
    ])
    // stroke centred on the edge: x 298..302
    expect(pixel(300, 435)).toEqual([255, 0, 0])
    expect(pixel(400, 435)).toEqual([255, 0, 0])
    expect(pixel(350, 400)).toEqual([255, 0, 0])
    expect(pixel(350, 470)).toEqual([255, 0, 0])
    // fill inside
    expect(pixel(350, 435)).toEqual(YELLOW_RGB)
    // nothing outside
    expect(pixel(295, 435)).toEqual(WHITE)
    expect(pixel(350, 476)).toEqual(WHITE)
  })

  it('takes no room in the body when floating', async () => {
    const withShape = await render([
      { value: 'AB' },
      shape(),
      { value: 'CD' }
    ])
    const without = await render([{ value: 'AB' }, { value: 'CD' }])
    const body = (glyphs: IGlyph[]) =>
      glyphs.find(glyph => glyph.str === 'ABCD')!
    expect(body(withShape.glyphs).x).toBeCloseTo(body(without.glyphs).x, 3)
    expect(body(withShape.glyphs).y).toBeCloseTo(body(without.glyphs).y, 3)
    expect(body(withShape.glyphs).width).toBeCloseTo(
      body(without.glyphs).width,
      3
    )
  })

  it('sits at its anchor when x and y are not set', async () => {
    const { instance, pixel } = await render([
      { value: 'AB' },
      shape({ x: undefined, y: undefined })
    ])
    const elementList = instance.getOriginalElementList()
    const anchorIndex = elementList.findIndex(
      element => element.type === ElementType.SHAPE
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
    expect(pixel(left + 50, top + 35)).toEqual(YELLOW_RGB)
    expect(pixel(left - 3, top + 35)).toEqual(WHITE)
  })

  it('draws its text centred inside the shape', async () => {
    const { glyphs } = await render([
      shape({ text: 'Hi', fillColor: 'transparent' }, { width: 200 })
    ])
    const hi = glyphs.find(glyph => glyph.str === 'Hi')!
    expect(hi).toBeDefined()
    // centred on x = 300 + 200 / 2
    expect(hi.x + hi.width / 2).toBeCloseTo(400, 0)
    // on the shape's middle row
    expect(hi.y).toBeGreaterThan(420)
    expect(hi.y).toBeLessThan(450)
  })

  it('reads its text from valueList when there is one', async () => {
    const { text } = await render([
      shape(
        { text: 'ignored' },
        { valueList: [{ value: 'F' }, { value: 'o' }, { value: 'o' }] }
      )
    ])
    expect(text).toContain('Foo')
    expect(text).not.toContain('ignored')
  })

  it('cuts its text off at the padding', async () => {
    const { pixel } = await render([
      shape(
        { text: Array(20).fill('Line').join('\n'), fillColor: 'transparent' },
        { height: 40 }
      )
    ])
    let inside = 0
    let outside = 0
    for (let y = 380; y < 600; y++) {
      for (let x = 300; x < 400; x++) {
        const [r, g, b] = pixel(x, y)
        if (r + g + b >= 384) continue
        // padding: 6
        if (y >= 406 && y < 434) inside++
        else outside++
      }
    }
    expect(inside).toBeGreaterThan(0)
    expect(outside).toBe(0)
  })

  it('turns the shape about its centre', async () => {
    // 200 × 40 centred on (400, 420); turned a quarter, it stands 40 × 200
    const turned = await render([
      shape({ rotation: 90 }, { width: 200, height: 40 })
    ])
    expect(turned.pixel(400, 340)).toEqual(YELLOW_RGB)
    expect(turned.pixel(400, 500)).toEqual(YELLOW_RGB)
    expect(turned.pixel(320, 420)).toEqual(WHITE)
    expect(turned.pixel(480, 420)).toEqual(WHITE)
    const flat = await render([shape({}, { width: 200, height: 40 })])
    expect(flat.pixel(320, 420)).toEqual(YELLOW_RGB)
    expect(flat.pixel(400, 340)).toEqual(WHITE)
  })

  it('turns its text with it', async () => {
    const { pixel } = await render([
      shape(
        { rotation: 90, text: 'WWWWWWWW', fillColor: 'transparent' },
        { width: 200, height: 40 }
      )
    ])
    let across = 0
    let along = 0
    for (let y = 300; y < 540; y++) {
      for (let x = 280; x < 520; x++) {
        const [r, g, b] = pixel(x, y)
        if (r + g + b >= 384) continue
        if (Math.abs(x - 400) <= 20) along++
        else across++
      }
    }
    // the text runs down the turned box, not across the page
    expect(along).toBeGreaterThan(0)
    expect(across).toBe(0)
  })

  it('mirrors the shape with flipHorizontal', async () => {
    // the right triangle fills its lower-left half; mirrored, its lower-right
    const plain = await render([shape({ type: ShapeType.RIGHT_TRIANGLE })])
    const flipped = await render([
      shape({ type: ShapeType.RIGHT_TRIANGLE, flipHorizontal: true })
    ])
    expect(plain.pixel(380, 442)).toEqual(WHITE)
    expect(flipped.pixel(380, 442)).toEqual(YELLOW_RGB)
    expect(plain.pixel(320, 442)).toEqual(YELLOW_RGB)
    expect(flipped.pixel(320, 442)).toEqual(WHITE)
  })

  it('applies opacity and fillOpacity', async () => {
    const half = await render([shape({ fillColor: RED, opacity: 0.5 })])
    const [r, g, b] = half.pixel(350, 435)
    expect(r).toBe(255)
    expect(g).toBeGreaterThan(120)
    expect(g).toBeLessThan(136)
    expect(b).toBe(g)
    const quarter = await render([
      shape({ fillColor: RED, opacity: 0.5, fillOpacity: 0.5 })
    ])
    const [, qg] = quarter.pixel(350, 435)
    expect(qg).toBeGreaterThan(184)
    expect(qg).toBeLessThan(200)
  })

  it('draws a ring with a hole', async () => {
    const { pixel } = await render([
      shape({ type: ShapeType.RING }, { width: 100, height: 100 })
    ])
    // outer radius 50, inner 27.5, centred on (350, 450)
    expect(pixel(350, 410)).toEqual(YELLOW_RGB)
    expect(pixel(350, 450)).toEqual(WHITE)
  })

  it('does not fill a line shape or draw text on it', async () => {
    const { text, firstFill } = await render([
      shape({ type: ShapeType.LINE_ARROW, strokeWidth: 2, text: 'Hi' })
    ])
    expect(text).not.toContain('Hi')
    expect(firstFill(YELLOW)).toBe(-1)
  })

  it('floats above the body text by default and below it with FLOAT_BOTTOM', async () => {
    const top = await render([{ value: 'body' }, shape()])
    expect(top.firstText).toBeGreaterThan(-1)
    expect(top.firstFill(YELLOW)).toBeGreaterThan(top.firstText)
    const bottom = await render([
      { value: 'body' },
      shape({}, { shapeDisplay: ImageDisplay.FLOAT_BOTTOM })
    ])
    expect(bottom.firstFill(YELLOW)).toBeGreaterThan(-1)
    expect(bottom.firstFill(YELLOW)).toBeLessThan(bottom.firstText)
  })

  // Layout left edge of each letter of the body, and of the shape.
  const letterLeft = (instance: DrawPdf) => {
    const elementList = instance.getOriginalElementList()
    const positionList = instance.getPosition().getOriginalPositionList()
    const left: Record<string, number> = {}
    elementList.forEach((element, index) => {
      const key = element.type === ElementType.SHAPE ? 'shape' : element.value
      left[key] = positionList[index].coordinate.leftTop[0]
    })
    return left
  }

  it('flows with the text with shapeDisplay BLOCK', async () => {
    const withShape = await render([
      { value: 'AB' },
      flowShape(ImageDisplay.BLOCK),
      { value: 'CD' }
    ])
    const without = await render([{ value: 'AB' }, { value: 'CD' }])
    const left = letterLeft(withShape.instance)
    const leftWithout = letterLeft(without.instance)
    // the shape takes B's place in the row, and C moves right by its width
    expect(left.shape).toBeCloseTo(leftWithout.C, 3)
    expect(left.C - left.shape).toBeCloseTo(60, 3)
    // all on one row
    const ab = withShape.glyphs.find(glyph => glyph.str.includes('AB'))!
    const cd = withShape.glyphs.find(glyph => glyph.str.includes('CD'))!
    expect(cd.y).toBeCloseTo(ab.y, 3)
    // the shape stands on the baseline, between AB and CD
    expect(withShape.pixel(left.shape + 30, ab.y - 15)).toEqual(YELLOW_RGB)
    expect(withShape.pixel(left.shape + 30, ab.y + 5)).toEqual(WHITE)
  })

  it('reserves the turned bounding box in the flow', async () => {
    const { instance } = await render([
      { value: 'AB' },
      flowShape(ImageDisplay.BLOCK, { width: 100, height: 20 }, { rotation: 90 }),
      { value: 'CD' }
    ])
    const left = letterLeft(instance)
    // 20 wide once turned, not 100
    expect(left.C - left.shape).toBeCloseTo(20, 3)
  })

  it('takes a row of its own with shapeDisplay INLINE', async () => {
    const { glyphs, pixel } = await render([
      { value: 'AB' },
      flowShape(ImageDisplay.INLINE),
      { value: 'CD' }
    ])
    const ab = glyphs.find(glyph => glyph.str === 'AB')!
    const cd = glyphs.find(glyph => glyph.str === 'CD')!
    expect(ab).toBeDefined()
    expect(cd).toBeDefined()
    expect(cd.y - ab.y).toBeGreaterThan(30)
    // the shape starts at the left margin, between the two rows
    expect(pixel(MARGIN_LEFT + 30, (ab.y + cd.y) / 2)).toEqual(YELLOW_RGB)
  })

  it('is left out when hidden', async () => {
    const { text, firstFill } = await render([
      { value: 'body' },
      shape({ text: 'Hi' }, { hide: true })
    ])
    expect(text).not.toContain('Hi')
    expect(firstFill(YELLOW)).toBe(-1)
  })

  it('keeps its attributes in getValue', async () => {
    const { instance } = await render([
      { value: 'body' },
      shape(
        { type: ShapeType.ELLIPSE, rotation: 15, text: 'Hi' },
        { shapeDisplay: ImageDisplay.FLOAT_BOTTOM }
      )
    ])
    const value = instance
      .getValue()
      .main.find(element => element.type === ElementType.SHAPE)!
    expect(value.width).toBe(100)
    expect(value.height).toBe(70)
    expect(value.shapeDisplay).toBe(ImageDisplay.FLOAT_BOTTOM)
    expect(value.shape).toMatchObject({
      type: ShapeType.ELLIPSE,
      x: 300,
      y: 400,
      rotation: 15,
      text: 'Hi'
    })
  })
})

// The upper-left half of its box, cut along the diagonal at properties.cut
// pixels from the right (0 by default): a right triangle with the right
// angle at the top-left. Drawn as a rectangle, (390, 465) would be filled.
const cornerTriangle: ICustomShape = {
  type: 'cornerTriangle',
  name: 'Corner triangle',
  draw(ctx, { x, y, width, height, properties }) {
    const cut = Number(properties.cut) || 0
    ctx.moveTo(x, y)
    ctx.lineTo(x + width - cut, y)
    ctx.lineTo(x, y + height)
    ctx.closePath()
  }
}

describe('custom shapes (register.shapeList)', () => {
  const warnings = async (
    main: IElement[],
    setup?: (instance: DrawPdf) => void,
    renders = 1
  ) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const instance = new DrawPdf({ pageNumber: { disabled: true } }, { main })
      setup?.(instance)
      for (let i = 0; i < renders; i++) instance.render()
      return warn.mock.calls
        .map(args => String(args[0]))
        .filter(message => message.includes('shape type'))
    } finally {
      warn.mockRestore()
    }
  }

  it('draws a registered shape with its own outline', async () => {
    const { pixel } = await render(
      [shape({ type: 'cornerTriangle' })],
      instance => instance.register.shapeList([cornerTriangle])
    )
    expect(pixel(320, 410)).toEqual(YELLOW_RGB)
    expect(pixel(390, 465)).toEqual(WHITE)
  })

  it('hands the outline its properties', async () => {
    const { pixel } = await render(
      [shape({ type: 'cornerTriangle', properties: { cut: 60 } })],
      instance => instance.register.shapeList([cornerTriangle])
    )
    // the top edge now ends at x = 340
    expect(pixel(335, 402)).toEqual(YELLOW_RGB)
    expect(pixel(360, 402)).toEqual(WHITE)
  })

  it('draws an unregistered type as a rectangle', async () => {
    const { pixel } = await render([shape({ type: 'cornerTriangle' })])
    expect(pixel(390, 465)).toEqual(YELLOW_RGB)
  })

  it('replaces a type registered again', async () => {
    const { pixel } = await render(
      [shape({ type: 'cornerTriangle' })],
      instance => {
        instance.register.shapeList([cornerTriangle])
        instance.register.shapeList([
          {
            ...cornerTriangle,
            // the lower-right half instead
            draw(ctx, { x, y, width, height }) {
              ctx.moveTo(x + width, y)
              ctx.lineTo(x + width, y + height)
              ctx.lineTo(x, y + height)
              ctx.closePath()
            }
          }
        ])
      }
    )
    expect(pixel(320, 410)).toEqual(WHITE)
    expect(pixel(390, 465)).toEqual(YELLOW_RGB)
  })

  it('does not let a registration replace a built-in type', async () => {
    const { pixel } = await render([shape()], instance =>
      instance.register.shapeList([{ ...cornerTriangle, type: ShapeType.RECT }])
    )
    expect(pixel(390, 465)).toEqual(YELLOW_RGB)
  })

  it('neither fills a registered line nor draws text on it', async () => {
    const { text, firstFill } = await render(
      [shape({ type: 'cornerLine', strokeWidth: 2, text: 'Hi' })],
      instance =>
        instance.register.shapeList([
          { ...cornerTriangle, type: 'cornerLine', isLine: true }
        ])
    )
    expect(text).not.toContain('Hi')
    expect(firstFill(YELLOW)).toBe(-1)
  })

  it('warns once per unregistered type', async () => {
    const messages = await warnings(
      [
        shape({ type: 'cornerTriangle' }),
        shape({ type: 'cornerTriangle', y: 500 }),
        shape({ type: 'other', y: 600 })
      ],
      undefined,
      2
    )
    expect(messages).toHaveLength(2)
    expect(messages[0]).toContain('"cornerTriangle"')
    expect(messages[1]).toContain('"other"')
    expect(messages[0]).toContain('register.shapeList')
  })

  it('does not warn about built-in, registered or hidden shapes', async () => {
    const messages = await warnings(
      [
        shape(),
        shape({ type: 'cornerTriangle', y: 500 }),
        shape({ type: 'other', y: 600 }, { hide: true })
      ],
      instance => instance.register.shapeList([cornerTriangle])
    )
    expect(messages).toEqual([])
  })
})
