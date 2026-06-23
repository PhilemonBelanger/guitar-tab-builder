// Build the first half of "Savior (Ghost Note Symphonies)" from the tab text.
// Standard tuning + capo 1 (frets kept as shown). Strummed lines = chord shape
// stamped at every strum per the pattern. Fingerpicked lines = auto-parsed from
// the ASCII (rhythm APPROXIMATE — spread proportionally; review/fix as needed).
import { writeFileSync } from 'node:fs'
import { renderProject, validateTab } from '../src/tab.js'

// Chord shapes, string order e B G D A E. "x" = muted, absent = not struck.
const shapes = {
  Am: { e: 0, B: 1, G: 2, D: 2, A: 0 },
  C: { e: 0, B: 1, G: 0, D: 2, A: 3 },
  F: { e: 0, B: 1, G: 2, D: 3, A: 3, E: 'x' },
  'G/B': { e: 0, B: 1, G: 0, D: 0, A: 2, E: 'x' },
  G: { e: 3, B: 3, G: 0, D: 0, A: 'x', E: 3 },
  Em: { e: 0, B: 0, G: 0, D: 2, A: 2, E: 0 },
  Fp: { e: 'x', B: 1, G: 2, D: 3, A: 3, E: 'x' }, // pre-chorus F (muted high e)
}
const labelOf = (k) => (k === 'Fp' ? 'F' : k)

// Per-measure strum patterns on a 16th grid ("-" = rest).
const MAIN = 'D-D--UDU-UD-DUDU' // "D D UDU UD DUDU"
const PRE = 'D-D--UDU-UD--UDU' // "D D UDU UD UDU" (approx)
// Intro 2nd-measure strum patterns (the held chord re-struck), approximate.
const INTRO_A = 'D---U---U-D-U-DU' // "D U UDUDU" (Am/C lines)
const INTRO_B = 'D---DDU-D---DDU-' // "D DDU D DDU" (F/C/G/B line)
const INTRO_C = 'D---DDU-D----UDU' // "D DDU D UDU" (muted F/C/G/B line)

// Build a strummed line from measures: each measure = { beats:[chordKey x4], pat }.
function strumLine(measures) {
  const out = []
  let prev = null
  for (const m of measures) {
    const bs = [0, 1, 2, 3].map(() => ({ notes: {}, strums: {} }))
    for (let i = 0; i < 16; i++) {
      const ch = m.pat[i]
      if (ch === '-' || ch === ' ') continue
      const b = bs[Math.floor(i / 4)]
      const slot = (i % 4) * 2
      b.strums[slot] = ch
      const shape = shapes[m.beats[Math.floor(i / 4)]]
      for (const [s, f] of Object.entries(shape)) {
        if (!b.notes[s]) b.notes[s] = {}
        b.notes[s][slot] = f
      }
    }
    bs.forEach((b, bi) => {
      const key = m.beats[bi]
      if (key !== prev) {
        b.chords = [{ slot: 0, name: labelOf(key) }]
        prev = key
      }
    })
    out.push(...bs)
  }
  return out
}

// Auto-parse a fingerpicked line. bodies = 6 strings (e..E), content after "xb|".
// Each note column is mapped proportionally onto a 16th grid (measures*16).
function fingerLine(bodies, measures) {
  const strings = ['e', 'B', 'G', 'D', 'A', 'E']
  const width = Math.max(...bodies.map((b) => b.length))
  const total = measures * 16
  const beats = Array.from({ length: measures * 4 }, () => ({ notes: {} }))
  for (let c = 0; c < width; c++) {
    const col = {}
    let any = false
    strings.forEach((s, si) => {
      const ch = bodies[si][c]
      if (ch === undefined) return
      if (/[0-9]/.test(ch)) { col[s] = Number(ch); any = true }
      else if (ch === 'x' || ch === 'X') { col[s] = 'x'; any = true }
      else if (ch === '~') { col[s] = '~'; any = true }
    })
    if (!any) continue
    const g = Math.min(total - 1, Math.round((c / width) * total))
    const beat = beats[Math.floor(g / 4)]
    const slot = (g % 4) * 2
    for (const [s, v] of Object.entries(col)) {
      if (!beat.notes[s]) beat.notes[s] = {}
      if (beat.notes[s][slot] === undefined) beat.notes[s][slot] = v
    }
    // mark the strum row with "P" (pluck) at each picked slot
    if (!beat.strums) beat.strums = {}
    if (beat.strums[slot] === undefined) beat.strums[slot] = 'P'
  }
  return beats
}

