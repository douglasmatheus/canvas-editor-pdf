import { defaultTextBoxAttr } from '../../../dataset/constant/TextBox'
import { EditorZone } from '../../../dataset/enum/Editor'
import { ElementType } from '../../../dataset/enum/Element'
import { DeepRequired, IPadding } from '../../../interface/Common'
import { IEditorOption } from '../../../interface/Editor'
import { IElement, IElementPosition } from '../../../interface/Element'
import { IRow } from '../../../interface/Row'
import { getUUID } from '../../../utils'
import type { IRenderContext } from '../../render/model/RenderContext'
import { DrawPdf } from '../DrawPdf'

// canvas-editor-pdf: copied from upstream's core/draw/interactive/TextBox.ts
// (6b9fe43b, #888). Only the layout and painting half is here: the editing
// half (insertTextBox, setTextBoxValue, getTextBoxValue, setTextBoxProperties,
// locationTextBox, deleteTextBox, exitTextBox, moveAnchor, hit-testing and the
// position-context getters) works on the cursor, range and events, which this
// fork does not have. The trace-hidden check is dropped, and render passes
// drawRow no SVG scene key or selection, as everywhere else here.

export interface ITextBoxLayout {
  id: string
  element: IElement
  // 锚点在正文中的下标
  index: number
  pageNo: number
  valueList: IElement[]
  rowList: IRow[]
  positionList: IElementPosition[]
  // 以下均为缩放后的页内坐标
  x: number
  y: number
  width: number
  height: number
  padding: IPadding
  innerWidth: number
  // 行缓存来源：内嵌排版仅在宽度或内容变化时重算
  sourceValueList?: IElement[]
  sourceInnerWidth?: number
}

/** 管理文本框锚点、内嵌排版、渲染及编辑上下文 */
export class TextBox {
  private draw: DrawPdf
  private options: DeepRequired<IEditorOption>

  private layoutMap: Map<IElement, ITextBoxLayout>
  // 当前计算得到的文本框列表（文档顺序）
  private layoutList: ITextBoxLayout[]

  constructor(draw: DrawPdf) {
    this.draw = draw
    this.options = draw.getOptions()
    this.layoutMap = new Map()
    this.layoutList = []
  }

  // 正文断行时登记锚点，文档中不存在文本框时后续计算无需扫描
  public computeAnchor(element: IElement) {
    if (this.layoutMap.has(element)) return
    this.layoutMap.set(element, {
      id: element.id || getUUID(),
      element,
      index: 0,
      pageNo: 0,
      valueList: element.valueList || [],
      rowList: [],
      positionList: [],
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      padding: [0, 0, 0, 0],
      innerWidth: 0
    })
  }

  // 文本框锚点不参与行内排版，正文每次计算后刷新锚点下标、页码及内嵌位置；
  // 文本框内容编辑不参与增量排版，仅增量计算成功时内嵌行缓存必然仍有效
  public compute(isIncremental = false) {
    this.layoutList = []
    // 文档中不存在文本框时跳过扫描
    if (!this.layoutMap.size) return
    const visitedSet = new Set<IElement>()
    const pageRowList = this.draw.getPageRowList()
    for (let pageNo = 0; pageNo < pageRowList.length; pageNo++) {
      for (const row of pageRowList[pageNo]) {
        for (let j = 0; j < row.elementList.length; j++) {
          const element = row.elementList[j]
          if (element.type !== ElementType.TEXT_BOX) continue
          visitedSet.add(element)
          const layout = this.layoutMap.get(element)!
          layout.index = row.startIndex + j
          layout.pageNo = pageNo
          if (!isIncremental) {
            layout.rowList = []
          }
          this.refreshLayout(layout)
          this.layoutList.push(layout)
        }
      }
    }
    // 清理已删除锚点的缓存
    for (const element of this.layoutMap.keys()) {
      if (!visitedSet.has(element)) {
        this.layoutMap.delete(element)
      }
    }
  }

