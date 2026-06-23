// Tab model + (de)serialisation.
//
// Storage unit = BEAT (most atomic). A project is a flat list of beats.
// Bars and line-wrapping are render-time concerns:
//   meta.beatsPerMeasure -> where bar separators "|" go
//   render.beatsPerLine  -> how many beats per printed line
//
// Within a beat, events sit on slots 0..subdivisions-1 (default 4 = "downbeat e & a").
// A note slot value is:
//   number  -> fret, a fresh pluck
//   "~"     -> sustain the previous fret on that string
//   absent  -> silent (renders "-")
//
// Canonical text layout (what the renderer emits and the parser expects):
//   - each slot is SLOT_CHARS wide
//   - note lines:  `e|--3---...|`  (1-char string label + "|", body, trailing "|")
//   - chord/strum/lyric lines align to the same columns (2-char prefix of spaces)
//   - sustain fills its slot with "~", silence/spacing fills with "-", strums fill with "_"

const SLOT_CHARS = 4
const DEFAULT_SUBDIV = 8 // 32nd-note grid (8 per beat in 4/4) -> wider beats, room for lyrics
const LABEL = 2 // "e|" note-line label width
const LEAD = 2 // lead-in dashes after the label, before the first slot
const SLOT0 = LABEL + LEAD // absolute column where slot 0 begins (= 4)

// Display uses the box-drawing dash (U+2500) so fill lines tile seamlessly
// (no subpixel gaps). Plain "-" is restored only on .txt export.
const DASH = '─'
const FILL_FRET = DASH
const FILL_SUSTAIN = '~'
const FILL_STRUM = '_'

// ---------------------------------------------------------------------------
// Defaults / accessors
// ---------------------------------------------------------------------------

export function defaultProject() {
  return {
    format: 'guitar-tab-project',
    version: 1,
    meta: {
      title: 'Untitled',
      artist: '',
      tuning: ['e', 'B', 'G', 'D', 'A', 'E'],
      timeSignature: '4/4',
      beatsPerMeasure: 4,
    },
    render: { beatsPerLine: 4 },
    beats: [],
  }
}

function subdivOf(beat) {
  return beat?.subdivisions || DEFAULT_SUBDIV
}

// ---------------------------------------------------------------------------
// Render: project -> text
// ---------------------------------------------------------------------------

export function renderProject(project) {
  const meta = { ...defaultProject().meta, ...(project.meta || {}) }
  const strings = meta.tuning // top -> bottom
  const beatsPerMeasure = meta.beatsPerMeasure || 4
  const beatsPerLine = project.render?.beatsPerLine || beatsPerMeasure
  const beats = project.beats || []
  // thirtySeconds (default true): show all 32nd slots. false: collapse to the
  // 16th grid (every other slot) -> half the width. Use only when the song has
  // no events on odd (32nd) slots, else those events are dropped.
  const stride = project.render?.thirtySeconds === false ? 2 : 1

  // Per-row-type visibility (default true). When on, the row is always shown,
  // even if empty (chord/lyric = whitespace line, strum = "-___" placeholder).
  const r = project.render?.rows || {}
  const show = {
    chords: r.chords !== false,
    strums: r.strums !== false,
    notes: r.notes !== false,
    lyrics: r.lyrics !== false,
  }

  // Chord-chart mode: only chords + lyrics -> collapse to natural single-spaced
  // lyrics with chord names aligned over the word they sit on.
  const chartMode = show.chords && show.lyrics && !show.notes && !show.strums

  const blocks = []
  for (let start = 0; start < beats.length; start += beatsPerLine) {
    const slice = beats.slice(start, start + beatsPerLine)
    blocks.push(chartMode ? renderChartLine(slice) : renderLine(slice, start, strings, beatsPerMeasure, stride, show))
  }
  return blocks.join('\n\n') + (blocks.length ? '\n' : '')
}

// Data slots that are actually printed at the given stride.
function visibleSlots(beat, stride) {
  const sd = subdivOf(beat)
  const out = []
  for (let s = 0; s < sd; s += stride) out.push(s)
  return out
}