function addChord(beats, beatIdx, name) {
  beats[beatIdx].chords = [{ slot: 0, name }]
}

// Spread a lyric line's words across the line's beats (approximate).
function addLyrics(beats, text) {
  const words = text.split(/\s+/).filter(Boolean)
  const n = beats.length
  const per = Array.from({ length: n }, () => [])
  words.forEach((w, i) => per[Math.min(n - 1, Math.floor((i * n) / words.length))].push(w))
  per.forEach((ws, bi) => {
    if (ws.length) beats[bi].lyrics = ws.map((w, j) => ({ text: w, slot: j === 0 ? 0 : 4 }))
  })
}

// --- Fingerpicked ASCII bodies (after "xb|") ---
const introAmC = [
  '-0-------0-----0~-------------',
  '-1-1---3---3-1-1~-------------',
  '-2---2---------0~-------------',
  '-2-------------2~-------------',
  '-0-------------3~-------------',
  '------------------------------',
]
const introFCG = [
  '-0-------0-----0-----0---------',
  '-1-1---3---3-1-1-----1---------',
  '-2---2---------0-----0---------',
  '-3-------------2-----0---------',
  '-3-------------3-----2---------',
  '-x-----------------------------',
]
const introFCGmute = [
  '-0-------0-----0-----0~------x--',
  '-1-1---3---3-1-1-----1~------x--',
  '-2---2---------0-----0~------x--',
  '-3-------------2-----0~------x--',
  '-3-------------3-----2~------x--',
  '-x---------------------------x--',
]
const amC = [
  { beats: ['Am', 'Am', 'Am', 'Am'], pat: MAIN },
  { beats: ['C', 'C', 'C', 'C'], pat: MAIN },
]
const fcg = [
  { beats: ['F', 'F', 'F', 'F'], pat: MAIN },
  { beats: ['C', 'C', 'G/B', 'G/B'], pat: MAIN },
]
const preFG = [
  { beats: ['Fp', 'Fp', 'Fp', 'Fp'], pat: PRE },
  { beats: ['G', 'G', 'G', 'G'], pat: PRE },
]
const preFGEm = [
  { beats: ['Fp', 'Fp', 'Fp', 'Fp'], pat: PRE },
  { beats: ['G', 'G', 'Em', 'Em'], pat: PRE },
]

const beats = []
function add(lineBeats, { section, lyric, chords } = {}) {
  if (section) lineBeats[0].section = section
  if (chords) chords.forEach(([i, n]) => addChord(lineBeats, i, n))
  if (lyric) addLyrics(lineBeats, lyric)
  beats.push(...lineBeats)
}

// --- Intro ---
// Each intro line = measure 1 fingerpicked riff (cols before the chord change)
// + measure 2 with the chord STRUMMED (re-struck at each strum, not let-ring).
const SPLIT = 15
const m1 = (bodies) => fingerLine(bodies.map((b) => b.slice(0, SPLIT)), 1)
function introLine(bodies, firstChord, m2measures) {
  const a = m1(bodies)
  addChord(a, 0, firstChord)
  return [...a, ...strumLine(m2measures)]
}

add(introLine(introAmC, 'Am', [{ beats: ['C', 'C', 'C', 'C'], pat: INTRO_A }]), {
  section: 'Intro', lyric: 'It kills me not to know this, but I’ve all but just forgotten',
})
add(introLine(introFCG, 'F', [{ beats: ['C', 'C', 'G/B', 'G/B'], pat: INTRO_B }]), {
  lyric: 'What the color of her eyes were, or her scars or how she got them',
})
add(introLine(introAmC, 'Am', [{ beats: ['C', 'C', 'C', 'C'], pat: INTRO_A }]), {
  lyric: 'As the telling signs of age rain down, a single tear is dropping.',
})
add(introLine(introFCGmute, 'F', [{ beats: ['C', 'C', 'G/B', 'G/B'], pat: INTRO_C }]), {
  lyric: 'Through the valleys of an aging face that this world has forgotten.',
})
add(strumLine(amC))
add(strumLine(fcg))

