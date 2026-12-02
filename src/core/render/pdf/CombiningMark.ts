import { jsPDF } from 'jspdf'
import type { Context2d } from 'jspdf'

// jsPDF lays a string out glyph after glyph with the font's advances. It has
// no mark positioning (OpenType GPOS), so a Hebrew point or an Arabic haraka
// is drawn beside its letter, taking room, and its Arabic shaper does not skip
// marks, so the letters around one lose their joining. Text holding such marks
// is drawn in two passes instead: the letters alone, the way the text would
// have been drawn, then each mark over its letter, placed the way HarfBuzz
// places marks when a font has no positioning data (fallback positioning, see
// positionMark below).

/*
 * recategorizeCombiningClass, positionMark and the mark loop in
 * fillTextWithMarks are ported from HarfBuzz src/hb-ot-shape-fallback.cc,
 * and MODIFIED_COMBINING_CLASS from src/hb-unicode.hh:
 *
 * Copyright © 2011,2012  Google, Inc.
 *
 *  This is part of HarfBuzz, a text shaping library.
 *
 * Permission is hereby granted, without written agreement and without
 * license or royalty fees, to use, copy, modify, and distribute this
 * software and its documentation for any purpose, provided that the
 * above copyright notice and the following two paragraphs appear in
 * all copies of this software.
 *
 * IN NO EVENT SHALL THE COPYRIGHT HOLDER BE LIABLE TO ANY PARTY FOR
 * DIRECT, INDIRECT, SPECIAL, INCIDENTAL, OR CONSEQUENTIAL DAMAGES
 * ARISING OUT OF THE USE OF THIS SOFTWARE AND ITS DOCUMENTATION, EVEN
 * IF THE COPYRIGHT HOLDER HAS BEEN ADVISED OF THE POSSIBILITY OF SUCH
 * DAMAGE.
 *
 * THE COPYRIGHT HOLDER SPECIFICALLY DISCLAIMS ANY WARRANTIES, INCLUDING,
 * BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND
 * FITNESS FOR A PARTICULAR PURPOSE.  THE SOFTWARE PROVIDED HEREUNDER IS
 * ON AN "AS IS" BASIS, AND THE COPYRIGHT HOLDER HAS NO OBLIGATION TO
 * PROVIDE MAINTENANCE, SUPPORT, UPDATES, ENHANCEMENTS, OR MODIFICATIONS.
 */