// Compute, for one printed line, the absolute starting column of every beat
// and the columns that hold bar separators.
function layout(slice, startGlobal, beatsPerMeasure, stride) {
  const beatStart = []
  const sepCols = []
  let c = SLOT0
  slice.forEach((beat, i) => {
    beatStart.push(c)
    c += visibleSlots(beat, stride).length * SLOT_CHARS
    const globalIdx = startGlobal + i
    const endsMeasure = globalIdx % beatsPerMeasure === beatsPerMeasure - 1
    const isLast = i === slice.length - 1
    if (endsMeasure || isLast) {
      sepCols.push(c)
      c += 1
    }
  })
  return { beatStart, sepCols, width: c }
}

function renderLine(slice, startGlobal, strings, beatsPerMeasure, stride, show) {
  const { beatStart, sepCols, width } = layout(slice, startGlobal, beatsPerMeasure, stride)

  const rows = []
  if (show.chords) rows.push(renderTextRow(slice, beatStart, width, 'chords', stride))
  if (show.strums) rows.push(renderStrumRow(slice, beatStart, width, stride))
  if (show.notes) for (const s of strings) rows.push(renderNoteRow(slice, beatStart, sepCols, width, s, stride))
  if (show.lyrics) rows.push(renderTextRow(slice, beatStart, width, 'lyrics', stride))
  return rows.join('\n')
}

// Chord-chart rendering: words joined by single spaces, chords above the word
// nearest their position.
function renderChartLine(slice) {
  const words = []
  const chords = []
  slice.forEach((beat, bi) => {
    for (const l of beat.lyrics || []) {
      const pos = l.pickup ? bi * 1000 - 1 : bi * 1000 + (l.slot || 0) * 10 + (l.sub || 0)
      words.push({ text: String(l.text ?? ''), pos })
    }
    for (const c of beat.chords || []) {
      chords.push({ name: String(c.name ?? ''), pos: bi * 1000 + (c.slot || 0) * 10 })
    }
  })
  words.sort((a, b) => a.pos - b.pos)
  chords.sort((a, b) => a.pos - b.pos)

  let lyric = ''
  const wordCol = []
  words.forEach((w, i) => {
    if (i > 0) lyric += ' '
    wordCol[i] = lyric.length
    lyric += w.text
  })

  const arr = []
  const put = (col, text) => {
    while (arr.length < col) arr.push(' ')
    for (let i = 0; i < text.length; i++) arr[col + i] = text[i]
  }
  let lastEnd = -1
  for (const c of chords) {
    const wi = words.findIndex((w) => w.pos >= c.pos)
    let col = wi === -1 ? lyric.length + 1 : wordCol[wi]
    if (col <= lastEnd) col = lastEnd + 1 // keep a gap between chords
    put(col, c.name)
    lastEnd = col + c.name.length
  }
  const chordStr = arr.join('').replace(/\s+$/g, '')

  const out = []
  if (chordStr) out.push(chordStr)
  if (lyric) out.push(lyric)
  return out.join('\n') || ' '
}

function blankRow(width) {
  return new Array(width).fill(' ')
}

function writeAt(arr, col, text) {
  for (let i = 0; i < text.length && col + i < arr.length; i++) {
    arr[col + i] = text[i]
  }
}

function renderNoteRow(slice, beatStart, sepCols, width, string, stride) {
  const arr = blankRow(width)
  arr[0] = string
  arr[1] = '|'
  for (let k = LABEL; k < SLOT0; k++) arr[k] = FILL_FRET // lead-in dashes
  slice.forEach((beat, i) => {
    const map = beat.notes?.[string] || {}
    visibleSlots(beat, stride).forEach((slot, vi) => {
      const base = beatStart[i] + vi * SLOT_CHARS
      const val = map[slot]
      const fill = val === '~' ? FILL_SUSTAIN : FILL_FRET
      for (let k = 0; k < SLOT_CHARS; k++) arr[base + k] = fill
      if (val !== undefined && val !== null) {
        writeAt(arr, base, val === '~' ? '~' : String(val))
      }
    })
  })
  for (const col of sepCols) arr[col] = '|'
  return arr.join('')
}

