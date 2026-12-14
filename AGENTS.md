# AGENTS.md

This file provides guidance to AI coding agents (Claude Code, Cursor, Codex, etc.) working with this repository.

## What this project is

`canvas-editor-pdf` is a PDF exporter for [@hufe921/canvas-editor](https://github.com/Hufe921/canvas-editor). It re-implements the editor's rendering pipeline against [jsPDF](https://github.com/parallax/jsPDF)'s `Context2d` (a canvas-like API that emits PDF instructions) instead of an `HTMLCanvasElement`.

The library is published to npm as `canvas-editor-pdf`. `@hufe921/canvas-editor` is a peer dependency — consumers install both. This is a library-only project; the one exception is the [demo/](demo/) playground (see below), a static page deployed to GitHub Pages — it's a consumer of the library, not part of the published package.

Because it tracks an upstream project, [UPSTREAM.md](UPSTREAM.md) records how far the fork is aligned with canvas-editor, how to port changes, and which upstream features were reviewed and deliberately skipped. Read it before porting anything.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | `vite build --mode lib-browser --watch` → rebuilds the browser bundle in `dist/` on every save. Use this when testing the library via `npm link` from a consumer. |
| `npm run build` | Full build: lint → browser bundle → Node ESM bundle → Node CJS bundle → `tsc` (types in `dist/types/`). |
| `npm run build:browser` | `vite build --mode lib-browser` → `dist/canvas-editor-pdf.{es,umd}.js` |
| `npm run build:node:esm` | `vite build --mode lib-node` → `dist/node/index.es.js` |
| `npm run build:node:cjs` | `vite build --mode lib-node-cjs` → `dist/node/index.cjs.js` |
| `npm run build:types` | `tsc -p tsconfig.json` → `.d.ts` files in `dist/types/` |
| `npm run lint` | ESLint over the repo |
| `npm test` | Vitest suite (`tests/`) — runs against `src/` under Node, no build needed. |
| `npm run test:watch` | Vitest in watch mode. |
| `npm run type:check` | `tsc --noEmit` type check (no output emitted). |
| `npm run demo:dev` | Vite dev server for the [demo/](demo/) playground (imports the lib from `src/`). |
| `npm run demo:build` | Build the playground static site into `demo-dist/` (deployed to Pages). |
| `node scripts/smoke/node/run.mjs` | Manual Node smoke test (renders the shared fixture to `scripts/smoke/out/out-node.pdf`). Requires a prior `npm run build`. |
| `npx serve scripts/smoke/browser` | Serve the browser smoke test page (open in browser, click "Generate PDF"). |

## Testing

Automated tests run under **Vitest** (`npm test`). They hit `src/` directly
under Node — no build required — because [vitest.config.ts](vitest.config.ts)
mirrors the two things the Node lib build does: it aliases `./platform/current`
→ `./platform/node.ts` (so there's no DOM dependency) and defines `__VERSION__`.
Fast iteration lives here; the built bundles are validated separately by the
smoke scripts below.

Cypress was removed — it was inherited from upstream canvas-editor and only
made sense for driving the editor's interactive demo UI, which this library
doesn't have. A PDF exporter is tested by asserting on its output, not by
clicking a browser.

Current suites:

1. **PDF output assertions** → [tests/integration/](tests/integration/). Render
   the shared `sample` fixture and assert with `pdfjs-dist` on extracted text
   per page (deterministic), page count, per-page header/footer, and embedded
   image operators. This is the layer that catches layout/pagination
   regressions (multi-column, per-page header/footer, tables).
2. **Consumer boundary (type-level)** → [tests/types/](tests/types/). Compiles,
   never runs: `npm run type:check` builds
   [consumer-boundary.ts](tests/types/consumer-boundary.ts) against the
   `@hufe921/canvas-editor` in `devDependencies` and fails if the editor's own
   `getValue()` output stops being assignable to `DrawPdf`. That is the alarm
   for the enum copies described under *Types and enums are duplicated from
   canvas-editor* — bump the devDependency when you port, and this check moves
   with it.
3. **Platform shim units** → [tests/platform/](tests/platform/). Exercise the
   Node shim (`@napi-rs/canvas` + `@resvg/resvg-js`): `measureText`, `createCanvas`
   sizing, `getBundledFontPath`, path validation, and `svgToPngDataUrl`. The
   browser shim isn't unit-tested — a fake DOM has no real canvas metrics, so
   the browser path is covered end-to-end by the browser smoke script instead.

The fixture in [scripts/smoke/fixtures/sample.js](scripts/smoke/fixtures/sample.js)
is the single canonical example, shared by the smoke scripts and the Vitest
integration test (and slated to become the default input for the future demo
page). Keep it representative when adding features.

Roadmap (not yet built), cheapest first:

4. **Visual diff with tolerance** (advanced). Rasterize each PDF page to PNG
   (`pdfjs-dist` or `@napi-rs/canvas`) and compare against a baseline with
   `pixelmatch` at a threshold (~5%). Save diffs for human inspection. → `tests/visual/`
5. **Property-based fuzzing** (bonus). `fast-check` to generate random
   `IEditorData` and assert `render()` never throws.

## Reducing published font size

`public/font/` ships full TTFs; `msyh.ttf` / `msyh-bold.ttf` (CJK) alone are
~35 MB of the ~42 MB package. [scripts/subset-fonts.md](scripts/subset-fonts.md)
documents how to subset them with `pyftsubset` before a release. It's optional
and **not** wired into `npm run build`.

## Consumer-facing examples

[examples/](examples/) holds copy-pasteable code snippets for the most common
consumer scenarios (Next.js Pages Router, Next.js App Router, Express,
standalone Node script, browser frontend). When the public API changes —
constructor signature, `fontSource` option, peer deps — update those files so
README links don't drift out of sync.

## Demo playground (GitHub Pages)

[demo/](demo/) is a standalone Vite **app** (not lib mode) that lets a visitor
paste a canvas-editor `options` object and `data` and preview the generated PDF
in the browser. It imports `DrawPdf` straight from `src/`, so the deployed site
always reflects the current repo — no published release needed. Default fonts
load from the CDN (the browser default `fontSource`). It defaults its inputs to
the shared [scripts/smoke/fixtures/sample.js](scripts/smoke/fixtures/sample.js)
fixture (LaTeX element dropped — that needs KaTeX-side SVG pre-conversion,
which is out of scope for this lib).

- `npm run demo:dev` / `npm run demo:build` (→ `demo-dist/`, git-ignored).
- [demo/vite.config.ts](demo/vite.config.ts) is separate from the root config:
  it bundles jspdf + the browser platform shim (the root config externalizes
  them for the library build) and sets `base: './'` so it works under any Pages
  path.
- Deployed by [.github/workflows/deploy-demo.yml](.github/workflows/deploy-demo.yml)
  on push to `main`. One-time repo setup: Settings → Pages → Source = "GitHub
  Actions".

**Always update [CHANGELOG.md](CHANGELOG.md) when you make a consumer-facing
change** (new/changed/removed option, API, render behavior, or bug fix). Add the
entry under a `## Unreleased` heading as you go — don't defer it to release time,
it gets forgotten. At release, rename `Unreleased` to the new version + date. Keep
entries consumer-focused; dev-only changes (tests, tooling) don't need an entry.

Release flow: `scripts/release.js` validates `dist/` exists, strips `dependencies` from `package.json`, runs `npm publish`, then restores `package.json`.

## Big-picture architecture

### Entry point is dual-purpose

[src/index.ts](src/index.ts) is **both** the library entry (`vite.config.ts` mode `lib`) and the demo script (`index.html` references `/src/index.ts`). It exports `DrawPdf` and the `svgString2Image` helper plus a couple of types.

### `DrawPdf` is the whole library

[src/core/draw/DrawPdf.ts](src/core/draw/DrawPdf.ts) is the orchestrator. The consumer flow is:

```js
const instance = new DrawPdf(options, data, { loadDefaultFonts: true })
await instance.setValue(data)   // optional, async because LaTeX SVG→PNG
instance.render()                // builds the jsPDF document in memory
instance.getPdf().save('x.pdf')  // download
```

`DrawPdf` instantiates and wires together:

- **Frames** ([src/core/draw/frame/](src/core/draw/frame/)) — full-page chrome drawn per page: `Background`, `Margin`, `Header`, `Footer`, `PageNumber`, `LineNumber`, `Watermark`, `PageBorder`, `Placeholder`.
- **Particles** ([src/core/draw/particle/](src/core/draw/particle/)) — individual element renderers: `TextParticle`, `ImageParticle`, `Checkbox`, `Radio`, `Hyperlink`, `ListParticle`, `Separator`, `Subscript`, `Superscript`, `LineBreak`, plus subfolders for `block/`, `date/`, `latex/`, `previewer/`, `table/`.
- **Rich text decorators** ([src/core/draw/richtext/](src/core/draw/richtext/)) — `Highlight`, `Underline`, `Strikeout` (extend `AbstractRichText`).
- **Position** ([src/core/position/Position.ts](src/core/position/Position.ts)) — computes element/row coordinates.
- **Render layer** ([src/core/render/](src/core/render/)) — `IRenderContext` / `DisplayList` (copied from upstream) and `PdfBackend` / `PdfRenderer`, which replay each page's display list onto jsPDF.
- **LayoutEngine** ([src/core/layout/LayoutEngine.ts](src/core/layout/LayoutEngine.ts)) — line breaking (`computeRowList`) and page split (`computePageList`), mirroring upstream's `core/layout/`.
- **Bidi** ([src/core/bidi/](src/core/bidi/)) — copied from upstream: `BidiResolver` (levels and visual order), `NativeTextShaper` (directional run measuring), `ArabicJustify`. jsPDF has no `ctx.direction`: `PdfRenderer` tracks the replayed `direction` and passes jsPDF's bidi engine logical input for `fillText` under it, draws rotated images itself (jsPDF's `drawImage` turns them about the wrong corner), and draws Hebrew points / Arabic harakat itself in [CombiningMark.ts](src/core/render/pdf/CombiningMark.ts) (jsPDF has no mark positioning: a port of HarfBuzz's fallback positioning). Text without a direction is replayed as `ltr`, a canvas's default, and right-to-left text is wrapped in an `ActualText` span so copying gives the logical text back. A left-to-right row holding Hebrew or Arabic also takes the bidi path (`LayoutEngine._setRowDirection`), because jsPDF cannot reorder it the way the editor's canvas does; the places where the fork differs from upstream are marked `// canvas-editor-pdf:` (see UPSTREAM.md, "How to port").

### Render pipeline (per page)

`DrawPdf.render()` → computes row/page layout → `_immediateRender()` → loops pages → `_drawPage(pageNo)`:

1. `background.render` — page background color/image
2. `margin.render` — visible margin (skipped in `PRINT` mode)
3. `_drawFloat({ imgDisplays: [FLOAT_BOTTOM] })` — float images behind text
4. `drawRow(...)` — main content (text + inline particles + tables + etc.)
5. Paging mode only: footnotes, header, page number, footer
6. `_drawFloat({ imgDisplays: [FLOAT_TOP, SURROUND] })` — float images in front of text
7. Watermark, placeholder (if empty), line numbers, page border

The order is what guarantees correct layering. **A particle's `render()` should NOT call back into `this.draw.render()`** — that causes infinite recursion (this was bug fixed in 2026-05 for `FLOAT_BOTTOM` images).

Drawing goes through the render layer mirrored from upstream ([src/core/render/](src/core/render/)): `_drawPage` records every page into a `DisplayList` (an `IRenderContext`), then `PdfBackend.renderPage` replays it onto jsPDF's `Context2d`. Particles therefore take `ctx2d: IRenderContext` and **must not call `this.draw.getPdf()` while drawing** — a direct jsPDF call would run before the recorded drawing it belongs to. jsPDF document calls (`setFont`, `setGState`, `setCharSpace`, `addImage`) are recorded operations on `ctx2d`. Layout and measuring code still uses the real `Context2d` (`draw.getCtx2d()`); text is measured by `TextMeasurer` ([src/core/layout/TextMeasurer.ts](src/core/layout/TextMeasurer.ts)) on the platform canvas. Because the measuring canvas and jsPDF do not agree on every width, `TextParticle` fills left-to-right text one element at a time, at the place the layout gave it (upstream fills runs; tried and rejected in December 2026: runs drifted and broke indent, tab and surround tests), and `PdfRenderer` sets the exact font size after every font change (jsPDF's context2d rounds it down to a whole point). Only directional text is filled in runs, since it must be shaped and reordered as a whole.

### Platform shim (browser vs Node)

[src/platform/](src/platform/) abstracts the few environment-specific APIs the renderer needs (DOM canvas for `measureText`, `fetch`/`fs` for fonts, `Image`/`@resvg/resvg-js` for SVG→PNG):

- [types.ts](src/platform/types.ts) — the `IPlatform` interface.
- [browser.ts](src/platform/browser.ts) — DOM canvas + `fetch` + `Image`.
- [node.ts](src/platform/node.ts) — `@napi-rs/canvas` + `node:fs/promises` + `@resvg/resvg-js`.
- [current.ts](src/platform/current.ts) — defaults to re-exporting `browser`. The Node build (`vite --mode lib-node`/`lib-node-cjs`) swaps it for `node` via a regex `resolve.alias` (`^.+/platform/current(\.ts)?$` → `src/platform/node.ts`).

`DrawPdf`, `Watermark`, and `ImageParticle` import only from `./platform/current`. Don't import `./platform/browser` or `./platform/node` directly — that would lock the call site to one runtime.

[src/node.ts](src/node.ts) is a second entry point used only by the Node build (`canvas-editor-pdf/node`). It re-exports the same symbols as `src/index.ts`.

`src/platform/node.ts#getBundledFontPath` resolves `dist/font/<file>` via `new URL('../font/' + fileName, import.meta.url)` + `fileURLToPath()`. Vite 5+ preserves `import.meta.url` in lib mode for ESM and emits a runtime polyfill for CJS, so the same source line works in both bundles.

> Historical note: pre-v0.4.0 (when this repo was still on Vite 2), `import.meta` was statically stubbed away in lib mode. The original workaround used a `generateBundle` hook to re-inject a `__moduleUrl__` constant after Vite's rewrite. The Vite 5 upgrade removed the need for that plugin — see git history if you're chasing a regression.

### What is left of the editor's `src/core/`

The editor-only folders of canvas-editor's `src/editor/core/` (`actuator/`, `cursor/`, `event/`, `history/`, `listener/`, `override/`, `plugin/`, `range/`, `shortcut/`, `worker/`, `zone/`, and the old `src/editor/` copy) are gone. Besides `draw/`, `layout/`, `position/`, `render/` and `bidi/`, three small ones remain, at upstream's paths so ports still diff cleanly:

- [i18n/](src/core/i18n/) — instantiated by `DrawPdf`.
- [observer/](src/core/observer/) — `ImageObserver`.
- [register/](src/core/register/) — upstream's `Register` with **`shapeList` only**, exposed as `DrawPdf.register` like upstream's `editor.register`. A custom shape's outline is a function the app registers at runtime, never part of the document, so the consumer must register the same definitions here before `render()`; a shape type that is neither built in nor registered is drawn as a rectangle and `render()` warns once per type (`_warnUnregisteredShapeTypes`). The other members (`contextMenuList`, `shortcutList`, `langMap`) plug into editor UI and were not copied.

Wire-up lives in the `DrawPdf` constructor.

### Types and enums are duplicated from canvas-editor

[src/interface/](src/interface/) and [src/dataset/enum/](src/dataset/enum/) are **copies** of canvas-editor's types/enums, not re-exports. Nothing in `src/` imports `@hufe921/canvas-editor` — keep it that way: the empty import graph is what lets `peerDependencies` advertise the wide `>=0.9.133 <2.0.0` range. This is intentional — it lets the library evolve independently.

It does **not** cost consumers a conversion, which an earlier version of this note claimed. Two string enums are mutually assignable in TypeScript when their members match exactly in name and value, so as long as the copies stay in step with upstream, `editor.command.getValue()` flows straight into `new DrawPdf(options, data)` with no cast, no `JSON.parse(JSON.stringify(…))` and no clone (`DrawPdf` and `setValue` `deepClone` the input themselves). Verified against canvas-editor 1.0.3.

That exact-match rule is also the tripwire: the moment upstream adds a member to an enum this fork copies, the editor's enum stops being assignable to the local one and every consumer sees a compile error at the call site. Keeping the copies in sync is therefore part of porting, not an optional tidy-up.

Pre-0.4.0, three enum files ([Common.ts](src/dataset/enum/Common.ts), [Editor.ts](src/dataset/enum/Editor.ts), [Element.ts](src/dataset/enum/Element.ts)) were **re-exports** rather than copies. That broke the Node ESM build because canvas-editor publishes as CJS and Node's ESM-CJS interop can't analyze named exports. As of 0.4.0 those files are local copies too — keep them in sync with upstream enum values if you ever pull updates.

## Gotchas for editing

- **jsPDF loads fonts synchronously** — instantiating with many fonts can freeze the UI. As of v0.2.12, default fonts are **opt-in** via `{ loadDefaultFonts: true }` in the constructor (or `instance.loadDefaultFonts()` later). Don't add font loading to the constructor's hot path.
- **jsPDF doesn't support SVG** — LaTeX elements (`element.laTexSVG`) must be pre-converted to PNG via the exported `svgString2Image(svgString, w, h, 'png', cb)` helper before `render()`. See README for the consumer-side pattern.
- **Build externals** — `vite.config.ts` externalizes `@hufe921/canvas-editor` and `jspdf` in `lib` mode. Don't import from those expecting them to be bundled.
- **Lint policy is copied from upstream, like the source is.** [eslint.config.js](eslint.config.js) mirrors canvas-editor's own — same presets (`js.configs.recommended` + `tseslint.configs.recommended`), same rule exemptions — so it stays diffable against theirs. Two local additions are marked in the file: this repo's extra `ignores`, and `no-unused-vars` with `argsIgnorePattern: '^_'`, which covers parameters kept for signature parity with upstream but unused here. Resist reaching for `tseslint.configs.recommendedTypeChecked`: it lights up ~190 findings, almost all of them in verbatim copies of upstream code, and "fixing" those is what makes the next port stop applying cleanly.
- **Code style** — ESLint enforces `semi: never` (no trailing semicolons) and single quotes. Prettier: 80 col, no trailing comma, `arrowParens: 'avoid'`, LF line endings.
- **TS** — `strict: true`, `noUnusedLocals`, `noUnusedParameters`, `emitDeclarationOnly: true` (vite handles the JS output, tsc only emits `.d.ts`).

## Where to start when…

- **Bug in PDF output for a specific element type** → find the matching `*Particle.ts` under [src/core/draw/particle/](src/core/draw/particle/) and check its `render()`.
- **Page chrome bug (header/footer/margin/etc.)** → [src/core/draw/frame/](src/core/draw/frame/).
- **Wrong layout / element positioning** → [src/core/position/Position.ts](src/core/position/Position.ts) + `computeRowList` / `computePageList` in [src/core/layout/LayoutEngine.ts](src/core/layout/LayoutEngine.ts) (`DrawPdf` only wraps them, as upstream's `Draw` does).
- **Adding a feature that upstream canvas-editor already has** → read [UPSTREAM.md](UPSTREAM.md) first. It records how far the fork is aligned, how to list what's new, the rule for deciding whether a commit affects the PDF at all, and which upstream features were already reviewed and deliberately skipped. Then diff against the upstream file (paths mirror exactly) and port the changes **verbatim**; the `// 中文` comments are a hint that the line came from upstream.