// Canonical combining classes (UnicodeData.txt) of the Hebrew and Arabic marks
const MARK_CLASS_RANGE_LIST: Array<[number, number, number]> = [
  // Hebrew accents
  [0x0591, 0x0591, 220],
  [0x0592, 0x0595, 230],
  [0x0596, 0x0596, 220],
  [0x0597, 0x0599, 230],
  [0x059a, 0x059a, 222],
  [0x059b, 0x059b, 220],
  [0x059c, 0x05a1, 230],
  [0x05a2, 0x05a7, 220],
  [0x05a8, 0x05a9, 230],
  [0x05aa, 0x05aa, 220],
  [0x05ab, 0x05ac, 230],
  [0x05ad, 0x05ad, 222],
  [0x05ae, 0x05ae, 228],
  [0x05af, 0x05af, 230],
  // Hebrew points
  [0x05b0, 0x05b0, 10], // sheva
  [0x05b1, 0x05b1, 11], // hataf segol
  [0x05b2, 0x05b2, 12], // hataf patah
  [0x05b3, 0x05b3, 13], // hataf qamats
  [0x05b4, 0x05b4, 14], // hiriq
  [0x05b5, 0x05b5, 15], // tsere
  [0x05b6, 0x05b6, 16], // segol
  [0x05b7, 0x05b7, 17], // patah
  [0x05b8, 0x05b8, 18], // qamats
  [0x05b9, 0x05ba, 19], // holam, holam haser for vav
  [0x05bb, 0x05bb, 20], // qubuts
  [0x05bc, 0x05bc, 21], // dagesh
  [0x05bd, 0x05bd, 22], // meteg
  [0x05bf, 0x05bf, 23], // rafe
  [0x05c1, 0x05c1, 24], // shin dot
  [0x05c2, 0x05c2, 25], // sin dot
  [0x05c4, 0x05c4, 230],
  [0x05c5, 0x05c5, 220],
  [0x05c7, 0x05c7, 18], // qamats qatan
  [0xfb1e, 0xfb1e, 26], // point varika
  // Arabic
  [0x0610, 0x0617, 230],
  [0x0618, 0x0618, 30],
  [0x0619, 0x0619, 31],
  [0x061a, 0x061a, 32],
  [0x064b, 0x064b, 27], // fathatan
  [0x064c, 0x064c, 28], // dammatan
  [0x064d, 0x064d, 29], // kasratan
  [0x064e, 0x064e, 30], // fatha
  [0x064f, 0x064f, 31], // damma
  [0x0650, 0x0650, 32], // kasra
  [0x0651, 0x0651, 33], // shadda
  [0x0652, 0x0652, 34], // sukun
  [0x0653, 0x0654, 230],
  [0x0655, 0x0656, 220],
  [0x0657, 0x065b, 230],
  [0x065c, 0x065c, 220],
  [0x065d, 0x065e, 230],
  [0x065f, 0x065f, 220],
  [0x0670, 0x0670, 35], // superscript alef
  [0x06d6, 0x06dc, 230],
  [0x06df, 0x06e2, 230],
  [0x06e3, 0x06e3, 220],
  [0x06e4, 0x06e4, 230],
  [0x06e7, 0x06e8, 230],
  [0x06ea, 0x06ea, 220],
  [0x06eb, 0x06ec, 230],
  [0x06ed, 0x06ed, 220]
]

const MARK_CLASS = new Map<number, number>()
for (const [start, end, combiningClass] of MARK_CLASS_RANGE_LIST) {
  for (let code = start; code <= end; code++) {
    MARK_CLASS.set(code, combiningClass)
  }
}

const MARK_REG = new RegExp(
  `[${MARK_CLASS_RANGE_LIST.map(
    ([start, end]) => `\\u{${start.toString(16)}}-\\u{${end.toString(16)}}`
  ).join('')}]`,
  'u'
)

export function hasCombiningMark(text: unknown): text is string {
  return typeof text === 'string' && MARK_REG.test(text)
}

// HarfBuzz hb-unicode.hh: HB_MODIFIED_COMBINING_CLASS_CCC10…CCC35, the order
// marks are sorted in (Hebrew after the SBL Hebrew manual, Arabic shadda first)
const MODIFIED_COMBINING_CLASS: Record<number, number> = {
  10: 22, // sheva
  11: 15, // hataf segol
  12: 16, // hataf patah
  13: 17, // hataf qamats
  14: 23, // hiriq
  15: 18, // tsere
  16: 19, // segol
  17: 20, // patah
  18: 21, // qamats & qamats qatan
  19: 14, // holam & holam haser for vav
  20: 24, // qubuts
  21: 12, // dagesh
  22: 25, // meteg
  23: 13, // rafe
  24: 10, // shin dot
  25: 11, // sin dot
  26: 26, // point varika
  27: 28, // fathatan
  28: 29, // dammatan
  29: 30, // kasratan
  30: 31, // fatha
  31: 32, // damma
  32: 33, // kasra
  33: 27, // shadda
  34: 34, // sukun
  35: 35 // superscript alef
}

// HarfBuzz hb_unicode_combining_class_t
const ATTACHED_BELOW_LEFT = 200
const ATTACHED_BELOW = 202
const ATTACHED_ABOVE = 214
const ATTACHED_ABOVE_RIGHT = 216
const BELOW_LEFT = 218
const BELOW = 220
const BELOW_RIGHT = 222
const ABOVE_LEFT = 228
const ABOVE = 230
const ABOVE_RIGHT = 232