function renderStrumRow(slice, beatStart, width, stride) {
  const arr = blankRow(width)
  slice.forEach((beat, i) => {
    const sd = subdivOf(beat)
    const map = beat.strums || {}
    const visCount = visibleSlots(beat, stride).length
    // underscore fill across the whole beat
    for (let v = 0; v < visCount; v++) {
      const base = beatStart[i] + v * SLOT_CHARS
      for (let k = 0; k < SLOT_CHARS; k++) arr[base + k] = FILL_STRUM
    }
    // 4 markers per beat (16th positions): "-" placeholder
    const sixteenth = Math.max(1, Math.floor(sd / 4))
    for (let j = 0; j < 4; j++) {
      const vi = Math.round((j * sixteenth) / stride)
      arr[beatStart[i] + vi * SLOT_CHARS] = '-'
    }
    // overlay real strums (collapsed to the visible grid)
    for (const slot of Object.keys(map)) {
      const vi = Math.round(Number(slot) / stride)
      arr[beatStart[i] + vi * SLOT_CHARS] = map[slot]
    }
  })
  return rstrip(arr)
}

// Chords and lyrics are free text placed at slot (and sub) columns.
function renderTextRow(slice, beatStart, width, kind, stride) {
  const arr = blankRow(width)
  slice.forEach((beat, i) => {
    const items = beat[kind] || []
    for (const item of items) {
      let col
      if (item.pickup) {
        // right-align within the lead-in so a space remains before slot 0
        col = Math.max(0, SLOT0 - 1 - String(item.text ?? '').length)
      } else {
        const slot = item.slot || 0
        const sub = item.sub || 0
        col = beatStart[i] + Math.round(slot / stride) * SLOT_CHARS + sub
      }
      const text = kind === 'chords' ? item.name : item.text
      writeAt(arr, col, String(text ?? ''))
    }
  })
  const s = rstrip(arr)
  // An empty chord/lyric row would be a blank line and split the block — keep
  // it as a full-width (whitespace) line instead so the row stays present.
  return s === '' ? arr.join('') : s
}

function rstrip(arr) {
  return arr.join('').replace(/\s+$/g, '')
}

// ---------------------------------------------------------------------------
// Parse: text -> project
// ---------------------------------------------------------------------------
//
// Inverts the canonical layout. Assumes SLOT_CHARS-wide slots and
// DEFAULT_SUBDIV subdivisions per beat. Bar separators ("|") in note rows
// define measure boundaries and the slot column grid.

export function parseTab(text, { thirtySeconds = true } = {}) {
  // stride: how many canonical 32nd slots each printed cell represents.
  const stride = thirtySeconds ? 1 : 2
  const slotsPerBeat = DEFAULT_SUBDIV / stride // visible slots per beat (8 or 4)

  const project = defaultProject()
  project.render = { beatsPerLine: project.render.beatsPerLine, thirtySeconds }
  // Blocks separated by a truly empty line (a whitespace-only line can be an
  // empty chord/lyric row that belongs to a block).
  const blocks = text.replace(/\r\n?/g, '\n').split(/\n\n+/)
  const tuning = new Set()

  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.length)
    if (!lines.length) continue
    const beats = parseBlock(lines, tuning, slotsPerBeat, stride)
    project.beats.push(...beats)
  }

  if (tuning.size) project.meta.tuning = orderTuning([...tuning])
  return project
}

const NOTE_ROW = /^.\|/

function classify(lines) {
  const noteIdx = []
  lines.forEach((l, i) => {
    if (NOTE_ROW.test(l)) noteIdx.push(i)
  })
  const out = { notes: noteIdx, chord: -1, strum: -1, lyric: -1 }
  if (!noteIdx.length) return out
  const last = noteIdx[noteIdx.length - 1]
  lines.forEach((l, i) => {
    if (noteIdx.includes(i)) return
    if (i > last) {
      // after the staff -> lyrics
      if (out.lyric === -1) out.lyric = i
    } else if (l.includes('_')) {
      // "_" only ever appears in strum fill -> strum row (even with a typo)
      out.strum = i
    } else {
      out.chord = i
    }
  })
  return out
}

