# CLAUDE.md

Guidance for Claude Code (claude.ai/code) working in this repository.

## What this is

Guitar Tab Builder — a client-side React + Vite web app for importing, editing,
standardising, and exporting guitar tabs. No backend; everything runs in the
browser. Built to be hosted as a static site on GitHub Pages.

## Commands

The [`just`](https://github.com/casey/just) task runner wraps the npm scripts
(`justfile` uses PowerShell as its shell — Windows host).

```sh
just install   # npm install
just dev       # vite dev server (local, no Docker)
just test      # node test/roundtrip.mjs  — parse/render round-trip
just build     # vite build -> ./dist
just preview   # preview the production build
just up        # build + run via Docker Compose (http://localhost:5173)
just deploy    # build, then publish ./dist to GitHub Pages
just clean     # remove dist + node_modules
```

Direct equivalents: `npm install`, `npm run dev`, `npm test`, `npm run build`.
There is no lint or typecheck step — the code is plain JS (no TypeScript).

Always run `just test` after touching `src/tab.js`; the round-trip test is the
safety net for the parser/renderer.

## Architecture

The whole app is three source files plus styles:

- **`src/tab.js`** — the core. Pure functions, no React. Owns the data model and
  all (de)serialisation:
  - `defaultProject()` — empty project skeleton.
  - `renderProject(project)` → text. The canonical text layout.
  - `parseTab(text, { thirtySeconds })` → project. Inverse of render.
  - `validateTab(text)` → `[{ line, message }]`. Empty = valid.
  - `toExportText(text)` — swaps the display dash `─` (U+2500) back to `-` for
    `.txt` export.
- **`src/App.jsx`** — the single React component. The `project` object is the
  source of truth; `text` is the editable view. Toolbar actions parse the text
  back into the project (`capture()`) and re-render (`paint()`).
- **`src/main.jsx`** — React entry point.

### Data model (read the header comment in `src/tab.js` first)

A project is a **flat list of beats** — the atomic unit. Bars and line wrapping
are render-time only:

- `meta.beatsPerMeasure` — where bar separators `|` go.
- `render.beatsPerLine` — how many beats print per line.

Within a beat, events sit on slots `0..subdivisions-1` (default 8 = a 32nd-note
grid in 4/4). A 16th position `k` is slot `2k`.

- A **note** slot value is a fret `number`, `"~"` (sustain prior fret), `"x"`
  (muted), or absent (silent → renders `-`).
- **strums** map slot → `D` / `U` / `X` / `P`.
- **chords** and **lyrics** are positioned text (`slot`, optional `sub` 0–3 for
  fine placement); a lyric may be `{ pickup: true }`.

`render.thirtySeconds === false` collapses to the 16th grid (every other slot) —
only safe when no events land on odd slots, else they are dropped.

### Invariants the parser/renderer depend on

- `SLOT_CHARS = 4` — every slot is 4 chars wide in the canonical text.
- Note rows look like `e|--3---...|`: 1-char string label, `|`, body, trailing `|`.
- Display fill uses `─` (U+2500), not `-`; only `.txt` export converts it back.
- Render → parse → render must be a fixed point. `test/roundtrip.mjs` enforces it.
- `examples/savior.json` is the round-trip fixture. `scripts/build-song.mjs`
  regenerates it from raw tab text (rhythm in that script is approximate — it is
  a generator, not the source of truth).

## Conventions

- Plain JavaScript, ES modules, 2-space indent, no semicolons (match existing
  style in `src/`).
- Keep `src/tab.js` free of React/DOM — it must stay runnable under plain Node
  (the test imports it directly).
- British spelling appears in identifiers (`standardise`, `normalise`) — keep it
  consistent with the surrounding code.

## Deploy

Static site. Vite `base` is `./` so assets resolve under a GitHub Pages project
subpath. `just deploy` publishes `./dist` to the `gh-pages` branch.
