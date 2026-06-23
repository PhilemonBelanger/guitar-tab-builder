# Guitar Tab Builder

A React web app for building standardised guitar tabs. Import a `.txt` tab,
edit it in the browser, and export it back out — every tab follows the same
shape. Designed to be hosted on GitHub Pages.

## Features

- **Import** a `.json` project into the editor. (`.txt` import comes later.)
- **Edit** in a monospace text editor.
- **Export** to `.txt` (standardised text) or `.json` (structured project).
- **Reflow** — change beats-per-line and the tab re-wraps automatically.

Display fill uses the box-drawing dash `─` for seamless lines; `.txt` export
converts it back to plain `-`.

## Project model

A project is a flat list of **beats** (the atomic unit). Bars and line-wrapping
are render-time only:

- `meta.beatsPerMeasure` — where bar separators (`|`) go.
- `render.beatsPerLine` — how many beats print per line.

Within a beat, events sit on slots `0..subdivisions-1` (default 8 = 32nd-note
grid; a 16th-note position `k` is slot `2k`):

- a **note** slot value is a fret `number`, `"~"` (sustain the prior fret), or
  absent (silent → renders `-`).
- **strums** map slot → `"D"`/`"U"`.
- **chords** and **lyrics** are positioned text (`slot`, optional `sub` 0–3 for
  fine placement); a lyric may be `{ "pickup": true }`.

See [examples/savior.json](examples/savior.json) for a full song. The parser
([src/tab.js](src/tab.js)) round-trips text ↔ beats; run `just test` to verify.

## Tech stack

- React 18 + Vite
- Docker / Docker Compose
- [`just`](https://github.com/casey/just) task runner

## Quick start (Docker)

```sh
docker compose up --build
```

Then open <http://localhost:5173>. Source is volume-mounted, so edits hot-reload.

## Quick start (with `just`)

```sh
just install   # install dependencies
just dev       # run dev server locally (no Docker)
just up        # build + run via Docker Compose
just build     # production build into ./dist
just preview   # preview the production build
just deploy    # publish ./dist to GitHub Pages
just clean      # remove dist + node_modules
```

Run `just` alone to list all recipes.

## Local dev (no Docker)

```sh
npm install
npm run dev
```

## Deploying to GitHub Pages

1. Push this repo to GitHub.
2. Run `just deploy` (uses the `gh-pages` package to publish `./dist`).
3. In the repo settings, set Pages to serve from the `gh-pages` branch.

The Vite `base` is set to `./` so assets resolve under a project subpath.

## Project layout

```
src/
  main.jsx     # React entry point
  App.jsx      # toolbar + editor UI
  tab.js       # tab model + parse/render/validate
  index.css    # styles
examples/
  savior.json  # sample project used by the round-trip test
scripts/
  build-song.mjs   # generates examples/savior.json from raw tab text
test/
  roundtrip.mjs    # text <-> beats round-trip test (`just test`)
Dockerfile        # multi-stage: dev / build / prod (nginx)
docker-compose.yml
justfile
vite.config.js
```

## Roadmap

- Richer standardisation: bar alignment, 6-string layout validation, fret spacing.
- Structured editing tools beyond raw text.
