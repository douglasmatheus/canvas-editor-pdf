import type { IRenderContext } from '../../render/model/RenderContext'
import { EDITOR_PREFIX } from '../../../dataset/constant/Editor'
import { ImageDisplay } from '../../../dataset/enum/Common'
import { IEditorOption } from '../../../interface/Editor'
import { ElementType } from '../../../dataset/enum/Element'
import { IElement } from '../../../interface/Element'
import { convertStringToBase64 } from '../../../utils'
import { getRotatedRectSize, normalizeRotation } from '../../../utils/image'
import { DrawPdf } from '../DrawPdf'
import { DeepRequired } from '../../../interface/Common'
import { platform } from '../../../platform/current'

export class ImageParticle {
  protected draw: DrawPdf
  protected options: DeepRequired<IEditorOption>
  protected imageCache: Map<string, HTMLImageElement>
  // private container: HTMLDivElement
  private floatImageContainer: HTMLDivElement | null
  private floatImage: HTMLImageElement | null

  constructor(draw: DrawPdf) {
    this.draw = draw
    this.options = draw.getOptions()
    // this.container = draw.getContainer()
    this.imageCache = new Map()
    this.floatImageContainer = null
    this.floatImage = null
  }

  public getOriginalMainImageList(): IElement[] {
    const imageList: IElement[] = []
    const getImageList = (elementList: IElement[]) => {
      for (const element of elementList) {
        if (element.type === ElementType.TABLE) {
          const trList = element.trList!
          for (let r = 0; r < trList.length; r++) {
            const tr = trList[r]
            for (let d = 0; d < tr.tdList.length; d++) {
              const td = tr.tdList[d]
              getImageList(td.value)
            }
          }
        } else if (element.type === ElementType.IMAGE) {
          imageList.push(element)
        }
      }
    }
    // 获取正文图片列表
    getImageList(this.draw.getOriginalMainElementList())
    return imageList
  }

  private _countImagesBeforeTarget(
    elementList: IElement[],
    targetElement: IElement
  ): number {
    let count = 0
    for (const element of elementList) {
      if (element === targetElement) break
      if (element.type === ElementType.TABLE) {
        const trList = element.trList!
        for (const tr of trList) {
          for (const td of tr.tdList) {
            count += this._countImagesBeforeTarget(td.value, targetElement)
          }
        }
      } else if (element.type === ElementType.IMAGE) {
        count++
      }
    }
    return count
  }

  public createFloatImage(element: IElement) {
    const { scale } = this.options
    // 复用浮动元素
    let floatImageContainer = this.floatImageContainer
    let floatImage = this.floatImage
    if (!floatImageContainer) {
      floatImageContainer = document.createElement('div')
      floatImageContainer.classList.add(`${EDITOR_PREFIX}-float-image`)
      // this.container.append(floatImageContainer)
      this.floatImageContainer = floatImageContainer
    }
    if (!floatImage) {
      floatImage = document.createElement('img')
      floatImageContainer.append(floatImage)
      this.floatImage = floatImage
    }
    floatImageContainer.style.display = 'none'
    floatImage.style.width = `${element.width! * scale}px`
    floatImage.style.height = `${element.height! * scale}px`
    // 浮动图片初始信息
    const height = this.draw.getHeight()
    const pageGap = this.draw.getPageGap()
    const preY = this.draw.getPageNo() * (height + pageGap)
    const imgFloatPosition = element.imgFloatPosition!
    floatImageContainer.style.left = `${imgFloatPosition.x * scale}px`
    floatImageContainer.style.top = `${preY + imgFloatPosition.y * scale}px`
    floatImage.src = element.value
  }

  public dragFloatImage(movementX: number, movementY: number) {
    if (!this.floatImageContainer) return
    this.floatImageContainer.style.display = 'block'
    // 之前的坐标加移动长度
    const x = parseFloat(this.floatImageContainer.style.left) + movementX
    const y = parseFloat(this.floatImageContainer.style.top) + movementY
    this.floatImageContainer.style.left = `${x}px`
    this.floatImageContainer.style.top = `${y}px`
  }

  public destroyFloatImage() {
    if (this.floatImageContainer) {
      this.floatImageContainer.style.display = 'none'
    }
  }

  protected addImageObserver(promise: Promise<unknown>) {
    this.draw.getImageObserver().add(promise)
  }