function getModifiedCombiningClass(combiningClass: number): number {
  return MODIFIED_COMBINING_CLASS[combiningClass] ?? combiningClass
}

// From HarfBuzz hb-ot-shape-fallback.cc recategorize_combining_class, Hebrew
// and Arabic cases (keyed by the Unicode class instead of HarfBuzz's
// HB_MODIFIED_COMBINING_CLASS_CCCnn names for it)
function recategorizeCombiningClass(combiningClass: number): number {
  if (combiningClass >= 200) return combiningClass
  switch (combiningClass) {
    /* Hebrew */
    case 10: /* sheva */
    case 11: /* hataf segol */
    case 12: /* hataf patah */
    case 13: /* hataf qamats */
    case 14: /* hiriq */
    case 15: /* tsere */
    case 16: /* segol */
    case 17: /* patah */
    case 18: /* qamats & qamats qatan */
    case 20: /* qubuts */
    case 22 /* meteg */:
      return BELOW
    case 23 /* rafe */:
      return ATTACHED_ABOVE
    case 24 /* shin dot */:
      return ABOVE_RIGHT
    case 25: /* sin dot */
    case 19 /* holam & holam haser for vav */:
      return ABOVE_LEFT
    case 26 /* point varika */:
      return ABOVE
    case 21 /* dagesh */:
      break
    /* Arabic and Syriac */
    case 27: /* fathatan */
    case 28: /* dammatan */
    case 30: /* fatha */
    case 31: /* damma */
    case 33: /* shadda */
    case 34: /* sukun */
    case 35 /* superscript alef */:
      return ABOVE
    case 29: /* kasratan */
    case 32 /* kasra */:
      return BELOW
  }
  return getModifiedCombiningClass(combiningClass)
}

// hb_glyph_extents_t, in font units, y up: yBearing is the top of the ink and
// height is negative
interface IGlyphExtents {
  xBearing: number
  yBearing: number
  width: number
  height: number
}

// The parts of jsPDF's TTFFont (font.metadata) read here
interface ITTFFont {
  head: { unitsPerEm: number }
  hmtx: { forGlyph(id: number): { advance: number } }
  glyf: {
    glyphFor(id: number): {
      xMin: number
      yMin: number
      xMax: number
      yMax: number
    } | null
  }
  characterToGlyph(code: number): number
}

function getGlyphExtents(font: ITTFFont, glyphId: number): IGlyphExtents {
  const glyph = font.glyf.glyphFor(glyphId)
  if (!glyph) return { xBearing: 0, yBearing: 0, width: 0, height: 0 }
  return {
    xBearing: glyph.xMin,
    yBearing: glyph.yMax,
    width: glyph.xMax - glyph.xMin,
    height: glyph.yMin - glyph.yMax
  }
}