function parseBlock(lines, tuning, slotsPerBeat, stride) {
  const cls = classify(lines)
  if (!cls.notes.length) return []

  // Build the slot column grid from the first note row.
  const ref = lines[cls.notes[0]]
  const slotCols = slotColumns(ref)
  const beatCount = Math.ceil(slotCols.length / slotsPerBeat)

  const beats = []
  for (let b = 0; b < beatCount; b++) beats.push({ notes: {} })

  // Notes
  for (const idx of cls.notes) {
    const row = lines[idx]
    const label = row[0]
    tuning.add(label)
    slotCols.forEach((col, s) => {
      const beat = beats[Math.floor(s / slotsPerBeat)]
      const slot = (s % slotsPerBeat) * stride
      const cell = row.slice(col, col + SLOT_CHARS)
      const val = parseNoteCell(cell)
      if (val !== null) {
        if (!beat.notes[label]) beat.notes[label] = {}
        beat.notes[label][slot] = val
      }
    })
  }

  // Strums
  if (cls.strum !== -1) {
    const row = lines[cls.strum]
    slotCols.forEach((col, s) => {
      const beat = beats[Math.floor(s / slotsPerBeat)]
      const slot = (s % slotsPerBeat) * stride
      const ch = row[col]
      if (ch === 'D' || ch === 'U' || ch === 'X' || ch === 'P') {
        if (!beat.strums) beat.strums = {}
        beat.strums[slot] = ch
      }
    })
  }

  // Seed the keys when a row exists so an empty chord/strum/lyric row persists
  // through a re-render (the row renders when any beat has the key).
  if (cls.strum !== -1 && !beats.some((b) => b.strums)) beats[0].strums = {}
  if (cls.chord !== -1) beats[0].chords = beats[0].chords || []
  if (cls.lyric !== -1) beats[0].lyrics = beats[0].lyrics || []

  // Chords / lyrics: place each token at the slot/sub its column falls in.
  if (cls.chord !== -1) placeTokens(lines[cls.chord], slotCols, slotsPerBeat, stride, beats, 'chords')
  if (cls.lyric !== -1) placeTokens(lines[cls.lyric], slotCols, slotsPerBeat, stride, beats, 'lyrics')

  return beats
}

// Columns where each slot begins, derived from a note row: walk the body after
// the "X|" prefix, skip "|" separators, group remaining columns by SLOT_CHARS.
function slotColumns(noteRow) {
  const cols = []
  let run = []
  for (let c = SLOT0; c < noteRow.length; c++) {
    if (noteRow[c] === '|') {
      run = []
      continue
    }
    run.push(c)
    if (run.length === SLOT_CHARS) {
      cols.push(run[0])
      run = []
    }
  }
  return cols
}

function parseNoteCell(cell) {
  const m = cell.match(/^(\d+)/)
  if (m) return Number(m[1])
  if (cell[0] === '~') return '~'
  if (cell[0] === 'x' || cell[0] === 'X') return 'x' // muted / dead note
  return null
}

function placeTokens(row, slotCols, slotsPerBeat, stride, beats, kind) {
  const re = /\S+/g
  let m
  while ((m = re.exec(row))) {
    const col = m.index
    const text = m[0]
    const loc = locate(col, slotCols, slotsPerBeat, stride)
    const beat = beats[loc.beat]
    if (!beat) continue
    if (!beat[kind]) beat[kind] = []
    if (kind === 'chords') {
      beat.chords.push({ slot: loc.slot, name: text })
    } else if (loc.pickup) {
      beat.lyrics.push({ text, pickup: true })
    } else {
      const item = { text, slot: loc.slot }
      if (loc.sub) item.sub = loc.sub
      beat.lyrics.push(item)
    }
  }
}

// Map an absolute column to its beat/slot/sub. Columns before the first slot
// are treated as a pickup into beat 0.
function locate(col, slotCols, slotsPerBeat, stride) {
  if (col < slotCols[0]) return { beat: 0, slot: 0, sub: 0, pickup: true }
  // find the last slot whose start is <= col
  let s = 0
  for (let i = 0; i < slotCols.length; i++) {
    if (slotCols[i] <= col) s = i
    else break
  }
  return {
    beat: Math.floor(s / slotsPerBeat),
    slot: (s % slotsPerBeat) * stride,
    sub: col - slotCols[s],
    pickup: false,
  }
}

function orderTuning(labels) {
  const order = ['e', 'B', 'G', 'D', 'A', 'E']
  const known = order.filter((s) => labels.includes(s))
  const extra = labels.filter((s) => !order.includes(s))
  return [...known, ...extra]
}