// --- Verse 1 (palm-muted) x2 ---
add(strumLine(amC), { section: 'Verse 1 (palm-muted) x2', lyric: 'There is no reconciliation that will put me in my place, and there is-' })
add(strumLine(fcg), { lyric: '-no time like the present. To drink these draining seconds.' })
add(strumLine(amC), { lyric: 'But seldom do these words ring true when I’m constantly failing you.' })
add(strumLine(fcg), { lyric: 'Walls that we just can’t break through until we disappear. So tell me-' })

// --- Pre-Chorus ---
add(strumLine(preFG), { section: 'Pre-Chorus', lyric: '-now, if this ain’t love then how do we get' })
add(strumLine(preFGEm), { lyric: 'Out? ‘Cause I don’t know. That’s when she said, “I don’t-' })

// --- Chorus ---
add(strumLine(amC), { section: 'Chorus', lyric: '-hate you boy, I just want to save you while there’s still something' })
add(strumLine(fcg), { lyric: 'left to save. That’s when I told her,' })
add(strumLine(amC), { lyric: '“I love you, girl, but I’m not the answer for the questions that-' })
add(strumLine(fcg), { lyric: '-you still have.” Whoa, woah.' })

// ===================== SECOND HALF =====================
const ONCE = 'D---------------' // single downbeat strike (let-ring)
const DUDU = 'D-U-D-U-D-U-D-U-' // eighth-note down-up (approx)

// --- Verse 2 ---
// First line: each chord struck once and left ringing (strum row "D   D").
add(strumLine([{ beats: ['Am', 'Am', 'Am', 'Am'], pat: ONCE }, { beats: ['C', 'C', 'C', 'C'], pat: ONCE }]), {
  section: 'Verse 2', lyric: 'And the day pressed on like crushing weights, for no man does it ever wait',
})
add(strumLine(fcg), { lyric: 'Like memories of dying days that deafen us like hurricanes' })
add(strumLine(amC), { lyric: 'Bathed in flames, we held the brand, uncurled the fingers in your hand' })
add(strumLine(fcg), { lyric: 'Pressed into the flesh like sand, now do you understand. So tell me-' })

// --- Pre-Chorus ---
add(strumLine(preFG), { section: 'Pre-Chorus', lyric: '-now, if this ain’t love then how do we get' })
add(strumLine(preFGEm), { lyric: 'Out? ‘Cause I don’t know. That’s when she said, “I don’t-' })

// --- Chorus ---
add(strumLine(amC), { section: 'Chorus', lyric: '-hate you boy, I just want to save you while there’s still something' })
add(strumLine(fcg), { lyric: 'Left to save. That’s when I told her,' })
add(strumLine(amC), { lyric: '“I love you, girl, but I’m not the answer for the questions that-' })
add(strumLine(fcg), { lyric: '-you still have.” Whoa, woah.' })

// --- Interlude (gallop strums; rhythm APPROXIMATE) ---
add(strumLine([
  { beats: ['F', 'F', 'F', 'F'], pat: MAIN }, { beats: ['F', 'F', 'F', 'F'], pat: MAIN },
  { beats: ['Am', 'Am', 'Am', 'Am'], pat: MAIN }, { beats: ['Am', 'Am', 'Am', 'Am'], pat: MAIN },
]), { section: 'Interlude' })
add(strumLine([
  { beats: ['F', 'F', 'F', 'F'], pat: MAIN }, { beats: ['F', 'F', 'F', 'F'], pat: MAIN },
  { beats: ['Am', 'Am', 'Am', 'Am'], pat: MAIN }, { beats: ['Am', 'Am', 'Am', 'Am'], pat: MAIN },
]))
add(strumLine([{ beats: ['Am', 'Am', 'G', 'G'], pat: DUDU }, { beats: ['F', 'F', 'G', 'G'], pat: DUDU }]))