// From HarfBuzz hb-ot-shape-fallback.cc position_mark: the offset of a mark
// from its base's origin. `base` is updated so the next mark of the same
// class stacks on this one. (The DOUBLE_BELOW / DOUBLE_ABOVE cases are left
// out: no Hebrew or Arabic mark has those classes.)
function positionMark(
  base: IGlyphExtents,
  mark: IGlyphExtents,
  combiningClass: number,
  yGap: number
): { x: number; y: number } {
  let x = 0
  let y = 0

  /* Classes without dedicated placement are centered horizontally. */

  /* X positioning */
  switch (combiningClass) {
    case ATTACHED_BELOW_LEFT:
    case BELOW_LEFT:
    case ABOVE_LEFT:
      /* Left align. */
      x = base.xBearing - mark.xBearing
      break

    case ATTACHED_ABOVE_RIGHT:
    case BELOW_RIGHT:
    case ABOVE_RIGHT:
      /* Right align. */
      x = base.xBearing + base.width - mark.width - mark.xBearing
      break

    default:
      /* Center align. */
      x =
        base.xBearing +
        Math.trunc((base.width - mark.width) / 2) -
        mark.xBearing
      break
  }

  /* Y positioning */
  switch (combiningClass) {
    case BELOW_LEFT:
    case BELOW:
    case BELOW_RIGHT:
      /* Add gap, fall-through. */
      base.height -= yGap
    // falls through

    case ATTACHED_BELOW_LEFT:
    case ATTACHED_BELOW:
      y = base.yBearing + base.height - mark.yBearing
      /* Never shift up "below" marks. */
      if (yGap > 0 === y > 0) {
        base.height -= y
        y = 0
      }
      base.height += mark.height
      break

    case ABOVE_LEFT:
    case ABOVE:
    case ABOVE_RIGHT:
      /* Add gap, fall-through. */
      base.yBearing += yGap
      base.height -= yGap
    // falls through

    case ATTACHED_ABOVE:
    case ATTACHED_ABOVE_RIGHT:
      y = base.yBearing - mark.yBearing - mark.height
      /* Don't shift down "above" marks too much. */
      if (yGap > 0 !== y > 0) {
        const correction = -Math.trunc(y / 2)
        base.yBearing += correction
        base.height -= correction
        y += correction
      }
      base.yBearing -= mark.height
      base.height += mark.height
      break
  }
  return { x, y }
}

// Glyphs jsPDF's Arabic shaper merges letters into, by the number of letters
const LIGATURE_SIZE: Record<number, number> = {
  0xfef5: 2, // lam with alef (madda, hamza above, hamza below, plain),
  0xfef6: 2, // isolated and final forms
  0xfef7: 2,
  0xfef8: 2,
  0xfef9: 2,
  0xfefa: 2,
  0xfefb: 2,
  0xfefc: 2,
  0xfdf2: 4 // allah
}

interface IMark {
  value: string
  combiningClass: number
}

