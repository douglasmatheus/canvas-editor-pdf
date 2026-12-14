import { GState } from 'jspdf'
import { ZERO } from '../../../../dataset/constant/Common'
import {
  defaultShapeAttr,
  SHAPE_DEFAULT_HEIGHT,
  SHAPE_DEFAULT_SIZE,
  SHAPE_MIN_SIZE
} from '../../../../dataset/constant/Shape'
import { ImageDisplay } from '../../../../dataset/enum/Common'
import { EditorZone } from '../../../../dataset/enum/Editor'
import { ElementType } from '../../../../dataset/enum/Element'
import { RowFlex } from '../../../../dataset/enum/Row'
import { ShapeType } from '../../../../dataset/enum/Shape'
import type { DeepRequired } from '../../../../interface/Common'
import type { IEditorOption } from '../../../../interface/Editor'
import type { IElement, IElementPosition } from '../../../../interface/Element'
import type { IRow } from '../../../../interface/Row'
import type { ICustomShape } from '../../../../interface/Shape'
import { getUUID } from '../../../../utils'
import { formatElementList, getIsShapeInFlow } from '../../../../utils/element'
import { getRotatedRectSize } from '../../../../utils/image'
import type { IRenderContext } from '../../../render/model/RenderContext'
import { DrawPdf } from '../../DrawPdf'
import { drawShapePath, isLineShape } from './ShapePath'

// canvas-editor-pdf: copied from upstream's
// core/draw/particle/shape/ShapeParticle.ts (9e7823e7 and d3176395, #1535).
// Only the layout and painting half is here: the editing half (insertShape,
// setShapeProperties, locationShape, deleteShape, exitShape, moveAnchor,
// enterEdit, hit-testing, the position-context getters and the drag-to-create
// draft) works on the cursor, range and events, which this fork does not have.
// registerShapeList (DrawPdf.register.shapeList) does not re-render: register
// before render(). The trace-hidden checks are dropped, and _renderText passes
// drawRow no SVG scene key or selection, as everywhere else here. jsPDF's context2d keeps
// globalAlpha but never applies it (only 0 hides), so each opacity is also set
// as a graphics state, as Watermark does.

const SHAPE_TEXT_PADDING = 6

export interface IShapeLayout {
  id: string
  element: IElement
  index: number
  pageNo: number
  valueList: IElement[]
  rowList: IRow[]
  // 光标与键盘导航使用页内坐标，绘制使用形状局部坐标
  positionList: IElementPosition[]
  localPositionList: IElementPosition[]
  innerWidth: number
  // 缓存未变化的文字排版，移动和旋转时只更新页内坐标
  sourceValueList?: IElement[]
  sourceInnerWidth?: number
  sourceHeight?: number
  sourcePageNo?: number
  sourceX?: number
  sourceY?: number
  sourceRotation?: number
  // 以下均为缩放后的页内坐标
  x: number
  y: number
  width: number
  height: number
}

/** 管理浮动形状锚点、矢量渲染、内嵌文字排版和拖曳创建草稿。 */
export class ShapeParticle {
  private draw: DrawPdf
  private options: DeepRequired<IEditorOption>
  private layoutMap: Map<IElement, IShapeLayout>
  private layoutList: IShapeLayout[]
  private customShapeList: ICustomShape[]

  constructor(draw: DrawPdf) {
    this.draw = draw
    this.options = draw.getOptions()
    this.layoutMap = new Map()
    this.layoutList = []
    this.customShapeList = []
  }

  public registerShapeList(payload: ICustomShape[]) {
    payload.forEach(shape => {
      const index = this.customShapeList.findIndex(
        item => item.type === shape.type
      )
      if (~index) {
        this.customShapeList[index] = shape
      } else {
        this.customShapeList.push(shape)
      }
    })
  }

