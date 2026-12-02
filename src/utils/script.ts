// canvas-editor-pdf only (not in upstream): character tests for the places
// where the fork handles right-to-left text differently from canvas-editor,
// because jsPDF does not do what a browser canvas does by itself. See
// LayoutEngine._setRowDirection, TextParticle._renderDirectional and
// PdfRenderer._fillText.

// Right-to-left scripts (Hebrew, Arabic, Syriac, Thaana, N'Ko, Samaritan,
// Mandaic and the historic ones above U+10800), their presentation forms, and
// the explicit marks RLM, RLE, RLO and RLI. A loose test, on purpose: text it
// catches by mistake (an Arabic digit alone, say) only takes the bidi path,
// which lays left-to-right text out as before.
export const RIGHT_TO_LEFT_REG =
  /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF\u200F\u202B\u202E\u2067\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u

// Arabic, Syriac, N'Ko, Mandaic and their neighbours: the right-to-left
// scripts whose letters join, so a letter is not as wide alone as inside its
// word, and the width of one letter of a word cannot always be told apart.
export const JOINING_SCRIPT_REG = /[\u0600-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/
