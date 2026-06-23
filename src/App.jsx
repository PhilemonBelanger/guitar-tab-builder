import { useEffect, useMemo, useRef, useState } from 'react'
import { toExportText, parseTab, renderProject, defaultProject, validateTab } from './tab.js'

const ROW_TYPES = [
  ['chords', 'Chords'],
  ['strums', 'Strums'],
  ['notes', 'Notes'],
  ['lyrics', 'Lyrics'],
]

export default function App() {
  // The project object is the source of truth; `text` is the editable view.
  const [project, setProject] = useState(() => defaultProject())
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState('untitled.txt')
  const [beatsPerLine, setBeatsPerLine] = useState(4)
  const [thirtySeconds, setThirtySeconds] = useState(true)
  const [fontSize, setFontSize] = useState(15)
  const [bpm, setBpm] = useState(120)
  const [editMode, setEditMode] = useState(false)
  const [rows, setRows] = useState({ chords: true, strums: true, notes: true, lyrics: true })
  const [playing, setPlaying] = useState(false)
  const fileInputRef = useRef(null)
  const gutterRef = useRef(null)
  const editorRef = useRef(null)

  const allShown = rows.chords && rows.strums && rows.notes && rows.lyrics
  // Editing the text is only safe when every row is visible (the parser needs
  // the note rows to rebuild the grid). Otherwise the view is read-only.
  const editable = editMode && allShown

  const issues = useMemo(() => validateTab(text), [text])
  const lineNumbers = useMemo(
    () => Array.from({ length: text.split('\n').length }, (_, i) => i + 1).join('\n'),
    [text],
  )

  const renderOf = (over = {}) => ({ beatsPerLine, thirtySeconds, fontSize, rows, ...over })

  // px/sec needed to scroll one tab-line's worth of text per its musical duration.
  const scrollSpeed = useMemo(() => {
    const strings = project.meta?.tuning?.length || 6
    const chart = rows.chords && rows.lyrics && !rows.notes && !rows.strums
    const rowsPerBlock = chart
      ? (rows.chords ? 1 : 0) + (rows.lyrics ? 1 : 0)
      : (rows.chords ? 1 : 0) + (rows.strums ? 1 : 0) + (rows.notes ? strings : 0) + (rows.lyrics ? 1 : 0)
    const linesPerBlock = rowsPerBlock + 1 // + blank separator
    const lineHeight = fontSize * 1.5
    const secsPerBlock = (beatsPerLine * 60) / bpm
    if (!rowsPerBlock || !secsPerBlock) return 0
    return (linesPerBlock * lineHeight) / secsPerBlock
  }, [project.meta, rows, fontSize, beatsPerLine, bpm])

  useEffect(() => {
    if (!playing || !scrollSpeed) return
    let raf
    let last = null
    let pos = null // float accumulator (scrollTop rounds to int, losing sub-px steps)
    let startT = null
    let delayMs = 0 // hold before moving when starting at the top
    const step = (t) => {
      const el = editorRef.current
      if (el) {
        if (pos == null) {
          pos = el.scrollTop
          startT = t
          // at the top: hold for two lines' duration before moving
          delayMs = el.scrollTop < 1 ? (2 * beatsPerLine * 60 * 1000) / bpm : 0
        }
        const active = t - startT >= delayMs
        if (last != null && active) {
          pos += scrollSpeed * ((t - last) / 1000)
          el.scrollTop = pos
        }
        if (active && el.scrollTop + el.clientHeight >= el.scrollHeight - 1) {
          setPlaying(false)
          return
        }
      }
      last = t
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [playing, scrollSpeed])

  // Authoritative project, folding in any text edits when the view is editable.
  function capture() {
    if (!editable) return project
    const parsed = parseTab(text, { thirtySeconds })
    return { ...project, beats: parsed.beats, meta: { ...project.meta, tuning: parsed.meta.tuning } }
  }

  function paint(p, render) {
    setProject(p)
    setText(renderProject({ ...p, render }))
  }

  function reflow(n) {
    setBeatsPerLine(n)
    paint(capture(), renderOf({ beatsPerLine: n }))
  }

  function setThirty(v) {
    const p = capture() // parse uses the current resolution (before the change)
    setThirtySeconds(v)
    paint(p, renderOf({ thirtySeconds: v }))
  }

  function toggleRow(key, v) {
    const p = capture()
    const next = { ...rows, [key]: v }
    setRows(next)
    paint(p, renderOf({ rows: next }))
  }

  function appendBeats(n) {
    const p = capture()
    const beats = [...p.beats]
    for (let i = 0; i < n; i++) beats.push({ notes: {}, strums: {}, chords: [], lyrics: [] })
    paint({ ...p, beats }, renderOf())
  }

  function setEdit(v) {
    if (!v && editable) setProject(capture()) // capture edits before leaving edit mode
    setEditMode(v)
  }

  // BPM lives in meta; it doesn't affect the rendered text, just persist it.
  function changeBpm(v) {
    const p = capture()
    setProject({ ...p, meta: { ...p.meta, bpm: v } })
    setBpm(v)
  }

  function handleImport(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.json')) {
      alert('Only .json project files can be imported for now.')
      return
    }
    setFileName(file.name)
    const reader = new FileReader()
    reader.onload = () => {
      const p = JSON.parse(String(reader.result))
      const r = p.render || {}
      const bpl = r.beatsPerLine || 4
      const th = r.thirtySeconds !== false
      const nextRows = { chords: true, strums: true, notes: true, lyrics: true, ...(r.rows || {}) }
      setBeatsPerLine(bpl)
      setThirtySeconds(th)
      setRows(nextRows)
      if (r.fontSize) setFontSize(r.fontSize)
      setBpm(p.meta?.bpm ?? 120)
      paint(p, { beatsPerLine: bpl, thirtySeconds: th, fontSize: r.fontSize || fontSize, rows: nextRows })
    }
    reader.readAsText(file)
  }

  function download(content, name, mime) {
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
    URL.revokeObjectURL(url)
  }

  function exportTxt() {
    const name = fileName.replace(/\.(json|txt)$/i, '') || 'untitled'
    download(toExportText(text), `${name}.txt`, 'text/plain;charset=utf-8')
  }

  function exportJson() {
    const name = fileName.replace(/\.(json|txt)$/i, '') || 'untitled'
    const c = capture()
    const p = { ...c, meta: { ...c.meta, bpm }, render: renderOf() }
    download(JSON.stringify(p, null, 2), `${name}.json`, 'application/json')
  }

  function syncScroll(e) {
    if (gutterRef.current) gutterRef.current.scrollTop = e.target.scrollTop
  }

  return (
    <div className="app">
      <header className="toolbar">
        <h1>Guitar Tab Builder</h1>
        <div className="actions">
          <button onClick={() => fileInputRef.current?.click()}>Import</button>
          <button onClick={exportTxt}>Export .txt</button>
          <button onClick={exportJson}>Export .json</button>
          <button onClick={() => setPlaying((p) => !p)} disabled={!scrollSpeed}>
            {playing ? '⏸ Pause' : '▶ Play'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImport}
            hidden
          />
        </div>
      </header>

      <div className="controls">
        <label className="filename">
          File name
          <input type="text" value={fileName} onChange={(e) => setFileName(e.target.value)} />
        </label>
        <label className="filename">
          Beats / line
          <input
            type="number"
            min="1"
            max="32"
            value={beatsPerLine}
            onChange={(e) => reflow(Math.max(1, Number(e.target.value) || 1))}
          />
        </label>
        <label className="filename">
          <input type="checkbox" checked={thirtySeconds} onChange={(e) => setThirty(e.target.checked)} />
          Show 32nds
        </label>
        <label className="filename">
          Font size
          <input
            type="number"
            min="8"
            max="40"
            value={fontSize}
            onChange={(e) => setFontSize(Math.min(40, Math.max(8, Number(e.target.value) || 8)))}
          />
        </label>
        <label className="filename">
          BPM
          <input
            type="number"
            min="20"
            max="400"
            value={bpm}
            onChange={(e) => changeBpm(Math.min(400, Math.max(20, Number(e.target.value) || 20)))}
          />
        </label>
        <label className="filename">
          <input type="checkbox" checked={editMode} onChange={(e) => setEdit(e.target.checked)} />
          Edit mode
        </label>
        <button disabled={!editMode} onClick={() => appendBeats(1)}>+ Beat</button>
        <button disabled={!editMode} onClick={() => appendBeats(beatsPerLine)}>+ Line</button>
      </div>

      <div className="controls">
        <span className="filename">Show rows:</span>
        {ROW_TYPES.map(([key, label]) => (
          <label className="filename" key={key}>
            <input type="checkbox" checked={rows[key]} onChange={(e) => toggleRow(key, e.target.checked)} />
            {label}
          </label>
        ))}
      </div>

      {issues.length > 0 ? (
        <div className="validation error">
          {issues.slice(0, 8).map((issue, i) => (
            <div key={i}>
              Line {issue.line}: {issue.message}
            </div>
          ))}
          {issues.length > 8 && <div>…and {issues.length - 8} more</div>}
        </div>
      ) : (
        <div className="validation ok">Valid tab — parses cleanly.</div>
      )}

      {editMode && !allShown && (
        <div className="validation warn">Editing disabled while rows are hidden — show all rows to edit the text.</div>
      )}

      <div className="editor-wrap">
        <pre className="gutter" ref={gutterRef} style={{ fontSize: `${fontSize}px` }} aria-hidden="true">
          {lineNumbers}
        </pre>
        <textarea
          className="editor"
          ref={editorRef}
          style={{ fontSize: `${fontSize}px` }}
          value={text}
          spellCheck={false}
          readOnly={!editable}
          onChange={(e) => setText(e.target.value)}
          onScroll={syncScroll}
        />
      </div>
    </div>
  )
}