// --- Bridge ---
add(strumLine(amC), { section: 'Bridge', lyric: 'One thousand miles away, there’s nothing left to say,' })
add(strumLine(fcg), { lyric: 'but so much left that I don’t know.' })
add(strumLine(amC), { lyric: 'We never had a choice, this world is too much noise.' })
add(strumLine([{ beats: ['F', 'F', 'F', 'F'], pat: MAIN }, { beats: ['Am', 'C', 'F', 'G'], pat: DUDU }]), {
  lyric: 'It takes me under. It takes me under once again.',
})

// Bridge arpeggios (fingerpicked; rhythm APPROXIMATE)
const ARP_e = '---0---0---0---0---0---0---0---0--'
const ARP_B = '-----1-------1-------1-------1----'
const EMP = '---------------------------------'
const arp = (aStr, eStr) => [ARP_e, ARP_B, EMP, EMP, aStr || EMP, eStr || EMP]
const bassAm = '-0-------0-------0-------0--------'
const bassC = '-3-------3-------3-------3--------'
const bassF = '-1-------1-------1-------1--------'
const bassCGB = '-3-------3-------2-------2--------'
function arpLine(bodies, chords) {
  const b = fingerLine(bodies, 2)
  chords.forEach(([i, n]) => addChord(b, i, n))
  return b
}
add(arpLine(arp(bassAm), [[0, 'Am']]))
add(arpLine(arp(bassC), [[0, 'C']]))
add(arpLine(arp(null, bassF), [[0, 'F']]))
add(arpLine(arp(bassCGB), [[0, 'C'], [4, 'G/B']]))
add(arpLine(arp(bassAm), [[0, 'Am']]), { lyric: 'I don’t hate you.' })
add(arpLine(arp(bassC), [[0, 'C']]))
add(arpLine(arp(null, bassF), [[0, 'F']]), { lyric: 'I don’t hate you, no.' })
add(arpLine(arp(bassCGB), [[0, 'C'], [4, 'G/B']]), { lyric: 'So tell me' })

// --- Pre-Chorus (bridge variant strum, approximated as PRE) ---
add(strumLine(preFG), { section: 'Pre-Chorus', lyric: 'Now. If this ain’t love then how do we get-' })
add(strumLine(preFGEm), { lyric: 'Out? ‘Cause I don’t know. That’s when she said, “I don’t-' })

// --- Final Chorus (extended) ---
add(strumLine(amC), { section: 'Chorus', lyric: '-hate you boy, I just want to save you while there’s still something' })
add(strumLine(fcg), { lyric: 'Left to save. That’s when I told her,' })
add(strumLine(amC), { lyric: '“I love you, girl, but I’m not the answer for the questions that-' })
add(strumLine(fcg), { lyric: '-you still have. Whoa, whoa.' })
add(strumLine(amC), { lyric: 'I don’t hate you. I don’t' })
add(strumLine(fcg), { lyric: 'Hate you, no. I don’t' })
add(strumLine(amC), { lyric: 'Hate you.' })
// Final line: F | C G/B | Am Am (let-ring tail) — approximate.
add(strumLine([
  { beats: ['F', 'F', 'F', 'F'], pat: MAIN },
  { beats: ['C', 'C', 'G/B', 'G/B'], pat: MAIN },
  { beats: ['Am', 'Am', 'Am', 'Am'], pat: ONCE },
]), { lyric: 'No, I don’t hate you. Whoa, woah.' })

const project = {
  format: 'guitar-tab-project',
  version: 1,
  meta: {
    title: 'Savior (Ghost Note Symphonies)',
    artist: 'Rise Against',
    tuning: ['e', 'B', 'G', 'D', 'A', 'E'],
    timeSignature: '4/4',
    beatsPerMeasure: 4,
    capo: 1,
  },
  render: { beatsPerLine: 8, thirtySeconds: false, fontSize: 12 },
  beats,
}

writeFileSync(new URL('../examples/savior.json', import.meta.url), JSON.stringify(project, null, 2))
const text = renderProject(project)
console.log(text.split('\n').slice(0, 30).join('\n'))
console.log('\nbeats:', beats.length, ' validation issues:', JSON.stringify(validateTab(text)))