// Draws `text` at (x, y): `fillText` draws the letters, through the same path
// the whole text would have taken, then each mark is drawn over its letter.
// Returns false, having drawn nothing, when the marks cannot be placed (a
// standard font, or text not aligned left); draw the text as usual then.
export function fillTextWithMarks(
  ctx: Context2d,
  pdf: jsPDF,
  text: string,
  x: number,
  y: number,
  bidiOptions: object,
  fillText: (text: string) => void
): boolean {
  const font: ITTFFont | undefined = (pdf.internal as any).getFont().metadata
  if (
    !font?.glyf ||
    !font.hmtx ||
    typeof font.characterToGlyph !== 'function'
  ) {
    return false
  }
  if (ctx.textAlign !== 'left' && ctx.textAlign !== 'start') return false
  // the letters, and the marks over each one (a mark with no letter before it
  // stays a letter)
  let letters = ''
  const markListMap = new Map<number, IMark[]>()
  for (let i = 0; i < text.length; i++) {
    const combiningClass = MARK_CLASS.get(text.charCodeAt(i))
    if (combiningClass === undefined || !letters) {
      letters += text[i]
      continue
    }
    const index = letters.length - 1
    const markList = markListMap.get(index) || []
    markList.push({ value: text[i], combiningClass })
    markListMap.set(index, markList)
  }
  // where jsPDF draws each letter: its shaper turns letters into presentation
  // forms one for one, except the ligatures, then its bidi engine puts the
  // shaped string in visual order
  const shaped: string = (pdf as any).processArabic(letters)
  const shapedIndexList: number[] = []
  const componentList: number[] = []
  let letterIndex = 0
  for (let s = 0; s < shaped.length && letterIndex < letters.length; s++) {
    const size =
      shaped[s] === letters[letterIndex]
        ? 1
        : LIGATURE_SIZE[shaped.charCodeAt(s)] || 1
    for (let c = 0; c < size; c++) {
      shapedIndexList[letterIndex + c] = s
      componentList[letterIndex + c] = c
    }
    letterIndex += size
  }
  if (
    letterIndex !== letters.length ||
    shapedIndexList[letters.length - 1] !== shaped.length - 1
  ) {
    return false
  }
  // jsPDF's text() takes the input as visual unless told otherwise
  const options: Record<string, unknown> = { ...bidiOptions }
  if (typeof options.isInputVisual !== 'boolean') options.isInputVisual = true
  const bidiEngine = new (jsPDF as any).__bidiEngine__(options)
  const sourceIndexList: number[] = []
  const visual: string = bidiEngine.doBidiReorder(shaped, sourceIndexList)
  const visualIndexList: number[] = []
  sourceIndexList.forEach((source, index) => (visualIndexList[source] = index))
  // pen position of each glyph, in context2d units (jsPDF's font size is in
  // points, its document unit px)
  const unitsPerEm = font.head.unitsPerEm
  const scale = pdf.getFontSize() / pdf.internal.scaleFactor / unitsPerEm
  const charSpace = (pdf as any).getCharSpace() || 0
  // jsPDF's text() leaves out a character above U+00FF the font has no glyph
  // for, so it takes no room
  const isLeftOut = (code: number) =>
    code > 0xff && !font.characterToGlyph(code)
  const advanceOf = (code: number) =>
    isLeftOut(code)
      ? 0
      : font.hmtx.forGlyph(font.characterToGlyph(code)).advance
  const penList = [x]
  for (let v = 0; v < visual.length; v++) {
    const code = visual.charCodeAt(v)
    penList.push(
      penList[v] + (isLeftOut(code) ? 0 : advanceOf(code) * scale + charSpace)
    )
  }

  fillText(letters)

  // hb-ot-shape-fallback.cc position_around_base
  const yGap = Math.trunc(unitsPerEm / 16)
  for (const [index, markList] of markListMap) {
    const shapedIndex = shapedIndexList[index]
    const visualIndex = visualIndexList[shapedIndex]
    const baseCode = visual.charCodeAt(visualIndex)
    const baseExtents = getGlyphExtents(font, font.characterToGlyph(baseCode))
    /* Use horizontal advance for horizontal positioning. */
    baseExtents.xBearing = 0
    baseExtents.width = advanceOf(baseCode)
    // a mark on a ligature goes over its own letter (jsPDF's ligatures are
    // all Arabic, right to left)
    const componentCount = shapedIndexList.filter(
      shapedIndexItem => shapedIndexItem === shapedIndex
    ).length
    const componentExtents = { ...baseExtents }
    if (componentCount > 1) {
      const component = componentList[index]
      componentExtents.xBearing += Math.trunc(
        ((componentCount - 1 - component) * componentExtents.width) /
          componentCount
      )
      componentExtents.width = Math.trunc(
        componentExtents.width / componentCount
      )
    }
    const sortedMarkList = [...markList].sort(
      (a, b) =>
        getModifiedCombiningClass(a.combiningClass) -
        getModifiedCombiningClass(b.combiningClass)
    )
    let lastCombiningClass = -1
    let clusterExtents = componentExtents
    for (const mark of sortedMarkList) {
      const combiningClass = recategorizeCombiningClass(mark.combiningClass)
      if (lastCombiningClass !== combiningClass) {
        lastCombiningClass = combiningClass
        clusterExtents = { ...componentExtents }
      }
      const markExtents = getGlyphExtents(
        font,
        font.characterToGlyph(mark.value.charCodeAt(0))
      )
      const offset = positionMark(
        clusterExtents,
        markExtents,
        combiningClass,
        yGap
      )
      ;(ctx as any).fillText(
        mark.value,
        penList[visualIndex] + offset.x * scale,
        y - offset.y * scale
      )
    }
  }
  return true
}
