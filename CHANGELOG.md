# Changelog

## Unreleased

### Added
- Number control formats: `numberExclusiveOptions.format` on a number control
  (canvas-editor 1.5.0 #1538) — `thousandsSeparator`, `decimalPlaces` (padded
  with zeros, extra digits rounded half up) and `decimalSeparator` (default
  `.`).
  The value is drawn in that format, as the editor shows it (`1234.5` with
  `{ thousandsSeparator: ',', decimalPlaces: 2 }` → `1,234.50`); a value that
  is already formatted, or is not a number, is drawn as it is.

## 0.11.0 (2026-12-14)

### Added
- Text boxes: `textBox` elements (canvas-editor 1.4.0 #888). The element
  takes no room in the body; its `valueList` is laid out in a `width` ×
  `height` box drawn over the body text, at `textBox.x` / `textBox.y` (editor
  pixels from the top-left of its page; where the element sits when unset).
  `textBox` also takes `padding`, `borderColor`, `borderWidth` and
  `backgroundColor` (default `#F5F8FF`; `'transparent'` shows the text
  behind). Content that does not fit is cut off at the box's edge.
- Tables in line with text: `tableDisplay: 'block'` on a table element
  (canvas-editor 1.4.0 #1163). The table sits on the row of the text around
  it instead of a row of its own, moves to the next row when it does not fit,
  and is shrunk to the row's width unless `table.overflow` is set.
  `verticalAlign` on the table (`'top'`, the default, `'middle'` or
  `'bottom'`) places it against the row's text. Split across pages, the text
  before it stays with the first part and the text after it goes with the
  last. The default, `'inline'`, keeps the table on a row of its own.
- Shapes: `shape` elements (canvas-editor 1.4.0 #1535). `shape.type` is one of
  the built-in shapes (`ShapeType`: lines and arrows, rectangles, ellipses,
  polygons, stars, flowchart symbols, callouts…), drawn `width` × `height`
  with `fillColor`, `strokeColor`, `strokeWidth`, `dashArray`, `opacity` /
  `fillOpacity` / `strokeOpacity`, `rotation` (degrees) and `flipHorizontal` /
  `flipVertical`. `shape.text` (or the element's `valueList`) is centred
  inside, in `textColor` / `fontSize`. By default the shape floats over the
  text at `shape.x` / `shape.y` (editor pixels from the top-left of its page;
  where the element sits when unset). `shapeDisplay: 'float-bottom'` puts it
  under the text, `'block'` makes it flow with the text like an inline image,
  and `'inline'` gives it a row of its own.
- Custom shapes: `instance.register.shapeList([...])`, as
  `editor.register.shapeList` in the editor. A custom shape's outline is a
  function in your app, not part of the document, so register the same
  definitions before `render()` (see README, *Custom shapes*); it works in
  Node too. A shape type that is neither built in nor registered is drawn as a
  rectangle, and `render()` warns once per type. `ICustomShape`,
  `IShapePathContext` and `IShapePathPayload` are exported.
- The types follow canvas-editor 1.4.0 (`ElementType.SHAPE`, `shape`,
  `shapeDisplay`).

### Fixed
- The warning about fonts not registered with jsPDF also covers text in
  footnotes and text boxes.

## 0.10.0 (2026-12-02)

### Added
- Right-to-left and bidirectional text: `direction` on elements (`'ltr'`,
  `'rtl'`, `'auto'`) and `options.defaultDirection` (ported from
  canvas-editor 1.3.0 #451). A right-to-left row starts at the right margin
  and each run is painted in visual order, with numbers kept left to right
  and brackets mirrored. Tables, lists, line numbers and page numbers follow
  the direction, and justified Arabic is stretched with kashida.
  `RowFlex.START` / `RowFlex.END` align to the start or end of the row. The
  font must have the glyphs (Arabic, Hebrew…).
  - A Hebrew or Arabic word inside a left-to-right paragraph is drawn right to
    left with no `direction` set, as the editor shows it (there the browser
    reorders it by itself).
  - Hebrew points and Arabic harakat are drawn over their letters.
  - A justified directional line spreads its stretch between the words
    (Arabic-script text excepted) instead of leaving it at the end of the run.
  - Right-to-left text carries its original text (`ActualText`), which viewers
    that read it copy instead of the drawn glyphs.
- `imgRotation` on images: rotates the image, in degrees, about its centre;
  the layout reserves the rotated bounding box (canvas-editor #1523).
- A control's `underline` and `textDecoration` are applied to its value text,
  e.g. a double underline (canvas-editor #1530).
- The types follow canvas-editor 1.3.0 (`direction`, `defaultDirection`,
  `imgRotation`, `RowFlex.START` / `END`, `control.textDecoration`,
  `control.placeholder` as an element list).

### Fixed
- A wavy underline (`TextDecorationStyle.WAVY`) no longer makes `render()`
  throw.
- An empty control's placeholder is left out of the PDF. An image placeholder
  used to leave a blank space of its size.
- Text in a size that is not a whole number of points (18px, 14px, 10.5px…)
  is drawn at that size. jsPDF rounded it down, so the text came out slightly
  small and right-to-left lines fell short of the right margin.
- A font family named in lowercase (`'arial'`) is placed like any other; its
  text could drift from the layout and run into the next word.
- Every graphics state saved while drawing text is restored again; each fill
  used to leave one open.

## 0.9.0 (2026-11-14)

### Added
- Footnotes: `footnote` elements (ported from canvas-editor 1.2.0 #747). The
  reference is drawn as a superscript number, counted in document order, and
  the note is listed at the foot of the page that holds the reference, after
  its number and below a short separator line; the body text on that page
  breaks earlier to make room. Notes take at most half the page; lines that do
  not fit are left out, as in the editor. Paging mode only. Styled with
  `options.footnote` (`size`, `color`, `lineColor`, `lineWidth`, `gap`).
- Tab stops: `tabStops` on elements (ported from canvas-editor 1.1.0 #256).
  Each stop has a `position` (editor pixels from the left text edge), a `type`
  (`'left'`, `'center'` or `'right'` — where the text after the tab starts,
  centres or ends) and an optional `leader` (`'dot'`, `'hyphen'` or
  `'underline'`) that fills the gap.
- `options.hangPunctuation`: a closing CJK punctuation mark that does not fit
  at the end of a line hangs past the margin instead of taking the previous
  character to the next line (ported from canvas-editor 1.1.0 #692). Off by
  default.
- The types follow canvas-editor 1.2.0 (`ElementType.FOOTNOTE`, `tabStops`,
  `footnoteId`, `options.footnote`, `options.hangPunctuation`), so
  `editor.command.getValue()` from 1.2.0 goes to `DrawPdf` without a cast.

### Changed
- A tab with no tab stop to reach now moves to the next multiple of
  `defaultTabWidth` from the left text edge, as in the editor since 1.1.0. It
  used to always be `defaultTabWidth` wide, so text after a tab that did not
  start on a column moves left.

### Fixed
- A word next to a surround image moves past the image, or to the next line,
  as a whole; only the letters overlapping the image used to move, splitting
  the word (canvas-editor #1200).
- Centred and right-aligned lines are aligned within `indentRight`, as in
  canvas-editor 1.1.0.
- A line whose text exactly fills the width no longer wraps its last word
  because of rounding.

## 0.8.0 (2026-10-30)

### Added
- Area minimum height: `area.minHeight` (ported from canvas-editor 1.0.6
  #1051). An area whose content is shorter than `minHeight` (editor pixels,
  follows `scale`) is padded below its last row, so its background and border
  cover the full height and the content after it moves down. Taller content is
  left alone, and a hidden area is not padded. When the padding runs past the
  bottom of the page, the box is drawn to the page bottom and the remainder
  continues at the top of the next page, ahead of the following content; an
  area at the very end of the document continues onto an extra blank page
  (not when `pageNumber.maxPageNo` is already reached). The underline and
  highlight on the area's last row stay on the text. `area.resizable` is
  accepted in the data but has no effect in the PDF (it drives the editor's
  drag handle).
- Checkbox cross mark: `checkbox.markType` (`'check'` | `'cross'`) on the
  element, on a checkbox control, or as the global `options.checkbox.markType`
  — checked in that order, defaulting to the tick (ported from canvas-editor
  1.0.6 #1501). Checkbox list items carry their `markType` too.
- `options.checkbox.checkFillStyle`, `checkStrokeStyle` and `checkMarkColor`
  for the fill, border and mark of a **checked** box (ported from
  canvas-editor #1367). Defaults: `#5175f4`, `#5175f4`, `#ffffff` — the
  colours a checked box already had.
- `options.backend` (`'canvas'` | `'svg'`) is accepted in the options type,
  for parity with canvas-editor's new SVG rendering backend (#374), so an
  options object written for the editor type-checks here too. It has no
  effect on the PDF.
- Paragraph indent: `indentLeft`, `indentRight` and `indentFirstLine` on
  elements (ported from canvas-editor #725 #1190; editor pixels, follow
  `scale`). `indentLeft` moves every line of the paragraph, `indentRight`
  narrows it, and `indentFirstLine` moves only the first line — a negative
  value makes a hanging indent. A paragraph that opens with tabs hangs its
  wrapped lines under the text that follows the tabs.
- `control.flexDirection: 'column'` on checkbox and radio controls puts each
  option on its own line (ported from canvas-editor #652).
- Image crop: `imgCrop` (`{ x, y, width, height }` in the source image's
  pixels) draws only that region of the image, stretched over the element's
  box (ported from canvas-editor #1327). Images cropped in the editor used to
  come out whole in the PDF. The image is embedded as is (a JPEG stays a
  JPEG) and clipped, so it works in Node too.
- A `console.warn` when the document uses a font family that is not
  registered with jsPDF — `defaultFont` included — naming the family and how
  to load it. jsPDF falls back to a standard font silently, which is how CJK
  text ends up garbled. Each family is reported once per instance.

### Changed
- A text row's height no longer depends on the glyphs it holds (canvas-editor
  #1342, in the editor since 0.9.124): ascent and descent come from the
  font's own metrics. Rows with descenders, brackets or accented capitals used
  to be taller than plain rows; now every row in a given font has the same
  height, as in the editor.
- `options.checkbox.fillStyle` / `strokeStyle` now style the **unchecked**
  box (fill and border; defaults `#ffffff` / `#000000`), as they have in
  canvas-editor since 0.9.128. Before, this library still used the older
  meaning — `fillStyle` was the checked box's fill and border, `strokeStyle`
  its tick — so a document with custom checkbox colours came out different in
  the PDF than in the editor. With default options the only visible change is
  that an unchecked box now gets a white fill instead of none. If you set
  these options for the PDF only, move the values to `checkFillStyle` /
  `checkMarkColor`.

### Fixed
- Text measured in the wrong font in several places. List numbers are now
  measured in the list font, so an item's text starts the full gap after its
  number instead of crowding it. The page-break label and image-caption
  truncation are measured in their own fonts. The font's reference metrics,
  used for empty lines, tabs and the strikeout line, are measured in the
  element's font: they used to come out in the default size, so an empty
  paragraph in a large font was no taller than one in the default size.
- Line numbers are measured in `lineNumber.font` / `lineNumber.size` (they
  used the document's default font), and follow table rows that continue on
  the next page.
- `pageMode: 'continuity'` crashed `render()` (`Cannot read properties of
  undefined (reading 'style')`). The document now renders on a single page,
  at least paper-high, that grows to fit the content — like the editor's
  continuous mode. Note that some viewers (Acrobat among them) cap a page at
  200 inches, about 19 200 editor pixels, so a very long document can be cut
  off there.
- Text in a font family with a space in its name — the default
  `Microsoft YaHei`, `Segoe UI`, `Ink Free`… — came out in a standard PDF
  font in text watermarks, superscript and subscript and image captions,
  which garbled CJK text there; list and line numbers were in the wrong font
  too. jsPDF only resolves such a family when it is quoted; it now is. (Body
  text, hyperlinks, labels and page numbers set the font explicitly and were
  not affected.)
- Rectangles (page border, checkbox box, table outlines) are drawn as closed
  paths, so the corner where the outline starts is joined like the others.

## 0.7.2 (2026-10-15)

### Added
- Paragraph spacing: `spacingBefore` / `spacingAfter` on elements (ported
  from canvas-editor 1.0.5+ #499). `spacingBefore` is read from the newline
  that opens a paragraph (or the element right after it) and pushes that
  paragraph down; `spacingAfter` is read from the paragraph's last element and
  adds height below its last row. Both are in editor pixels and follow
  `scale`. List-item wraps are not spaced, and the first paragraph of the
  document gets no `spacingBefore`, matching the editor. The underline and
  highlight on a paragraph's last row stay on the text and don't stretch into
  the `spacingAfter` gap (canvas-editor #1498).
- Per-cell table borders: `borderColor` / `borderWidth` on a `td` (ported from
  canvas-editor #1053). A cell with either set is stroked after the regular
  table grid, so its edges win over the shared default lines; unset values
  fall back to the table's `borderColor` / `borderWidth`. When the cell also
  has `borderTypes`, only those sides are drawn; otherwise the full rectangle.

### Fixed
- `getValue({ extraPickAttrs })` dropped table row ids and every cell
  attribute outside the built-in list, even when asked for them. Row `id` now
  survives when `'id'` is requested, and cell attributes named in
  `extraPickAttrs` are kept (ported from canvas-editor #1492).
- A label's background box was sized with the top + **left** padding instead
  of top + bottom (ported from canvas-editor). The default padding is
  symmetric, so this only showed with a custom `label.padding` whose left
  side differed from its bottom — the box came out too short or too tall
  around the text.

## 0.7.1 (2026-09-14)

### Fixed
- `setValue()` (and the constructor) threw `TypeError: Cannot read properties
  of undefined (reading 'length')` when any element arrived with no `value`.
  `formatElementList` read `el.value.length` where canvas-editor's own copy of
  the same expression reads `el.value?.length` — a one-character divergence
  that had been in this fork since before 0.3.2. It only surfaced now because
  canvas-editor 1.x reworked `zipElementList`, and `pickElementAttr` passes
  `value: payload.value` through untouched, so documents started arriving with
  elements the older releases never produced.

  Note that the element is still rendered, and an undefined value reaches the
  page as the literal text `undefined` — `TextParticle` appends it to the run
  exactly as the editor's own `TextParticle` does. Emitting an element without
  a value is a data problem upstream of this library; the guarantee here is
  only that it no longer throws.

## 0.7.0 (2026-09-14)

> **Upgrading from 0.6.0** — no breaking changes; nothing in your code has to
> move. One packaging note, though: this package is still `0.x`, where a caret
> pins the *minor*. A `"canvas-editor-pdf": "^0.6.0"` range means
> `>=0.6.0 <0.7.0` and will **not** pick this release up on its own — bump it
> to `^0.7.0` by hand. (This release fixes the same trap on the other side: the
> `@hufe921/canvas-editor` peer range no longer excludes 1.x.)

### Added
- A type-level check on the consumer boundary
  (`tests/types/consumer-boundary.ts`, wired into `npm run type:check`). It
  compiles the README's snippet — `editor.command.getValue()` handed straight
  to `DrawPdf` — against the `@hufe921/canvas-editor` in `devDependencies`.
  Because TypeScript makes two string enums assignable only when their members
  match exactly, an upstream enum gaining a member now breaks this build
  instead of a consumer's project after release.
- **Mixed page orientations by section** (ported from canvas-editor). A page
  break element now accepts `paperDirection`, and page breaks act as section
  boundaries: every page from that break onward is laid out and emitted in the
  given direction until the next break. A break with no `paperDirection`
  returns to the document's global direction, and page 1 always follows the
  global direction. Portrait body text can now be followed by a landscape page
  for a wide table in a single PDF. Page geometry, margins, inner width,
  header/footer layout, column layout, page border, page number, watermark,
  line numbers and cross-page table splitting all resolve per page. New
  `getPageDirection(pageNo)`, `getPageDirectionList()` and `getPageSize(pageNo)`
  on `DrawPdf`; `paperDirection` survives `getValue()`.

### Changed
- **The `@hufe921/canvas-editor` peer range is no longer pinned to 0.9.x.**
  It was `^0.9.133`, which under semver means `>=0.9.133 <0.10.0` — a caret on
  a `0.x` version only widens the patch range, so canvas-editor 1.x failed to
  resolve and npm 7+ rejected the install outright. The range is now
  `>=0.9.133 <2.0.0`, covering 0.9.133 onward and the whole 1.x line.
  The coupling was never technical: after this release nothing in `src/` or in
  the published `.d.ts` files imports `@hufe921/canvas-editor` at all, so the
  only contract is the shape of the `options` / `data` passed to `DrawPdf`.
  The upper bound stops before a hypothetical 2.0, which could reshape the
  document model.
- **`@hufe921/canvas-editor` is now an optional peer dependency.** Nothing in
  the published bundles or `.d.ts` files references it, so a Node deployment
  that renders stored JSON no longer has to install the editor to satisfy npm.
  When it *is* installed the version range above still applies.
- `src/interface/Watermark.ts` took `NumberType` from `@hufe921/canvas-editor`
  while every other enum already came from the local copy in
  `src/dataset/enum/Common.ts` (identical values). It now uses the local one,
  which removes the last reference to the editor from the published package.

### Fixed
- Table cell slashes no longer re-stroke whatever path was still open
  (ported from canvas-editor). `_drawSlash` built its diagonal without
  `beginPath()`, so the slash `stroke()` also repainted the last path left
  behind — the table outline, or the page margin indicators — in the table's
  border colour.
- Each PDF page carried the *previous* page's dimensions and orientation.
  `_resetPdf()` opens jsPDF page 1, and `_createPage()` then added one page per
  document page, so the page count overshot by one and the trailing page was
  deleted — leaving jsPDF page N built from `_createPage(N-1)`. The defect was
  invisible while every page was the same size; it surfaced as soon as pages
  could differ. `_createPage(0)` now reuses the page `_resetPdf()` already
  opened.

## 0.6.0 (2026-08-01)

> **Migrating from 0.5.0** — four breaking changes, each detailed below:
> `getValue()` returns `IEditorData` directly (drop the `.data`);
> `table.overflow` now defaults to `false`; `modeRule.print.filterHideElementRow`
> and a set of unused `DrawPdf` methods (`getDataURL`, the `setPaper*` /
> `setPage*` reconfiguration setters, `setPrintData`, `forceUpdate`,
> `getRowCount`, `getCtx`) were removed; and `element.pagingId` / `pagingIndex`
> no longer exist in the data shape.

### Fixed
- LaTeX no longer hangs `setValue()` in the browser. The root cause was a
  browser-shim regression (0.4.0, Node-support refactor): `LaTexUtils.svg()`
  returns an already-wrapped `data:image/svg+xml;base64,…` URL, but
  `svgToPngDataUrl` wrapped it a second time — the resulting `<img>` never
  loaded and, with no `onerror` handler, the promise never resolved, stalling
  any awaited caller. LaTeX rendering no longer rasterizes at all (see below),
  so this path is gone; the shim was also hardened (uses an already-encoded
  data URL as-is, rejects on image load failure) for its remaining public use
  via `svgString2Image`.
- Nested ordered lists now number each level independently instead of running
  the count straight through. `getValue()` strips `listId` from a list's
  `valueList` items (only `listLevel` survives serialization), but
  `formatElementList` reused a single `listId` for the whole list, so nested
  items shared the parent's counter. It now assigns a distinct `listId` per
  `listLevel` on re-import (matching canvas-editor), so a child restarts at 1
  and the parent resumes afterward.
- `setValue()` no longer aborts early when a document has no header or footer.
  It used `return` instead of `continue` while iterating the header/main/footer
  zones, so a missing zone bailed out of the whole method before
  `setEditorData` ran, leaving the content unset.
- Table row height now adapts correctly for a row-spanning cell with tall
  content. When regrouping cells by column, the rowspan target was compared
  against the column index instead of the current row index, so a tall
  `rowspan` cell could land in the wrong row and its height not propagate.
  (Ported from canvas-editor.)
- A table that spans pages no longer corrupts `getValue()`. The old renderer
  paginated by *cloning* the table element per page (`pagingId`/`pagingIndex`)
  and merging the clones back on serialization; repeated (`pagingRepeat`)
  header rows survived the merge, so a 60-row table came back with 63 rows.
  Pagination is now render-only and the data layer keeps a single table.
- `new DrawPdf(editor.command.getValue().options, …)` and `updateOptions(...)`
  no longer raise a type error. canvas-editor's option types are a separate copy
  — and, when consumed from the editor's own source, a different module instance
  — so their enum-typed fields are nominally incompatible with this lib's and no
  type union can bridge them. The `options` parameter now accepts a loose object
  at the boundary (it is normalized by `mergeOption` anyway); pass this lib's
  `IEditorOption` for full autocomplete.

### Added
- Nested list rendering (aligned with canvas-editor): `element.listLevel` is now
  honored — nested markers and content indent per level, unordered bullets
  rotate by depth (disc → circle → square), and ordered-list numbering is
  tracked per `listId` so a parent list resumes its sequence after a nested
  child. (The editor-side indent/outdent commands were not ported — this
  library only renders.)

### Changed
- **Table pagination reworked** (ported from canvas-editor's optimize-table-
  pagination change). A table crossing a page boundary is now split into
  per-page *fragments* at the render layer — the data layer keeps one table
  element — instead of being cloned into several table elements. A row taller
  than the remaining space is split mid-row, `pagingRepeat` header rows are
  re-shown on continuation pages, and row-spanning cells carry across the
  break. New `TablePaging` module plus fragment-aware `TableParticle` and
  `Position`. **Breaking (data shape):** `element.pagingId` / `pagingIndex`
  are gone — they described the old clone-per-page model.
- LaTeX formulas now render as **vector paths** drawn straight onto the jsPDF
  context, instead of being rasterized to a PNG and placed as an image. Output
  is crisp at any zoom, the PDF is smaller, and the render path is fully
  synchronous (no `Image`/SVG decoding — it can never stall an awaited caller).
  The formula's polylines come from `LaTexUtils`; stroke color follows the
  element's `color`. `svgString2Image`/`platform.svgToPngDataUrl` remain
  exported for back-compat but are no longer used internally.
- A row whose visible content is entirely hidden (`element.hide` /
  `control.hide` / `area.hide`) now collapses to zero height in any non-design
  render mode, so hidden content leaves no blank gap in the exported PDF.
  Empty/newline-only rows are unaffected. Previously this only happened in
  PRINT mode, gated behind `modeRule.print.filterHideElementRow`.
- **Breaking (default change):** `table.overflow` now defaults to `false`
  (was `true`), matching canvas-editor. When `overflow` is false, a table wider
  than the content area is proportionally shrunk to fit (columns compress down
  to `table.defaultColMinWidth`, then stop) and its horizontal offset is reset —
  so wide tables no longer bleed past the page margin in the exported PDF. Set
  `table: { overflow: true }` to restore the old behavior. (Rendering side of
  canvas-editor's table-width-autofit feature; the editor-only autofit menu
  commands were not ported.)

### Removed
- **Breaking:** the `modeRule.print.filterHideElementRow` option. Hidden-row
  collapsing is now unconditional in non-design modes (see above), so the flag
  no longer had any effect.
- **Breaking:** a large dead-code cleanup dropped the unused interactive-editor
  layer that this PDF-only fork never exercised (cursor, mouse/keyboard events,
  `RangeManager`, zone, worker, previewer, table operate/tool, search, the
  `Control` module, shortcuts, i18n, clipboard and print helpers, and their
  CSS/SVG assets). Along with it, several `DrawPdf` public methods were removed:
  `getDataURL` (page-to-PNG export), `setPaperSize` / `setPaperDirection` /
  `setPaperMargin` / `setPageScale` / `setPagePixelRatio` / `setPageDevicePixel`
  (runtime paper/DPR reconfiguration — configure via the constructor instead),
  `setPrintData` / `clearPrintData`, `forceUpdate` (use `render()`),
  `getRowCount`, and `getCtx`. `updateOptions` was intentionally **kept**.
- **Breaking:** `getValue()` now returns the `IEditorData` object directly
  (`{ header, main, footer, graffiti }`) instead of the `IEditorResult` wrapper
  (`{ version, data, options }`). Read the returned object as the data itself —
  `getValue().data` is no longer valid.
- `getElementFont(el, scale)` was merged into `getFont(el, scale = 1)` (identical
  behavior). This is internal API; callers should use `getFont`.

## 0.5.0 (2026-07-09)

### Added
- **Multi-column layout** via a new `column` option (`count`, `gap`,
  `separator`, `separatorColor`, `separatorWidth`). Content flows
  column-by-column and only spills to the next page once the last column
  fills; optional separator lines are drawn between columns. Ignored in
  `CONTINUITY` page mode.
- **Per-page header/footer control**: `disabledPages` (page numbers on which
  the header/footer is hidden) and `editable` on the header/footer options,
  plus `inactiveAlpha`. Pages with disabled chrome reclaim the vertical space.
- **Nested tables** — tables inside table cells now lay out, render and
  paginate correctly (cell/element/position resolved through a table path).
- **Areas inside table cells** — an area's background/border/placeholder is now
  honored when the area lives within a `td`, positioned to the cell content box.
- Control `minWidth` is now honored across line wraps (placeholder elements are
  inserted to fill the remaining width and restored before each relayout).
- `areaHideDisabled` print-mode rule.

### Fixed
- LaTeX elements clear their target rect before drawing, avoiding overdraw when
  a page is re-rendered.
- **Text watermark rendering.** The non-repeating watermark is now centered on
  the page (was anchored near the bottom-left and rendered off-center), and
  `repeat: true` now actually tiles the text across the page (the previous
  code relied on a canvas pattern fill that jsPDF's `Context2d` doesn't
  support, so a repeating watermark drew nothing). `gap` spacing applies to the
  tiled layout. Image watermarks are unaffected (still single, non-repeating).
- **Page number font.** The page-number renderer rewrote the font family
  `Microsoft YaHei` → `Yahei` before drawing, but fonts register with jsPDF
  under a lowercased id (e.g. `microsoft yahei`) and no `Yahei` exists, so CJK
  page numbers (e.g. `第{pageNo}页/共{pageCount}页`) fell back to a Latin font
  and rendered as garbage. Page numbers now resolve the font the same way body
  text does — lowercasing the family to match the registered id and calling
  `setFont` — and the text is measured with that font so centered/right
  alignment stays accurate.

## 0.4.2 (2026-05-27)

### Fixed
- Added a `typesVersions` map for the `./node` subpath so consumers on
  TypeScript < 5.0 (classic `moduleResolution: "node"`, which doesn't read the
  `exports` `types` condition) can still resolve types for
  `import { DrawPdf } from 'canvas-editor-pdf/node'`. Without it, those projects
  hit `TS2307: Cannot find module 'canvas-editor-pdf/node'`. Modern resolution
  (`bundler`/`node16`/`nodenext`) keeps using the `exports` map.

## 0.4.1 (2026-05-27)

### Fixed
- Widened the `@napi-rs/canvas` peer dependency range from `^0.1.0` to
  `^0.1.0 || ^1.0.0`. 0.4.0 only accepted the 0.1.x line, so installing
  alongside `@napi-rs/canvas@1.x` (the current major) failed with an
  `ERESOLVE` peer conflict. Verified the render pipeline works unchanged on
  `@napi-rs/canvas@1.0.0`.

## 0.4.0 (2026-05-27)

### Added
- **Node.js support** via subpath export `canvas-editor-pdf/node`.
  Browser consumers continue using `import { DrawPdf } from 'canvas-editor-pdf'`;
  Node consumers use `import { DrawPdf } from 'canvas-editor-pdf/node'`. Same
  public API surface in both environments.
- Internal `src/platform/` shim that swaps DOM canvas / `fetch` / `Image` for
  `@napi-rs/canvas` / `node:fs` / `@resvg/resvg-js` in the Node build (selected
  via a `vite.config.ts` `resolve.alias` regex). `DrawPdf`, `Watermark` and
  `ImageParticle` are the only call sites that import the shim.
- `fontSource` option on `DrawPdf` constructor (`'cdn' | 'bundled' | { dir }`).
  Default is `'bundled'` in Node (reads `dist/font/` from the installed package)
  and `'cdn'` in the browser (preserves pre-0.4.0 behavior).
- `@napi-rs/canvas` and `@resvg/resvg-js` declared as **optional peer deps** —
  browser consumers don't install them; Node consumers do.
- Node smoke test at [scripts/smoke/node/run.mjs](scripts/smoke/node/run.mjs)
  and a paired browser smoke at [scripts/smoke/browser/](scripts/smoke/browser/).
- Copy-pasteable consumer examples under [examples/](examples/) (Next.js Pages
  & App Router, Express, standalone script, browser client).
- README sections **Node usage**, **Fonts / fontSource**, and a short
  **Running on a server** note.

### Changed
- **TypeScript** bumped from 4.9 → 5.9 (`skipLibCheck` enabled in `tsconfig`
  to silence stricter type errors from `@napi-rs/canvas`'s declaration file
  which uses TS 5+ features).
- **Vite** bumped from 2.x → 5.x. Vite 5 preserves `import.meta.url` in lib
  mode natively, which let me drop the `generateBundle` workaround plugin
  the v0.4.0 prototype needed. `src/platform/node.ts#getBundledFontPath`
  now reads `import.meta.url` directly.
- **prismjs** bumped to `^1.30.0` (fixes CVE-2022-23647 — not on the PDF render
  path but worth patching while we're here).
- TypeScript output now lands in `dist/types/` (browser entry types at
  `dist/types/index.d.ts`, Node entry at `dist/types/node.d.ts`). `vite-plugin-dts`
  removed in favor of a single `tsc` step.
- `engines.node` raised to `>=18.0.0` (Node 18 has native `fetch` + stable
  `node:` imports — both required by the Node platform shim).
- `import jsPDF from 'jspdf'` switched to named `import { jsPDF } from 'jspdf'`
  for Node ESM compatibility (jsPDF's CJS default-export shape makes the
  default import resolve to the namespace object, not the class).
- `src/dataset/enum/{Common,Editor,Element}.ts` switched from re-exporting
  `@hufe921/canvas-editor`'s runtime enums to inlining them locally. Required
  because the Node ESM build can't introspect canvas-editor's CJS bundle.
- `DrawPdf.getPagePixelRatio` falls back to `1` when `window` is undefined
  (Node has no `window.devicePixelRatio`).
- `build.sourcemap: true` moved out of `rollupOptions.output` (deprecated in
  Vite 5+).

### Fixed
- `window.btoa` calls in `src/utils/index.ts` and
  `src/core/draw/particle/latex/utils/LaTexUtils.ts` swapped for the global
  `btoa` (available in Node 16+ and all browsers).
- `HyperlinkParticle`, `DateParticle`, `BlockParticle` constructors now skip
  their DOM popup/container setup when `typeof document === 'undefined'`. PDF
  render path never touches those nodes, so this is safe and unblocks the
  Node bundle.
- `Watermark` no longer assumes `temporaryCanvas.style` exists
  (`@napi-rs/canvas` has no DOM-style accessor).

### Removed
- `vite-plugin-dts` (`tsc` covers the same job and avoids dual-emission to
  `dist/` and `dist/types/`).
- `vitepress` and `vue` from devDependencies (unused — no docs site is built
  from this repo). Removes 15+ transitive vulnerable packages from the
  install tree.

## 0.3.2 (2026-05-22)

### Changed
- Upgraded **jspdf** 3.0.4 → 4.2.1. No public API changes affecting the lib's
  use of `Context2d`, `addImage`, `addPage` or font registration.

### Fixed
- **PDF size growth on repeated export.** Reusing a `DrawPdf` instance and
  calling `render()` + `save()` multiple times produced increasingly large
  PDFs (1st ~700 KB, 2nd+ ~2 MB when images were present). Root cause: jsPDF's
  `putImage` splices `"FlateEncode"` out of the *live* array returned by
  `getFilters()`, so after the first save with an image the filter array
  becomes `[]` and later saves emit page content uncompressed. Fix: recreate
  the jsPDF instance at the start of every `render()` so each export starts
  from a clean filter state; fonts are cached as base64 and reapplied
  synchronously (no CDN refetch). Constructor now delegates jsPDF init to
  `_resetPdf`.
  - ⚠️ **Breaking for some callers:** `getPdf()` must be called **after**
    `render()`, since the instance reference changes each render.

## 0.3.1 (2026-05-21)

### Fixed
- Build/type errors surfaced by the canvas-editor 0.9.133 sync. Build- and
  types-only, no behavior changes:
  - Replaced the `package.json` import in `DrawPdf` with a `__VERSION__` token
    injected via Vite `define` (the import escaped `tsconfig` `rootDir`).
  - Added `filterEmptyControl` / `filterHideElementRow` to the print-mode
    defaults (`IPrintModeRule` gained them upstream).
  - `Control.ts` now iterates `IEditorData` over `header`/`main`/`footer` only,
    skipping the new `graffiti` key whose value isn't `IElement[]`.
  - Lint cleanup (unused vars in `Badge.ts`, `BlockParticle.ts`).

## 0.3.0 (2026-05-21)

### Added
- **Sync with canvas-editor 0.9.133** (catch-up port from 0.9.94; peer dep
  bumped accordingly). Render-relevant changes only — editor APIs, event
  handlers, search, cursor and other interactive paths are intentionally not
  ported since this lib only produces PDF output. Highlights:
  - New element types: **AREA** (content block with background/border/
    placeholder + hide mode), **Badge** (page-level overlay), **Label**
    (inline label), **Graffiti** (freehand layer), and **image captions**
    (optional caption below images with `{imageNo}` token).
  - Render/layout fixes pulled from upstream: text ascent/descender handling,
    zero-width elements, punctuation/tab widths; list spacing and numbering;
    table colgroup/adaptive height/page-break rendering; surrounding-image
    scaling; area positioning; watermark layering and format tokens; print
    mode options.
  - `IElement` / `IEditorOption` gained the matching upstream fields
    (`hide`, `areaIndex`, `label`, `imgCaption`, `graffiti`, `badge`, …) and
    new enums/constants (Area, Label, Graffiti, FlexDirection, …).
- `AGENTS.md` with architecture and dev-workflow guidance.
- `dev` script for watch-mode library builds (`vite build --mode lib --watch`),
  for testing via `npm link` from a consumer without re-running build manually.

### Changed
- **`DrawPdf` accepts canvas-editor types directly** (constructor + `setValue`),
  removing the need for `JSON.parse(JSON.stringify(...))` at the consumer
  boundary. Options param widened `DeepRequired<IEditorOption>` → `IEditorOption`
  (defaults filled internally by `mergeOption`); data/payload widened to a union
  with canvas-editor's `IEditorData`.
- **`npm run build` now produces the library** (was `npm run lib`). Previously
  `build` produced the demo and could overwrite the library `dist/` by accident.
  The demo entrypoint and its scripts were inherited from upstream, never used,
  and have been removed entirely.
- Expose the types entry in `package.json#exports`.

### Fixed
- Infinite recursion when rendering `float-bottom` images.

## Earlier versions

See the git history for changes prior to 0.3.0.
