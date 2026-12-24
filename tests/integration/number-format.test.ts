import { describe, it, expect } from 'vitest'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { DrawPdf } from '../../src/core/draw/DrawPdf'
import { ZERO } from '../../src/dataset/constant/Common'
import { ControlType } from '../../src/dataset/enum/Control'
import { ElementType } from '../../src/dataset/enum/Element'
import type {
  IControl,
  IControlNumberFormat
} from '../../src/interface/Control'
import type { IElement } from '../../src/interface/Element'

// canvas-editor 78cf748c (#1538): a number control with
// `numberExclusiveOptions.format` shows its value in that format, so the
// exporter formats it the same way in formatElementList.
async function controlText(
  value: string,
  format?: IControlNumberFormat
): Promise<string> {
  const main: IElement[] = [
    { value: ZERO },
    { value: 'A' },
    {
      type: ElementType.CONTROL,
      value: '',
      control: {
        type: ControlType.NUMBER,
        value: [{ value }],
        ...(format ? { numberExclusiveOptions: { format } } : {})
      } as IControl
    },
    { value: 'B' }
  ]
  const instance = new DrawPdf({ pageNumber: { disabled: true } }, { main })
  instance.render()
  const bytes = new Uint8Array(
    instance.getPdf().output('arraybuffer') as ArrayBuffer
  )
  const doc = await getDocument({ data: bytes, verbosity: 0 }).promise
  const content = await (await doc.getPage(1)).getTextContent()
  const raw = content.items
    .map(item => ('str' in item ? item.str : ''))
    .join('')
  // Text comes back glyph by glyph with positional gaps
  return raw.replace(/\s+/g, '').match(/A(.*)B/)?.[1] ?? raw
}

describe('number control format', () => {
  it('shows a plain value with thousands separators and fixed decimals', async () => {
    expect(
      await controlText('1234.5', {
        thousandsSeparator: ',',
        decimalPlaces: 2
      })
    ).toBe('1,234.50')
  })

  it('rounds extra decimals half up', async () => {
    expect(
      await controlText('-0.125', { decimalPlaces: 2 })
    ).toBe('-0.13')
  })

  it('uses the configured decimal separator', async () => {
    expect(
      await controlText('1234567.891', {
        thousandsSeparator: '.',
        decimalSeparator: ',',
        decimalPlaces: 2
      })
    ).toBe('1.234.567,89')
  })

  it('keeps a value the editor already formatted', async () => {
    expect(
      await controlText('1.234,50', {
        thousandsSeparator: '.',
        decimalSeparator: ',',
        decimalPlaces: 2
      })
    ).toBe('1.234,50')
  })

  it('leaves text that is not a number as it is', async () => {
    expect(
      await controlText('12a', { thousandsSeparator: ',', decimalPlaces: 2 })
    ).toBe('12a')
  })

  it('leaves the value alone without a format', async () => {
    expect(await controlText('1234.5')).toBe('1234.5')
  })
})
