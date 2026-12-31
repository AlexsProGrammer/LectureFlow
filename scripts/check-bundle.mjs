// Fails if a student has to download more JavaScript than the budget allows.
// Builds the frontend into a temporary folder, so `dist` stays as it is.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

const BUDGET = 150 * 1000

const out = mkdtempSync(path.join(os.tmpdir(), 'lectureflow-bundle-'))
try {
  execFileSync('pnpm', ['--filter', '@lectureflow/frontend', 'exec', 'vite', 'build', '--manifest', '--outDir', out, '--emptyOutDir', '--logLevel', 'warn'], {
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'production' },
  })
  const manifest = JSON.parse(readFileSync(path.join(out, '.vite/manifest.json'), 'utf8'))

  /** By source file, or by name for chunks Rollup shares between several. */
  const find = (source) => {
    const name = path.basename(source, path.extname(source))
    const key = Object.keys(manifest).find((id) => id.endsWith(source) || manifest[id].name === name)
    if (!key) throw new Error(`${source} is not part of the build`)
    return key
  }
  /** The files of these chunks and of everything they import right away. */
  const filesOf = (keys, seen = new Set()) => {
    for (const key of keys) {
      if (seen.has(key)) continue
      seen.add(key)
      filesOf(manifest[key].imports ?? [], seen)
    }
    return [...seen].map((key) => manifest[key].file).filter((file) => file.endsWith('.js'))
  }
  const size = (files) => files.reduce((sum, file) => sum + gzipSync(readFileSync(path.join(out, file))).length, 0)
  const kB = (bytes) => `${(bytes / 1000).toFixed(1)} kB`

  // Start page, joining and the room with chat, polls and the quiz of a participant.
  const student = filesOf([find('index.html'), find('features/room/LiveRoomPage.tsx')])
  const formatting = filesOf([find('components/RichText.tsx')]).filter((file) => !student.includes(file))

  console.log(`Student path: ${kB(size(student))} of ${kB(BUDGET)} (compressed)`)
  console.log(`Loaded in addition once a quiz shows text (Markdown, formulas, code): ${kB(size(formatting))}`)
  if (size(student) > BUDGET) process.exitCode = 1
} finally {
  rmSync(out, { recursive: true, force: true })
}