// ---------------------------------------------------------------------------
// Validation: does the text parse cleanly as a canonical tab?
// ---------------------------------------------------------------------------
//
// Returns a list of { line, message } issues (line is 1-based). Empty = valid.
// Checks note rows: equal length (alignment), a slot grid that divides evenly,
// and only valid cell tokens (digit / ~ / x / fill).

export function validateTab(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const issues = []

  let block = []
  let blockStart = 0
  const flush = () => {
    if (block.length) validateBlock(block, blockStart, issues)
    block = []
  }
  lines.forEach((ln, i) => {
    if (ln === '') {
      // truly empty line separates blocks; a whitespace-only line is an empty
      // chord/lyric row and stays part of the block
      flush()
    } else {
      if (!block.length) blockStart = i
      block.push(ln)
    }
  })
  flush()
  return issues
}

// A valid note cell: optional value (frets / ~ / x) then fill (─ - ~).
const NOTE_CELL = /^(\d+|[~xX])?[─\-~]*$/
const EXPECTED_STRINGS = 6 // one row per string

function validateBlock(block, start, issues) {
  const cls = classify(block)
  const noteIdxs = cls.notes
  if (!noteIdxs.length) return // chord/lyric/header-only block: nothing to parse

  // Note rows must form a single contiguous run. Multiple runs => two tab
  // lines got merged because the blank row between them is missing.
  const runs = []
  let noteRun = [noteIdxs[0]]
  for (let k = 1; k < noteIdxs.length; k++) {
    if (noteIdxs[k] === noteIdxs[k - 1] + 1) noteRun.push(noteIdxs[k])
    else {
      runs.push(noteRun)
      noteRun = [noteIdxs[k]]
    }
  }
  runs.push(noteRun)
  if (runs.length > 1) {
    const boundary = start + runs[0][runs[0].length - 1] + 2
    issues.push({ line: boundary, message: 'missing empty row between tab lines' })
    return
  }

  const rows = noteIdxs.map((bi) => block[bi])
  const ref = rows[0]
  const refLine = start + noteIdxs[0] + 1
  const slotCols = slotColumns(ref)

  // 0. row structure: 6 contiguous string rows, plus at most one each of
  // chord (above), strum (above, has "_"), lyric (below).
  const firstNote = noteIdxs[0]
  const lastNote = noteIdxs[noteIdxs.length - 1]
  const nonNote = block.map((_, i) => i).filter((i) => !noteIdxs.includes(i))

  if (noteIdxs.length !== EXPECTED_STRINGS) {
    issues.push({ line: refLine, message: `expected ${EXPECTED_STRINGS} string rows, found ${noteIdxs.length}` })
  }
  const between = nonNote.filter((i) => i > firstNote && i < lastNote)
  if (between.length) {
    issues.push({ line: start + between[0] + 1, message: 'non-string row between the string rows' })
  }
  const before = nonNote.filter((i) => i < firstNote)
  const after = nonNote.filter((i) => i > lastNote)
  const strumRows = before.filter((i) => block[i].includes('_'))
  const chordRows = before.filter((i) => !block[i].includes('_'))
  if (chordRows.length > 1) {
    issues.push({ line: start + chordRows[1] + 1, message: `expected at most one chord row, found ${chordRows.length}` })
  }
  if (strumRows.length > 1) {
    issues.push({ line: start + strumRows[1] + 1, message: `expected at most one strum row, found ${strumRows.length}` })
  }
  if (after.length > 1) {
    issues.push({ line: start + after[1] + 1, message: `expected at most one lyric row, found ${after.length}` })
  }

  // 1. all note rows in a block must be the same width
  rows.forEach((r, k) => {
    if (r.length !== ref.length) {
      issues.push({
        line: start + noteIdxs[k] + 1,
        message: `string "${r[0]}" row is ${r.length} chars, expected ${ref.length} (rows misaligned)`,
      })
    }
  })

  // 2. note rows should close with a bar separator
  if (!ref.endsWith('|')) {
    issues.push({ line: refLine, message: 'note row does not end with a bar "|"' })
  }

  // 3. slot grid: each segment between "|" separators must divide by SLOT_CHARS
  let run = 0
  for (let c = SLOT0; c < ref.length; c++) {
    if (ref[c] === '|') {
      if (run % SLOT_CHARS !== 0) {
        issues.push({
          line: refLine,
          message: `slot grid misaligned before column ${c + 1} (${run} chars not a multiple of ${SLOT_CHARS})`,
        })
      }
      run = 0
    } else {
      run++
    }
  }

  // 4. invalid cell tokens in any note row
  rows.forEach((r, k) => {
    for (const col of slotColumns(r)) {
      const cell = r.slice(col, col + SLOT_CHARS)
      if (!NOTE_CELL.test(cell)) {
        const bad = cell.replace(/[─\s]+$/g, '') || cell[0] || '?'
        issues.push({
          line: start + noteIdxs[k] + 1,
          message: `unexpected "${bad}" at column ${col + 1} on string "${r[0]}"`,
        })
      }
    }
  })

  // 5. strum row: only X D U - markers (aligned to slots) + "_" fill, in-grid
  if (cls.strum !== -1) {
    validateStrum(block[cls.strum], start + cls.strum + 1, slotCols, issues)
  }

  // 6. chord / lyric rows must not run past the closing bar
  const limit = ref.length // note rows end with the closing "|"
  if (cls.chord !== -1) checkOverflow(block[cls.chord], start + cls.chord + 1, limit, 'chords', issues)
  if (cls.lyric !== -1) checkOverflow(block[cls.lyric], start + cls.lyric + 1, limit, 'lyrics', issues)
}

