// import { IElement, ImageDisplay, IRange } from '@hufe921/canvas-editor'
import { EditorZone } from '../dataset/enum/Editor'
import { IElement, IElementFillRect, IElementPosition } from './Element'
import { ITd } from './table/Td'
import { IRow, IRowElement } from './Row'
import { ImageDisplay } from '../dataset/enum/Common'
import { IRange } from './Range'
// import { IRow, IRowElement } from '@hufe921/canvas-editor/dist/src/editor/interface/Row'
// import { ITd } from '@hufe921/canvas-editor/dist/src/editor/interface/table/Td'

export interface ICurrentPosition {
  index: number
  x?: number
  y?: number
  isCheckbox?: boolean
  isRadio?: boolean
  isControl?: boolean
  isImage?: boolean
  isLabel?: boolean
  isTable?: boolean
  isDirectHit?: boolean
  trIndex?: number
  tdIndex?: number
  tdValueIndex?: number
  tdId?: string
  trId?: string
  tableId?: string
  tablePath?: ITablePositionContext[]
  zone?: EditorZone
  hitLineStartIndex?: number
}

export interface IGetPositionByXYPayload {
  x: number
  y: number
  pageNo?: number
  isTable?: boolean
  td?: ITd
  // 单元格所属表格元素（定位表格可视原点）
  tableElement?: IElement
  tablePosition?: IElementPosition
  elementList?: IElement[]
  positionList?: IElementPosition[]
}

export type IGetFloatPositionByXYPayload = IGetPositionByXYPayload & {
  imgDisplays: ImageDisplay[]
}

export interface IPositionContext {
  isTable: boolean
  isCheckbox?: boolean
  isRadio?: boolean
  isControl?: boolean
  isImage?: boolean
  isLabel?: boolean
  isDirectHit?: boolean
  index?: number
  trIndex?: number
  tdIndex?: number
  tdId?: string
  trId?: string
  tableId?: string
  tablePath?: ITablePositionContext[]
}

export interface ITablePositionContext {
  index: number
  trIndex: number
  tdIndex: number
  tdId?: string
  trId?: string
  tableId?: string
}

export interface IComputeRowPositionPayload {
  row: IRow
  innerWidth: number
}

export interface IComputePageRowPositionPayload {
  positionList: IElementPosition[]
  rowList: IRow[]
  pageNo: number
  startRowIndex: number
  startIndex: number
  startX: number
  startY: number
  innerWidth: number
  isTable?: boolean
  index?: number
  tdIndex?: number
  trIndex?: number
  tdValueIndex?: number
  zone?: EditorZone
  // 当前单元格所属表格元素（定位表格可视原点）
  tableElement?: IElement
  tablePosition?: IElementPosition
}

export interface IComputePageRowPositionResult {
  x: number
  y: number
  index: number
}

export interface IFloatPosition {
  pageNo: number
  element: IElement
  position: IElementPosition
  isTable?: boolean
  index?: number
  tdIndex?: number
  trIndex?: number
  tdValueIndex?: number
  zone?: EditorZone
}

export interface ILocationPosition {
  zone: EditorZone
  range: IRange
  positionContext: IPositionContext
}

export interface ISetSurroundPositionPayload {
  row: IRow
  rowElement: IRowElement
  rowElementRect: IElementFillRect
  pageNo: number
  availableWidth: number
  surroundElementList: IElement[]
}