  public isLineShape(type: ShapeType | string) {
    return isLineShape(type, this.customShapeList)
  }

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
      localPositionList: [],
      innerWidth: 0,
      x: 0,
      y: 0,
      width: 0,
      height: 0
    })
  }

  public compute() {
    this.layoutList = []
    if (!this.layoutMap.size) return
    const visitedSet = new Set<IElement>()
    const pageRowList = this.draw.getPageRowList()
    for (let pageNo = 0; pageNo < pageRowList.length; pageNo++) {
      for (const row of pageRowList[pageNo]) {
        for (let j = 0; j < row.elementList.length; j++) {
          const element = row.elementList[j]
          if (element.type !== ElementType.SHAPE) continue
          visitedSet.add(element)
          const layout = this.layoutMap.get(element)
          if (!layout) continue
          layout.index = row.startIndex + j
          layout.pageNo = pageNo
          this.refreshLayout(layout)
          this.layoutList.push(layout)
        }
      }
    }
    for (const element of this.layoutMap.keys()) {
      if (!visitedSet.has(element)) this.layoutMap.delete(element)
    }
  }

  private _createValueList(text = ''): IElement[] {
    const valueList = Array.from(text).map(value => ({ value }))
    formatElementList(valueList, {
      editorOptions: this.options,
      isForceCompensation: true
    })
    return valueList
  }

  private _ensureValueList(element: IElement): IElement[] {
    const shape = element.shape!
    if (!element.valueList?.length) {
      element.valueList = this._createValueList(shape.text || '')
    }
    const fontSize = shape.fontSize ?? defaultShapeAttr.fontSize
    const color = shape.textColor ?? defaultShapeAttr.textColor
    element.valueList.forEach(item => {
      item.rowFlex = RowFlex.CENTER
      item.size ??= fontSize
      item.color ??= color
    })
    return element.valueList
  }

  // 行内占位为旋转外接框，本体在外接框内居中
  private _applyInlinePosition(layout: IShapeLayout, x: number, y: number) {
    const outerSize = getRotatedRectSize(
      layout.width,
      layout.height,
      layout.element.shape?.rotation || 0
    )
    layout.x = x + (outerSize.width - layout.width) / 2
    layout.y = y + (outerSize.height - layout.height) / 2
  }

  public refreshLayout(layout: IShapeLayout) {
    const { element } = layout
    const shape = element.shape
    if (!shape) return
    const { scale } = this.options
    layout.width =
      Math.max(element.width || SHAPE_DEFAULT_SIZE, SHAPE_MIN_SIZE) * scale
    layout.height =
      Math.max(element.height || SHAPE_DEFAULT_HEIGHT, SHAPE_MIN_SIZE) * scale
    if (getIsShapeInFlow(element)) {
      // 行内形状坐标取自行内排版位置（含行内垂直偏移）
      const anchorPosition = this.draw.getPosition().getOriginalPositionList()[
        layout.index
      ]
      const [anchorX, anchorY] = anchorPosition?.coordinate.leftTop || [0, 0]
      this._applyInlinePosition(
        layout,
        anchorX,
        anchorY + (anchorPosition?.ascent || 0)
      )
    } else if (shape.x === undefined || shape.y === undefined) {
      const anchorPosition = this.draw.getPosition().getOriginalPositionList()[
        layout.index
      ]
      const [anchorX, anchorY] = anchorPosition?.coordinate.leftTop || [0, 0]
      layout.x = (shape.x ?? anchorX / scale) * scale
      layout.y = (shape.y ?? anchorY / scale) * scale
    } else {
      layout.x = shape.x * scale
      layout.y = shape.y * scale
    }
    const valueList = element.valueList?.length
      ? element.valueList
      : this._createValueList(shape.text || '')
    layout.innerWidth = Math.max(
      layout.width - SHAPE_TEXT_PADDING * 2 * scale,
      1
    )
    const isTextDirty =
      !layout.rowList.length ||
      layout.sourceValueList !== valueList ||
      layout.sourceInnerWidth !== layout.innerWidth
    if (isTextDirty) {
      element.valueList = valueList
      layout.valueList = this._ensureValueList(element)
      // 首个零宽字符只是排版补偿；内部换行还原为换行符
      shape.text = layout.valueList
        .slice(layout.valueList[0]?.value === ZERO ? 1 : 0)
        .map(item => (item.value === ZERO ? '\n' : item.value))
        .join('')
      layout.rowList = this.draw.computeRowList({
        innerWidth: layout.innerWidth,
        elementList: layout.valueList,
        isFromTable: true
      })
      layout.sourceValueList = layout.valueList
      layout.sourceInnerWidth = layout.innerWidth
    }
    const isPositionDirty =
      isTextDirty ||
      layout.sourceHeight !== layout.height ||
      layout.sourcePageNo !== layout.pageNo
    if (isPositionDirty) {
      const contentHeight = layout.rowList.reduce(
        (height, row) => height + row.height,
        0
      )
      const startY = Math.max(
        -layout.height / 2 + SHAPE_TEXT_PADDING * scale,
        -contentHeight / 2
      )
      const localPositionList: IElementPosition[] = []
      this.draw.getPosition().computePageRowPosition({
        positionList: localPositionList,
        rowList: layout.rowList,
        pageNo: layout.pageNo,
        startRowIndex: 0,
        startIndex: 0,
        startX: -layout.innerWidth / 2,
        startY,
        innerWidth: layout.innerWidth,
        zone: EditorZone.MAIN
      })
      layout.localPositionList = localPositionList
      layout.sourceHeight = layout.height
      layout.sourcePageNo = layout.pageNo
    }
    const rotation = shape.rotation || 0
    const isPagePositionDirty =
      isPositionDirty ||
      layout.sourceX !== layout.x ||
      layout.sourceY !== layout.y ||
      layout.sourceRotation !== rotation
    if (isPagePositionDirty) {
      const cx = layout.x + layout.width / 2
      const cy = layout.y + layout.height / 2
      const angle = (rotation * Math.PI) / 180
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      const toPagePoint = (point: number[]) => {
        const [x, y] = point
        return [cx + x * cos - y * sin, cy + x * sin + y * cos]
      }
      layout.positionList = layout.localPositionList.map(position => ({
        ...position,
        coordinate: {
          leftTop: toPagePoint(position.coordinate.leftTop),
          leftBottom: toPagePoint(position.coordinate.leftBottom),
          rightTop: toPagePoint(position.coordinate.rightTop),
          rightBottom: toPagePoint(position.coordinate.rightBottom)
        }
      }))
      layout.sourceX = layout.x
      layout.sourceY = layout.y
      layout.sourceRotation = rotation
    }
  }

  public getPageLayoutList(pageNo: number): IShapeLayout[] {
    return this.layoutList.filter(layout => layout.pageNo === pageNo)
  }

  public getLayoutById(id: string): IShapeLayout | null {
    return this.layoutList.find(layout => layout.id === id) || null
  }

  // canvas-editor-pdf: types of the visible shapes that are neither built in
  // nor registered; drawShapePath draws those as a rectangle (see
  // DrawPdf._warnUnregisteredShapeTypes)
  public getUnknownShapeTypeList(): string[] {
    const builtinTypeSet = new Set<string>(Object.values(ShapeType))
    const typeSet = new Set<string>()
    for (const { element } of this.layoutList) {
      const type = element.shape?.type
      if (
        !type ||
        element.hide ||
        builtinTypeSet.has(type) ||
        this.customShapeList.some(shape => shape.type === type)
      ) {
        continue
      }
      typeSet.add(type)
    }
    return [...typeSet]
  }

  public render(
    ctx: IRenderContext,
    pageNo: number,
    displays?: ImageDisplay[]
  ) {
    const layoutList = this.getPageLayoutList(pageNo)
    for (const layout of layoutList) {
      const { element } = layout
      if (element.hide) {
        continue
      }
      // 按显示模式分层绘制，行内形状由 drawRow 绘制
      if (
        displays &&
        !displays.includes(element.shapeDisplay ?? ImageDisplay.FLOAT_TOP)
      ) {
        continue
      }
      this._renderShape(ctx, layout)
      this._renderText(ctx, layout)
    }
  }

  public renderInline(
    ctx: IRenderContext,
    element: IElement,
    x: number,
    y: number
  ) {
    const layout = this.layoutMap.get(element)
    if (!layout) return
    if (element.hide) {
      return
    }
    this._applyInlinePosition(layout, x, y)
    this._renderShape(ctx, layout)
    this._renderText(ctx, layout)
  }

  private _renderShape(ctx: IRenderContext, layout: IShapeLayout) {
    const { element, x, y, width, height } = layout
    const shape = element.shape!
    const { scale } = this.options
    ctx.save()
    const opacity = shape.opacity ?? defaultShapeAttr.opacity
    ctx.globalAlpha = opacity
    // canvas-editor-pdf: see the note at the top of the file
    ctx.setGState(new GState({ opacity, 'stroke-opacity': opacity }))
    ctx.translate(x + width / 2, y + height / 2)
    ctx.rotate(((shape.rotation || 0) * Math.PI) / 180)
    ctx.scale(shape.flipHorizontal ? -1 : 1, shape.flipVertical ? -1 : 1)
    ctx.beginPath()
    drawShapePath(ctx, shape.type, -width / 2, -height / 2, width, height, {
      properties: shape.properties,
      customShapeList: this.customShapeList
    })
    if (!this.isLineShape(shape.type) && shape.fillColor !== 'transparent') {
      ctx.globalAlpha =
        opacity * (shape.fillOpacity ?? defaultShapeAttr.fillOpacity)
      // canvas-editor-pdf: see the note at the top of the file
      ctx.setGState(
        new GState({
          opacity: opacity * (shape.fillOpacity ?? defaultShapeAttr.fillOpacity)
        })
      )
      ctx.fillStyle = shape.fillColor ?? defaultShapeAttr.fillColor
      ctx.fill()
    }
    const strokeWidth = shape.strokeWidth ?? defaultShapeAttr.strokeWidth
    if (strokeWidth > 0) {
      ctx.globalAlpha =
        opacity * (shape.strokeOpacity ?? defaultShapeAttr.strokeOpacity)
      // canvas-editor-pdf: see the note at the top of the file
      ctx.setGState(
        new GState({
          'stroke-opacity':
            opacity * (shape.strokeOpacity ?? defaultShapeAttr.strokeOpacity)
        })
      )
      ctx.strokeStyle = shape.strokeColor ?? defaultShapeAttr.strokeColor
      ctx.lineWidth = strokeWidth * scale
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.setLineDash((shape.dashArray || []).map(value => value * scale))
      ctx.stroke()
    }
    ctx.restore()
  }

  private _renderText(ctx: IRenderContext, layout: IShapeLayout) {
    const { element, x, y, width, height } = layout
    const shape = element.shape!
    if (this.isLineShape(shape.type) || !layout.valueList.length) return
    const { scale } = this.options
    const padding = SHAPE_TEXT_PADDING * scale
    ctx.save()
    ctx.globalAlpha = shape.opacity ?? defaultShapeAttr.opacity
    // canvas-editor-pdf: see the note at the top of the file
    const opacity = shape.opacity ?? defaultShapeAttr.opacity
    ctx.setGState(new GState({ opacity, 'stroke-opacity': opacity }))
    ctx.translate(x + width / 2, y + height / 2)
    ctx.rotate(((shape.rotation || 0) * Math.PI) / 180)
    ctx.beginPath()
    ctx.rect(
      -width / 2 + padding,
      -height / 2 + padding,
      Math.max(width - padding * 2, 0),
      Math.max(height - padding * 2, 0)
    )
    ctx.clip()
    this.draw.drawRow(ctx, {
      elementList: layout.valueList,
      positionList: layout.localPositionList,
      rowList: layout.rowList,
      pageNo: layout.pageNo,
      startIndex: 0,
      innerWidth: layout.innerWidth,
      zone: EditorZone.MAIN
    })
    ctx.restore()
  }
}