function checkOverflow(row, line, limit, kind, issues) {
  const trimmed = row.replace(/\s+$/g, '')
  if (trimmed.length > limit) {
    issues.push({ line, message: `${kind} extend past the end of the line (column ${limit + 1})` })
  }
}

function validateStrum(row, line, slotCols, issues) {
  // Valid marker columns = the note-row slot starts (shift with bar separators).
  const slotSet = new Set(slotCols)
  const lastEnd = slotCols.length ? slotCols[slotCols.length - 1] + SLOT_CHARS : SLOT0
  const misaligned = [] // columns (1-based)
  const invalid = [] // {ch, col}
  const beforeFirst = [] // columns
  let overEnd = -1 // first offending column, or -1

  for (let c = 0; c < row.length; c++) {
    const ch = row[c]
    if (ch === ' ') continue
    if (c < SLOT0) {
      beforeFirst.push(c + 1)
    } else if (c >= lastEnd) {
      if (overEnd === -1) overEnd = c + 1
    } else if (ch === '_') {
      // fill, ok
    } else if ('DUXP-'.includes(ch)) {
      if (!slotSet.has(c)) misaligned.push(c + 1)
    } else {
      invalid.push({ ch, col: c + 1 })
    }
  }

  const cols = (list) => list.slice(0, 6).join(', ') + (list.length > 6 ? '…' : '')

  if (invalid.length === 1) {
    issues.push({ line, message: `invalid strum character "${invalid[0].ch}" at column ${invalid[0].col} (only D U X P - and _ allowed)` })
  } else if (invalid.length > 1) {
    issues.push({ line, message: `${invalid.length} invalid strum characters (only D U X P - and _ allowed) at columns ${cols(invalid.map((x) => x.col))}` })
  }

  if (misaligned.length === 1) {
    issues.push({ line, message: `strum marker at column ${misaligned[0]} is not aligned to a beat slot` })
  } else if (misaligned.length > 1) {
    issues.push({ line, message: `multiple strum markers are not aligned to a beat slot (${misaligned.length} at columns ${cols(misaligned)})` })
  }

  if (beforeFirst.length === 1) {
    issues.push({ line, message: `strum content at column ${beforeFirst[0]} sits before the first beat` })
  } else if (beforeFirst.length > 1) {
    issues.push({ line, message: `${beforeFirst.length} strum characters sit before the first beat` })
  }

  if (overEnd !== -1) {
    issues.push({ line, message: `strum extends past the last beat (column ${overEnd})` })
  }
}

// ---------------------------------------------------------------------------
// Plain-text helpers (non-project mode)
// ---------------------------------------------------------------------------

export function normaliseWhitespace(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
}

export function standardiseTab(text) {
  return normaliseWhitespace(text)
}

// Convert the box-drawing display fill back to plain hyphens for .txt export.
export function toExportText(text) {
  return normaliseWhitespace(text).replace(/─/g, '-')
}