  // 依据元素属性重算几何信息、内嵌行及位置信息
  public refreshLayout(layout: ITextBoxLayout) {
    const { element } = layout
    const textBox = element.textBox || {}
    const { scale } = this.options
    const padding = textBox.padding || defaultTextBoxAttr.padding
    layout.padding = <IPadding>padding.map(v => v * scale)
    layout.width = (element.width || defaultTextBoxAttr.width) * scale
    layout.height = (element.height || defaultTextBoxAttr.height) * scale
    // 未指定坐标时默认使用锚点所在位置
    if (textBox.x === undefined || textBox.y === undefined) {
      const anchorPosition = this.draw.getPosition().getOriginalPositionList()[
        layout.index
      ]
      const [anchorX, anchorY] = anchorPosition?.coordinate.leftTop || [0, 0]
      layout.x = (textBox.x ?? anchorX / scale) * scale
      layout.y = (textBox.y ?? anchorY / scale) * scale
    } else {
      layout.x = textBox.x * scale
      layout.y = textBox.y * scale
    }
    layout.innerWidth = Math.max(
      layout.width - layout.padding[1] - layout.padding[3],
      0
    )
    // 内嵌排版不参与分页与分栏
    if (
      !layout.rowList.length ||
      layout.sourceValueList !== element.valueList ||
      layout.sourceInnerWidth !== layout.innerWidth
    ) {
      layout.valueList = element.valueList || []
      layout.rowList = this.draw.computeRowList({
        innerWidth: layout.innerWidth,
        elementList: layout.valueList,
        isFromTable: true
      })
      layout.sourceValueList = layout.valueList
      layout.sourceInnerWidth = layout.innerWidth
    }
    const positionList: IElementPosition[] = []
    this.draw.getPosition().computePageRowPosition({
      positionList,
      rowList: layout.rowList,
      pageNo: layout.pageNo,
      startRowIndex: 0,
      startIndex: 0,
      startX: layout.x + layout.padding[3],
      startY: layout.y + layout.padding[0],
      innerWidth: layout.innerWidth,
      zone: EditorZone.MAIN
    })
    layout.positionList = positionList
  }

  public getLayoutList(): ITextBoxLayout[] {
    return this.layoutList
  }

  public getPageLayoutList(pageNo: number): ITextBoxLayout[] {
    return this.layoutList.filter(layout => layout.pageNo === pageNo)
  }

  public getLayoutById(id: string): ITextBoxLayout | null {
    return this.layoutList.find(layout => layout.id === id) || null
  }

  private _isHide(element: IElement) {
    return !!element.hide
  }

  private _getBorderWidth(element: IElement) {
    const borderWidth =
      element.textBox?.borderWidth ?? defaultTextBoxAttr.borderWidth
    return borderWidth * this.options.scale
  }

  // 外框吸附到设备像素：细边框落在像素边界时会被抗锯齿成粗细不均
  private _getDeviceRect(layout: ITextBoxLayout) {
    const pixelRatio = this.draw.getPagePixelRatio()
    const snap = (value: number) => Math.round(value * pixelRatio) / pixelRatio
    const x = snap(layout.x)
    const y = snap(layout.y)
    return {
      x,
      y,
      width: snap(layout.x + layout.width) - x,
      height: snap(layout.y + layout.height) - y
    }
  }

  public render(ctx: IRenderContext, pageNo: number) {
    if (!this.layoutList.length) return
    for (const layout of this.getPageLayoutList(pageNo)) {
      const { element } = layout
      if (this._isHide(element)) continue
      const { x, y, width, height } = this._getDeviceRect(layout)
      const {
        backgroundColor = defaultTextBoxAttr.backgroundColor,
        borderColor
      } = element.textBox || {}
      ctx.save()
      // 超出文本框的内容裁剪
      ctx.beginPath()
      ctx.rect(x, y, width, height)
      ctx.clip()
      ctx.fillStyle = backgroundColor
      ctx.fillRect(x, y, width, height)
      this.draw.drawRow(ctx, {
        elementList: layout.valueList,
        positionList: layout.positionList,
        rowList: layout.rowList,
        pageNo,
        startIndex: 0,
        innerWidth: layout.innerWidth,
        zone: EditorZone.MAIN
      })
      ctx.restore()
      const borderWidth = this._getBorderWidth(element)
      if (borderWidth > 0) {
        ctx.strokeStyle = borderColor || defaultTextBoxAttr.borderColor
        ctx.lineWidth = borderWidth
        ctx.strokeRect(
          x + borderWidth / 2,
          y + borderWidth / 2,
          width - borderWidth,
          height - borderWidth
        )
      }
    }
  }
}
