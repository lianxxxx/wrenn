// Shared helpers for the Playwright tests.
// Every test gets its own temp folders, so the real settings and Videos\Wrenn are never touched.

import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { spawnSync } from 'child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { delimiter, join, resolve } from 'path'

export const DESKTOP = resolve(__dirname, '..')
// The built app (made by "electron-vite build", which "npm test" runs first)
export const APP_ENTRY = join(DESKTOP, 'out', 'main', 'index.js')
export const RENDER_CLI = join(DESKTOP, 'out', 'main', 'render-cli.js')
export const FFMPEG = join(DESKTOP, 'node_modules', 'ffmpeg-static', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')

// What the working fake does when it looks at its own video (see workingClaudeScript)
export type ReviewKind = 'review-ok' | 'review-fails' | 'review-again' | 'review-breaks' | 'no-opus' | 'ideas-fail' | 'ideas-wait' | 'ideas-wait-again' | 'fix-spills' | 'fix-repairs' | 'fix-short'

export type TestDirs = {
  // Parent temp folder, deleted after the test
  root: string
  // Stands in for %APPDATA%\Wrenn (settings.json, jobs\)
  userData: string
  // Stands in for Videos\Wrenn
  output: string
}

export function makeTempDirs(): TestDirs {
  const root = mkdtempSync(join(tmpdir(), 'wrenn-test-'))
  const dirs = { root, userData: join(root, 'userData'), output: join(root, 'videos') }
  mkdirSync(dirs.userData)
  mkdirSync(dirs.output)
  return dirs
}

// Windows can keep a file locked for a moment after the app closes, so try a few times
export function removeTempDirs(dirs: TestDirs): void {
  rmSync(dirs.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

// Writes settings.json the way the app does. setupDone: true skips the setup screen.
// "Three ideas first" is off unless a test turns it on (ideas-first.spec.ts), so a job goes straight to the video.
export function seedSettings(dirs: TestDirs, settings: Record<string, unknown>): void {
  writeFileSync(join(dirs.userData, 'settings.json'), JSON.stringify({ ideasFirst: false, ...settings }, null, 2), 'utf8')
}

// Starts the built app with the test folders. Checks the build is there first,
// so a missing build is a clear test error instead of an Electron error dialog.
// options.hideClaude: the app can't find Claude Code at all (a seatbelt for tests that
// send video requests, so a mistake can never run the real Claude Code and use tokens)
// options.fakeClaude: hides the real Claude Code too, and puts a fake "claude" in its place.
// The fake only waits (it calls no one and uses no tokens), so a video job can start and
// sit on "Making your video". Call stopFakeClaude before closing the app.
// options.hideCodex: the app can't find Codex (ChatGPT) at all. hideClaude and fakeClaude hide
// Codex too, so a test can never start the real one either.
// options.allowLocalSites: "Grab from my site" may open 127.0.0.1, so a test can serve its own page.
// options.workingClaude: like fakeClaude, but this fake "makes" a video (see WORKING_CLAUDE_SCRIPT).
// 'review-ok' fixes the scene on the look check run, 'review-fails' breaks it and stops.
// options.freeBaseUrl: the free AI (OpenRouter and Gemini) talks to this fake server on
// 127.0.0.1 instead of the real services (test-only setting WRENN_TEST_FREE_BASE_URL).
// options.elevenLabsUrl: a fake ElevenLabs on 127.0.0.1 (WRENN_TEST_ELEVENLABS_URL), so the real one is never called.
// options.githubApiUrl: a fake GitHub API on 127.0.0.1 (WRENN_TEST_GITHUB_API) for "From a GitHub release".
export async function launchApp(
  dirs: TestDirs,
  options: {
    hideClaude?: boolean
    fakeClaude?: boolean
    workingClaude?: ReviewKind
    // The fake Claude Code is an old one that doesn't know --restricted
    oldClaude?: boolean
    hideCodex?: boolean
    allowLocalSites?: boolean
    freeBaseUrl?: string
    elevenLabsUrl?: string
    githubApiUrl?: string
  } = {}
): Promise<{ app: ElectronApplication; page: Page }> {
  if (!existsSync(APP_ENTRY)) throw new Error(`Built app not found at ${APP_ENTRY}. Run "npm test" (it builds first).`)

  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value
  // Without this the app would try to load the dev server instead of the built page
  delete env.ELECTRON_RENDERER_URL
  env.WRENN_TEST_USER_DATA = dirs.userData
  env.WRENN_TEST_OUTPUT_DIR = dirs.output
  // "Grab from my site" may open pages on this computer (the test serves one on 127.0.0.1)
  if (options.allowLocalSites) env.WRENN_TEST_ALLOW_LOCAL_SITES = '1'
  else delete env.WRENN_TEST_ALLOW_LOCAL_SITES
  // Never the real free AI services in tests: a fake server, or an address that goes nowhere
  env.WRENN_TEST_FREE_BASE_URL = options.freeBaseUrl ?? 'http://127.0.0.1:9/v1'
  if (options.elevenLabsUrl) env.WRENN_TEST_ELEVENLABS_URL = options.elevenLabsUrl
  else delete env.WRENN_TEST_ELEVENLABS_URL
  // Never the real GitHub API in tests: a fake server, or an address that goes nowhere
  env.WRENN_TEST_GITHUB_API = options.githubApiUrl ?? 'http://127.0.0.1:9'

  const anyFake = options.fakeClaude || options.workingClaude
  if (options.hideClaude || anyFake) {
    // Drop every PATH folder that has Claude Code in it ("Path" on Windows, "PATH" elsewhere)
    const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
    env[pathKey] = (env[pathKey] ?? '')
      .split(delimiter)
      .filter((folder) => !['claude', 'claude.exe', 'claude.cmd'].some((name) => existsSync(join(folder, name))))
      .join(delimiter)
    // Wrenn also looks in ~/.local/bin, so point the home folder at the temp folder
    env.USERPROFILE = dirs.root
    env.HOME = dirs.root
  }

  if (options.hideClaude || anyFake || options.hideCodex) {
    // Same for Codex: drop every PATH folder that has it
    const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
    env[pathKey] = (env[pathKey] ?? '')
      .split(delimiter)
      .filter((folder) => !['codex', 'codex.exe', 'codex.cmd'].some((name) => existsSync(join(folder, name))))
      .join(delimiter)
    // Wrenn also looks in %LOCALAPPDATA%\Programs\OpenAI\Codex\bin (OpenAI's installer)
    env.LOCALAPPDATA = dirs.root
  }

  if (anyFake) {
    // First on the PATH, so "claude" means the fake
    const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
    const script = options.workingClaude ? workingClaudeScript(options.workingClaude) : FAKE_CLAUDE_SCRIPT
    env[pathKey] = [makeFakeClaude(dirs, helpAnswer(options.oldClaude) + script), env[pathKey] ?? ''].join(delimiter)
  }

  const app = await electron.launch({ args: [APP_ENTRY], cwd: DESKTOP, env })
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  return { app, page }
}

// A stand-in for Claude Code: a tiny Node script that ignores what it's asked and waits,
// for a minute at most. While it runs it keeps a "pid-<number>" file in its folder, and it
// stops early when a "stop" file shows up (see stopFakeClaude).
// Returns its folder, to put on the PATH.
function fakeClaudeFolder(dirs: TestDirs): string {
  return join(dirs.root, 'fake-claude')
}

// Wrenn asks "claude --help" first, to be sure it can lock Claude Code inside the job folder
function helpAnswer(old = false): string {
  return `if (process.argv.includes('--help')) { console.log('Usage: claude${old ? '' : ' --restricted'}'); process.exit(0) }\n`
}

const FAKE_CLAUDE_SCRIPT = `const fs = require('fs')
const path = require('path')
const pidFile = path.join(__dirname, 'pid-' + process.pid)
fs.writeFileSync(pidFile, '')
const startedAt = Date.now()
const timer = setInterval(() => {
  if (fs.existsSync(path.join(__dirname, 'stop')) || Date.now() - startedAt > 60000) {
    clearInterval(timer)
    fs.rmSync(pidFile, { force: true })
  }
}, 100)
`

// A stand-in for Claude Code that "makes" a video, for the look check tests. It runs in the job
// folder and writes one line per run to calls.txt in its own folder ("make" or "review").
// - First run: copies the small test scene (src/main/render/test-scene) into scene/ and writes done.json.
//   When CLAUDE.md asks for a voiceover script (AI voice), it also writes scene/voice.json with 2 lines.
//   When CLAUDE.md asks for a post caption, it also writes caption.json.
// - Look check run (Wrenn made review/ first): checks the stills are there, then
//   'review-ok' marks the scene as checked and writes done.json again,
//   'review-again' does the same but always says something serious was wrong,
//   'review-breaks' breaks the scene (an error in the page) and still says it's done,
//   'review-fails' breaks the scene (deletes index.html) and stops without done.json.
// Three ideas first (its prompt names IDEAS.md): fills the 3 pages with a color each and writes
//   ideas.json. 'ideas-fail' stops without them, 'ideas-wait' keeps going until it's stopped
//   ('ideas-wait-again' only the second time).
// "Fix this" (its prompt names FIX.md): puts a red box over seconds 2 to 4, scene 2 of the test video.
//   'fix-short' makes the video 2 seconds long.
//   'fix-spills' also puts a dot in the other scenes, 'fix-repairs' covers the whole video but puts it right in the look round.
// 'no-opus': says the plan doesn't have Opus, the way Claude Code does, and works with any other model.
// It never waits, so there is nothing to stop.
function workingClaudeScript(review: ReviewKind): string {
  const testScene = join(DESKTOP, 'src', 'main', 'render', 'test-scene')
  return `const fs = require('fs')
const path = require('path')
// The "is it installed, is it signed in" checks run outside a job folder: never write a scene there
if (!process.argv.includes('--model')) process.exit(1)
const model = process.argv[process.argv.indexOf('--model') + 1]
if (${JSON.stringify(review)} === 'no-opus' && model === 'opus') {
  fs.appendFileSync(path.join(__dirname, 'calls.txt'), 'no opus\\n')
  console.log(JSON.stringify({ type: 'result', is_error: true, result: "There's an issue with the selected model (opus). It may not exist or you may not have access to it." }))
  process.exit(1)
}
if (process.argv.join(' ').includes('IDEAS.md')) {
  fs.appendFileSync(path.join(__dirname, 'calls.txt'), 'ideas\\n')
  if (${JSON.stringify(review)} === 'ideas-fail') process.exit(1)
  if (${JSON.stringify(review)} === 'ideas-wait') { setTimeout(() => process.exit(1), 60000); return }
  if (${JSON.stringify(review)} === 'ideas-wait-again' && fs.existsSync('idea-4')) { setTimeout(() => process.exit(1), 60000); return }
  const pages = [...new Set(fs.readFileSync('IDEAS.md', 'utf8').match(/idea-\\d+/g))].slice(0, 3)
  for (const page of pages) fs.appendFileSync(path.join(page, 'index.html'), '<style>#stage { background: hsl(' + Number(page.slice(5)) * 55 + ' 80% 50%) }</style>')
  const ideas = pages.map((page) => ({ name: 'Idea ' + page.slice(5), idea: 'What happens in ' + page.slice(5) }))
  fs.writeFileSync('ideas.json', JSON.stringify(ideas))
  fs.writeFileSync('done.json', '{ "ok": true }')
  process.exit(0)
}
const page = path.join('scene', 'index.html')
const box = (from, to, place = 'inset:20%') => '<script id="fix">{ const old = window.seek, box = document.createElement("div"); box.style.cssText = "position:absolute;background:red;z-index:99;' + place + '"; document.body.append(box); window.seek = (t) => { old(t); box.style.display = t >= ' + from + ' && t < ' + to + ' ? "block" : "none" } }</script>'
const fixed = { ok: true, idea: 'Test blobs that sing', scenes: [0, 2, 4] }
if (process.argv.join(' ').includes('FIX.md')) {
  fs.appendFileSync(path.join(__dirname, 'calls.txt'), 'fix\\n')
  fs.appendFileSync(page, ${JSON.stringify(review)} === 'fix-short' ? '<script>window.WRENN.duration = 2</script>' : ${JSON.stringify(review)} === 'fix-spills' ? box(0, 99, 'left:300px;top:300px;width:16px;height:16px') : ${JSON.stringify(review)} === 'fix-repairs' ? box(0, 99) : box(2, 4))
  fs.writeFileSync('done.json', JSON.stringify({ ...fixed, scenes: [0, 2, 4, 5] }))
  process.exit(0)
}
if (fs.existsSync('FIX.md')) {
  const look = fs.readFileSync(path.join('review', 'LOOK.md'), 'utf8')
  fs.appendFileSync(path.join(__dirname, 'calls.txt'), (look.includes('Other parts changed too') ? 'look: other parts changed' : 'look') + '\\n')
  if (${JSON.stringify(review)} === 'fix-repairs') fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace(box(0, 99), box(2, 4)))
  // Like the real one sometimes does: no scenes the second time
  fs.writeFileSync('done.json', JSON.stringify({ ...fixed, scenes: undefined }))
  process.exit(0)
}
const reviewing = fs.existsSync('review')
const stills = reviewing ? fs.readdirSync('review').filter((n) => n.endsWith('.png')).length : 0
fs.appendFileSync(path.join(__dirname, 'calls.txt'), (reviewing ? 'review ' + stills : 'make') + '\\n')
if (!reviewing) {
  fs.cpSync(${JSON.stringify(testScene)}, 'scene', { recursive: true })
  if (fs.readFileSync('CLAUDE.md', 'utf8').includes('## Voiceover (scene/voice.json)')) {
    fs.writeFileSync(path.join('scene', 'voice.json'), JSON.stringify({ lines: [{ t: 0.5, text: 'First line.' }, { t: 2, text: 'Second line.' }] }))
  }
  if (fs.readFileSync('CLAUDE.md', 'utf8').includes('## Post caption (caption.json)')) {
    fs.writeFileSync('caption.json', JSON.stringify({
      tiktok: { caption: 'Made with Wrenn.', hashtags: ['#wrenn', 'made with wrenn'], firstComment: 'Free on GitHub.' },
      instagram: { caption: 'New video.', hashtags: ['#wrenn'], firstComment: 'Link in bio.' },
      x: { caption: 'Out now.', hashtags: ['#wrenn'], firstComment: 'Try it.' }
    }))
  }
  fs.writeFileSync('done.json', '{ "ok": true, "idea": "Test blobs that sing", "scenes": [0, 2, 4] }')
} else if (['review-ok', 'review-again', 'no-opus'].includes(${JSON.stringify(review)})) {
  fs.appendFileSync(path.join('scene', 'index.html'), '\\n<!-- checked -->\\n')
  fs.writeFileSync('done.json', JSON.stringify({ ok: true, serious: ${JSON.stringify(review)} === 'review-again' }))
} else if (${JSON.stringify(review)} === 'review-breaks') {
  fs.writeFileSync(path.join('scene', 'index.html'), '<script>throw new Error("half done")</script>')
  fs.writeFileSync('done.json', '{ "ok": true, "serious": true }')
} else {
  fs.rmSync(path.join('scene', 'index.html'))
  process.exit(1)
}
`
}

// What the working fake wrote to calls.txt, one entry per run
export function fakeClaudeCalls(dirs: TestDirs): string[] {
  const file = join(fakeClaudeFolder(dirs), 'calls.txt')
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n') : []
}

function makeFakeClaude(dirs: TestDirs, scriptText: string): string {
  const folder = fakeClaudeFolder(dirs)
  mkdirSync(folder, { recursive: true })
  const script = join(folder, 'fake-claude.js')
  writeFileSync(script, scriptText, 'utf8')
  // The full path to Node, so the fake works whatever the PATH says
  if (process.platform === 'win32') {
    writeFileSync(join(folder, 'claude.cmd'), `@"${process.execPath}" "${script}" %*\r\n`, 'utf8')
  } else {
    writeFileSync(join(folder, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, {
      encoding: 'utf8',
      mode: 0o755
    })
  }
  return folder
}

// Tells every fake Claude Code to stop, and waits (up to 5 seconds) until they have.
// Call it before closing the app: Cancel stops the fake too, but closing the app right
// after can leave it running, and then the close waits for it.
export async function stopFakeClaude(dirs: TestDirs): Promise<void> {
  const folder = fakeClaudeFolder(dirs)
  if (!existsSync(folder)) return
  writeFileSync(join(folder, 'stop'), '')
  // A fake that Cancel already stopped can't tidy up its pid file, so also check it's still running
  const running = (): boolean =>
    readdirSync(folder)
      .filter((name) => name.startsWith('pid-'))
      .some((name) => {
        try {
          process.kill(Number(name.slice(4)), 0)
          return true
        } catch {
          return false
        }
      })
  const until = Date.now() + 5000
  while (running() && Date.now() < until) await new Promise((r) => setTimeout(r, 100))
}

// Runs ffmpeg and returns what it printed. ffmpeg prints its info on stderr, so both are returned.
// allowFail: "ffmpeg -i file" with no output file exits with an error but still prints the info we want.
export function ffmpeg(args: string[], allowFail = false): string {
  if (!existsSync(FFMPEG)) throw new Error(`ffmpeg not found at ${FFMPEG}. Run npm install.`)
  const result = spawnSync(FFMPEG, ['-hide_banner', ...args], { encoding: 'utf8' })
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`
  if (result.status !== 0 && !allowFail) throw new Error(`ffmpeg failed:\n${output}`)
  return output
}

// A tiny 2 second silent MP4, made on the spot
export function makeVideo(file: string): string {
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'color=c=0x219ebc:s=320x320:d=2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', file])
  return file
}

// A file with a font's name. Wrenn only checks the name and copies the file, so the bytes don't matter.
export function makeFontFile(file: string): string {
  writeFileSync(file, 'not a real font')
  return file
}

// A tiny PNG picture, made on the spot
export function makePicture(file: string): string {
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'color=c=0xffb703:s=64x64', '-frames:v', '1', file])
  return file
}
