// The video kit (templates/*/template/scene/wrenn.js): the same picture in two moments.
// Runs the real render CLI on a tiny scene and looks at the pixels.

import { expect, test } from '@playwright/test'
import { execFileSync, spawnSync } from 'child_process'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

import { DESKTOP, makePicture, makeTempDirs, removeTempDirs, RENDER_CLI, type TestDirs } from './helpers'

const ELECTRON: string = require('electron')
const FFMPEG: string = require('ffmpeg-static')

let dirs: TestDirs
test.beforeEach(() => {
  dirs = makeTempDirs()
})
test.afterEach(() => removeTempDirs(dirs))

// How much of the frame is the test picture's orange (makePicture: #ffb703), 0 to 1
function orangeShare(png: string): number {
  const raw = execFileSync(FFMPEG, ['-v', 'error', '-i', png, '-vf', 'scale=108:192', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1e7 })
  let hits = 0
  for (let i = 0; i < raw.length; i += 3) if (raw[i] > 230 && Math.abs(raw[i + 1] - 183) < 20 && raw[i + 2] < 40) hits++
  return hits / (raw.length / 3)
}

test('a screenshot used in several moments shows in all of them', () => {
  test.slow()
  const scene = join(dirs.root, 'scene')
  cpSync(join(DESKTOP, 'templates', 'showreel', 'template', 'scene'), scene, { recursive: true })
  mkdirSync(join(dirs.root, 'assets'))
  makePicture(join(dirs.root, 'assets', 'shot.png'))

  const page = join(scene, 'index.html')
  const script = `<script>
    (async () => {
      const tl = gsap.timeline({ paused: true })
      Wrenn.canvas('reels')
      await Wrenn.fontsReady()
      const [shot] = await Wrenn.loadImages(['../assets/shot.png'])
      const kit = Wrenn.kit(tl, { vibe: Wrenn.vibe('clean'), dark: '#10172a', light: '#ffffff', brand: ['#2f7bf6'] })
      kit.feature({ media: shot, at: 0, until: 2 })
      kit.grid({ media: [shot, shot], at: 2, until: 5 })
      kit.feature({ media: shot, crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, at: 5, until: 7 })
      kit.ending({ logo: shot, button: 'Go', at: 7, until: 9 })
      Wrenn.install({ timeline: tl, duration: 9 })
    })().catch(Wrenn.fail)
  </script>`
  const html = readFileSync(page, 'utf8')
  const start = html.lastIndexOf('<script>')
  writeFileSync(page, html.slice(0, start) + script + html.slice(html.indexOf('</script>', start) + '</script>'.length))

  const out = join(dirs.root, 'stills')
  const run = spawnSync(ELECTRON, [RENDER_CLI, scene, out, '--stills', '1.2,3.8,6.2,8.6', `--user-data-dir=${dirs.userData}`], {
    cwd: DESKTOP,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined },
    encoding: 'utf8'
  })
  expect(run.status, run.stdout + run.stderr).toBe(0)
  for (const time of ['1.2', '3.8', '6.2', '8.6']) {
    expect(orangeShare(join(out, `${time}s.png`)), `the picture at ${time}s`).toBeGreaterThan(0.03)
  }
})