  protected getFallbackImage(width: number, height: number): HTMLImageElement {
    const tileSize = 8
    const x = (width - Math.ceil(width / tileSize) * tileSize) / 2
    const y = (height - Math.ceil(height / tileSize) * tileSize) / 2
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
                  <rect width="${width}" height="${height}" fill="url(#mosaic)" />
                  <defs>
                    <pattern id="mosaic" x="${x}" y="${y}" width="${tileSize * 2
      }" height="${tileSize * 2}" patternUnits="userSpaceOnUse">
                      <rect width="${tileSize}" height="${tileSize}" fill="#cccccc" />
                      <rect width="${tileSize}" height="${tileSize}" fill="#cccccc" transform="translate(${tileSize}, ${tileSize})" />
                    </pattern>
                  </defs>
                </svg>`
    const fallbackImage = new Image()
    fallbackImage.src = `data:image/svg+xml;base64,${convertStringToBase64(
      svg
    )}`
    return fallbackImage
  }

  private _drawImageWithCrop(
    ctx2d: IRenderContext,
    img: string,
    element: IElement,
    x: number,
    y: number,
    width: number,
    height: number
  ) {
    if (element.imgCrop) {
      const {
        x: cropX,
        y: cropY,
        width: cropWidth,
        height: cropHeight
      } = element.imgCrop
      // canvas-editor-pdf: jsPDF places the cropped region correctly but
      // draws the whole image around it; clip to the destination rectangle
      ctx2d.save()
      ctx2d.beginPath()
      ctx2d.rect(x, y, width, height)
      ctx2d.clip()
      ctx2d.drawImage(
        img,
        cropX,
        cropY,
        cropWidth,
        cropHeight,
        x,
        y,
        width,
        height
      )
      ctx2d.restore()
    } else {
      ctx2d.drawImage(img, x, y, width, height)
    }
  }

  private _renderCaption(
    ctx2d: IRenderContext,
    element: IElement,
    x: number,
    y: number,
    width: number,
    height: number
  ) {
    if (!element.imgCaption?.value) return
    const { scale, imgCaption } = this.options
    let captionText = element.imgCaption.value
    // 替换特殊字符
    if (captionText.includes('{imageNo}')) {
      const elementList = this.draw.getOriginalMainElementList()
      const imageNo = this._countImagesBeforeTarget(elementList, element) + 1
      captionText = captionText.replace(/\{imageNo\}/g, String(imageNo))
    }
    const fontSize = (element.imgCaption.size || imgCaption.size) * scale
    const fontFamily = element.imgCaption.font || imgCaption.font
    const color = element.imgCaption.color || imgCaption.color
    const font = `${fontSize}px ${fontFamily}`
    ctx2d.save()
    ctx2d.font = font
    ctx2d.fillStyle = color
    ctx2d.textAlign = 'center'
    // 超出图片宽度后省略
    let displayText = captionText
    const textMetrics = this.draw
      .getTextMeasurer()
      .measureText(captionText, font)
    if (textMetrics.width > width) {
      let left = 0
      let right = captionText.length
      while (left < right) {
        const mid = Math.ceil((left + right) / 2)
        const truncated = captionText.substring(0, mid)
        if (
          this.draw.getTextMeasurer().measureText(truncated + '...', font)
            .width <= width
        ) {
          left = mid
        } else {
          right = mid - 1
        }
      }
      displayText = captionText.substring(0, left) + '...'
    }
    const captionTop = (element.imgCaption.top ?? imgCaption.top) * scale
    const captionY =
      y + height + captionTop + textMetrics.actualBoundingBoxAscent
    const captionX = x + width / 2
    ctx2d.fillText(displayText, captionX, captionY)
    ctx2d.restore()
  }

  public render(
    ctx2d: IRenderContext,
    element: IElement,
    x: number,
    y: number
  ) {
    if (!element.value) return
    const { scale } = this.options
    const width = element.width! * scale
    const height = element.height! * scale
    const rotation = normalizeRotation(element.imgRotation || 0)
    const isFloat =
      element.imgDisplay === ImageDisplay.SURROUND ||
      element.imgDisplay === ImageDisplay.FLOAT_TOP ||
      element.imgDisplay === ImageDisplay.FLOAT_BOTTOM
    // 行内图片以旋转外接框为排版占位，原图在外接框内居中绘制
    const { width: layoutWidth, height: layoutHeight } = isFloat
      ? { width, height }
      : getRotatedRectSize(width, height, rotation)
    if (rotation) {
      ctx2d.save()
      ctx2d.translate(x + layoutWidth / 2, y + layoutHeight / 2)
      ctx2d.rotate((rotation * Math.PI) / 180)
      this._drawImageWithCrop(
        ctx2d,
        element.value,
        element,
        -width / 2,
        -height / 2,
        width,
        height
      )
      ctx2d.restore()
    } else {
      this._drawImageWithCrop(ctx2d, element.value, element, x, y, width, height)
    }
    this._renderCaption(ctx2d, element, x, y, layoutWidth, layoutHeight)
  }
}

/**
 * Convert an SVG string to a PNG data URL.
 *
 * Kept exported for back-compat with pre-0.1.0 consumers that called this
 * manually before the lib started handling LaTeX conversion internally
 * (see formatElementList in src/utils/element.ts). Internal callers in
 * the LaTeX pipeline route through here as well, so adapting this single
 * function is what makes LaTeX work in Node — `platform.svgToPngDataUrl`
 * resolves to a DOM canvas + Image in the browser shim, and to
 * @resvg/resvg-js in the Node shim.
 *
 * The `format` parameter is accepted for back-compat but only 'png' is
 * actually produced — both shims emit PNG regardless.
 */
export function svgString2Image(
  svgString: string,
  width: number,
  height: number,
  _format: string,
  callback: { (pngData: any): void; (arg0: string): void }
) {
  return platform.svgToPngDataUrl(svgString, width, height).then(pngData => {
    callback(pngData)
    return pngData
  })
}