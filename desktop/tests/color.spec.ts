// Video colors: renders a scene that is one solid brand color, then checks that the MP4
// is tagged BT.709 and that a player (which reads HD video as BT.709) shows the same color.
// Before the fix, orange #FB8500 played back as #FF8800.

import { expect, test } from '@playwright/test'
import { spawn } from 'child_process'
import { spawnSync } from 'child_process'
import { writeFileSync, mkdirSync } from 'fs'
import { join } from 'path'
import { DESKTOP, FFMPEG, ffmpeg, makeTempDirs, removeTempDirs, RENDER_CLI, type TestDirs } from './helpers'

const ELECTRON: string = require('electron')
const ORANGE = [251, 133, 0]

let dirs: TestDirs

test.beforeEach(() => {
  dirs = makeTempDirs()
})

test.afterEach(() => {
  removeTempDirs(dirs)
})

// A tiny scene: 1 second of solid orange, small so it renders fast
function makeScene(): string {
  const sceneDir = join(dirs.root, 'scene')
  mkdirSync(sceneDir)
  writeFileSync(
    join(sceneDir, 'index.html'),
    `<!doctype html><html><head><style>html,body{margin:0;width:320px;height:320px;background:rgb(${ORANGE.join(',')})}</style></head>
<body><script>
window.WRENN = { width: 320, height: 320, fps: 10, duration: 1 }
window.seek = () => {}
window.wrennReady = Promise.resolve()
</script></body></html>`
  )
  return sceneDir
}

function render(sceneDir: string, outFile: string): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(ELECTRON, [RENDER_CLI, sceneDir, outFile, `--user-data-dir=${dirs.userData}`], {
      cwd: DESKTOP,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined }
    })
    let output = ''
    child.stdout.on('data', (d) => (output += d))
    child.stderr.on('data', (d) => (output += d))
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolvePromise() : reject(new Error(`Render failed (exit ${code}):\n${output}`))))
  })
}

// The middle pixel of the first frame, decoded as BT.709 the way phones and browsers do
function middlePixel(file: string): number[] {
  const result = spawnSync(FFMPEG, [
    '-v', 'error', '-i', file, '-frames:v', '1',
    '-vf', 'scale=in_color_matrix=bt709:in_range=tv,format=rgb24,crop=1:1:160:160',
    '-f', 'rawvideo', '-'
  ])
  expect(result.status, result.stderr?.toString()).toBe(0)
  return [...result.stdout]
}

test('the MP4 is tagged BT.709 and keeps the scene colors', async () => {
  test.setTimeout(120_000)
  const out = join(dirs.output, 'color.mp4')
  await render(makeScene(), out)

  const info = ffmpeg(['-i', out], true)
  expect(info).toMatch(/yuv420p\(tv, bt709/)

  const pixel = middlePixel(out)
  pixel.forEach((value, i) => expect(Math.abs(value - ORANGE[i]), `channel ${i}: ${pixel}`).toBeLessThanOrEqual(3))
})
