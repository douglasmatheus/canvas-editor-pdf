import type { ICustomShape } from '../../interface/Shape'
import type { ShapeParticle } from '../draw/particle/shape/ShapeParticle'

// canvas-editor-pdf: copied from upstream's core/register/Register.ts
// (9e7823e7, #1535), with shapeList only. contextMenuList,
// getContextMenuList, shortcutList and langMap plug into the editor's UI
// (context menu, shortcuts, translations), which this fork does not have.
// Upstream's Editor exposes it as editor.register; DrawPdf does the same.

interface IRegisterPayload {
  shape: ShapeParticle
}

export class Register {
  public shapeList: (payload: ICustomShape[]) => void

  constructor(payload: IRegisterPayload) {
    const { shape } = payload
    this.shapeList = shape.registerShapeList.bind(shape)
  }
}
