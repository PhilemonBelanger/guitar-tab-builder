import { readFileSync } from 'node:fs'
import { renderProject, parseTab } from '../src/tab.js'

function load(name) {
  return JSON.parse(readFileSync(new URL(`../examples/${name}`, import.meta.url)))
}

let failed = false

function roundtrip(label, project) {
  const thirtySeconds = project.render?.thirtySeconds !== false
  const text1 = renderProject(project)
  // beatsPerLine is render-only (not recoverable from text) -> reuse it.
  const parsed = parseTab(text1, { thirtySeconds })
  parsed.render = project.render
  const text2 = renderProject(parsed)
  if (text1 === text2) {
    console.log(`PASS: ${label} (thirtySeconds=${thirtySeconds})`)
  } else {
    failed = true
    console.log(`FAIL: ${label}`)
    const a = text1.split('\n')
    const b = text2.split('\n')
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i] !== b[i]) console.log(`  line ${i}:\n    A: ${JSON.stringify(a[i])}\n    B: ${JSON.stringify(b[i])}`)
    }
  }
}

// savior.json sits on the 16th grid (even slots only), so it round-trips
// losslessly in both the 16th and the wider 32nd rendering.
const savior = load('savior.json')
roundtrip('savior (16th)', { ...savior, render: { ...savior.render, thirtySeconds: false } })
roundtrip('savior (32nd)', { ...savior, render: { ...savior.render, thirtySeconds: true } })

if (failed) process.exit(1)
