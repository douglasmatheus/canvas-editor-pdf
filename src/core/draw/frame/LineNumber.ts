import type { IRenderContext } from '../../render/model/RenderContext'
import { LineNumberType } from '../../../dataset/enum/LineNumber'
import { TextDirection } from '../../../dataset/enum/TextDirection'
import { DeepRequired } from '../../../interface/Common'
import { IEditorOption } from '../../../interface/Editor'
import { DrawPdf } from '../DrawPdf'

export class LineNumber {
  private draw: DrawPdf
  private options: DeepRequired<IEditorOption>

  constructor(draw: DrawPdf) {
    this.draw = draw
    this.options = draw.getOptions()
  }

  public render(ctx2d: IRenderContext, pageNo: number) {
    const {
      scale,
      lineNumber: { color, size, font, right, type }
    } = this.options
    const { width, margins } = this.draw.getPageSize(pageNo)
    const positionList = this.draw.getPosition().getOriginalMainPositionList()
    const pageRowList = this.draw.getPageRowList()
    const rowList = pageRowList[pageNo]
    const fontStyle = `${size * scale}px ${font}`
    const isRtl = this.options.defaultDirection === TextDirection.RTL
    ctx2d.save()
    ctx2d.fillStyle = color
    ctx2d.font = fontStyle
    for (let i = 0; i < rowList.length; i++) {
      const row = rowList[i]
      const {
        coordinate: { leftBottom }
      } = row.fragmentPosition || positionList[row.startIndex]
      const seq = type === LineNumberType.PAGE ? i + 1 : row.rowIndex + 1
      const textMetrics = this.draw
        .getTextMeasurer()
        .measure({ value: `${seq}` }, fontStyle)
      // RTL 页面将行号放到正文右侧，文字仍按正常数字顺序绘制
      const x = isRtl
        ? width - margins[1] + right * scale
        : margins[3] - textMetrics.width - right * scale
      const y = leftBottom[1] - textMetrics.actualBoundingBoxAscent
      ctx2d.fillText(`${seq}`, x, y)
    }
    ctx2d.restore()
  }
}
