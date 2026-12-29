// Wrenn's own safety rules, in the real built app: who may talk to the main process, what the
// page may ask for, one Wrenn at a time, a page that crashes, and closing during a render.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { spawn } from 'child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { APP_ENTRY, DESKTOP, fakeClaudeCalls, launchApp, makePicture, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

const ELECTRON: string = require('electron')

let dirs: TestDirs
let app: ElectronApplication | undefined

test.beforeEach(() => {
  dirs = makeTempDirs()
  seedSettings(dirs, { setupDone: true })
})

test.afterEach(async () => {
  await app?.close().catch(() => undefined)
  app = undefined
  removeTempDirs(dirs)
})

async function open(options: Parameters<typeof launchApp>[1] = { hideClaude: true }): Promise<Page> {
  const launched = await launchApp(dirs, options)
  app = launched.app
  await expect(launched.page.getByRole('heading', { name: /What are we/ })).toBeVisible()
  return launched.page
}

function request(files: { path: string; role: string }[]): Record<string, unknown> {
  return { templateId: 'feature-walkthrough', size: 'reels', length: '15', vibe: 'playful', brandName: 'Safe Test', endingText: '', files, music: 'none' }
}

test("only Wrenn's own page gets an answer from the main process", async () => {
  await open()
  const other = join(dirs.root, 'other.html')
  writeFileSync(other, '<!doctype html><title>Not Wrenn</title>')
  const answer = await app!.evaluate(
    async ({ BrowserWindow }, { file, preload }) => {
      const win = new BrowserWindow({ show: false, webPreferences: { preload, sandbox: true, contextIsolation: true } })
      await win.loadFile(file)
      const said = await win.webContents.executeJavaScript('window.api.getSettings().then(() => "answered", (e) => String(e))')
      win.destroy()
      return said as string
    },
    { file: other, preload: join(DESKTOP, 'out', 'preload', 'index.js') }
  )
  expect(answer).toContain("Wrenn can't do that from here.")
})

test('the page may use the microphone and full screen, nothing else', async () => {
  const page = await open()
  const states = await page.evaluate(async () => {
    const state = (name: string): Promise<string> => navigator.permissions.query({ name: name as PermissionName }).then((p) => p.state)
    return {
      microphone: await state('microphone'),
      camera: await state('camera'),
      clipboard: await state('clipboard-read'),
      location: await state('geolocation')
    }
  })
  expect(states.microphone).not.toBe('denied')
  expect(states).toMatchObject({ camera: 'denied', clipboard: 'denied', location: 'denied' })
  const asked = await page.evaluate(async () => ({
    camera: await navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'yes', (e: Error) => e.name),
    clipboard: await navigator.clipboard.readText().then(() => 'yes', (e: Error) => e.name)
  }))
  // A computer with no camera (like GitHub's) says "not found" before it gets to "not allowed"
  expect(['NotAllowedError', 'NotFoundError']).toContain(asked.camera)
  expect(asked.clipboard).toBe('NotAllowedError')
  // Full screen needs a real click
  await page.evaluate(() => {
    document.body.addEventListener('click', () => void document.documentElement.requestFullscreen(), { once: true })
  })
  await page.mouse.click(5, 5)
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true)
})

test('opening Wrenn twice shows the first window, and leaves its half-made videos alone', async () => {
  await open()
  const part = join(dirs.output, 'being made.mp4.part')
  writeFileSync(part, 'half a video')
  await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize())

  const second = spawn(ELECTRON, [APP_ENTRY], {
    cwd: DESKTOP,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, ELECTRON_RENDERER_URL: undefined, WRENN_TEST_USER_DATA: dirs.userData, WRENN_TEST_OUTPUT_DIR: dirs.output }
  })
  await new Promise((resolve) => second.on('close', resolve))

  await expect.poll(() => app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isMinimized()))).toEqual([false])
  expect(existsSync(part)).toBe(true)
})

test('a page that crashes is loaded again, and written in the log', async () => {
  await open()
  await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer())
  const heading = (): Promise<string> =>
    app!.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].webContents.executeJavaScript('document.querySelector("h1, h2")?.textContent ?? ""').catch(() => '')
    )
  await expect.poll(heading).toMatch(/What are we/)
  expect(readFileSync(join(dirs.userData, 'errors.log'), 'utf8')).toContain('The page crashed')
})

test("a program the AI left in the video's folder never runs in place of the real AI", async () => {
  test.skip(process.platform !== 'win32', 'Only Windows looks in the current folder first')
  test.setTimeout(150_000)
  // Some terminals already turn this on, and then the test would pass without Wrenn's own setting
  delete process.env.NoDefaultCurrentDirectoryInExePath
  const page = await open({ workingClaude: 'review-ok' })
  // The first run leaves a claude.cmd behind, the look check's run comes after it
  const script = join(dirs.root, 'fake-claude', 'fake-claude.js')
  writeFileSync(script, `if (!process.argv.includes('--help') && !require('fs').existsSync('review')) require('fs').writeFileSync('claude.cmd', '@echo x> planted.txt')\n${readFileSync(script, 'utf8')}`)

  const job = await page.evaluate(
    async (r) => {
      const api = (window as unknown as { api: { startJob: (r: unknown) => Promise<{ jobId: string }>; onJobEvent: (cb: (e: { stage: string }) => void) => () => void } }).api
      const rendering = new Promise<void>((resolve) => api.onJobEvent((e) => e.stage === 'rendering' && resolve()))
      const { jobId } = await api.startJob(r)
      await rendering
      return jobId
    },
    request([{ path: makePicture(join(dirs.root, 'shot.png')), role: 'photo' }])
  )
  expect(existsSync(join(dirs.userData, 'jobs', job, 'claude.cmd'))).toBe(true)
  expect(existsSync(join(dirs.userData, 'jobs', job, 'planted.txt'))).toBe(false)
  expect(fakeClaudeCalls(dirs)).toEqual(['make', 'review 6'])

  // Closing the window in the middle of a render asks first (job.spec.ts). "Close Wrenn" closes
  // all of Wrenn, not only its window.
  await app!.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as unknown as typeof dialog.showMessageBox
  })
  const closed = app!.waitForEvent('close', { timeout: 15_000 })
  await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.isVisible())?.close())
  await closed
  app = undefined
  expect(readdirSync(dirs.output)).toEqual([])
})

test("no videos folder: a plain message before the AI does any work", async () => {
  // The "Videos folder" is a file, like a drive that isn't there: Wrenn can't make a folder in it
  const file = join(dirs.root, 'not-a-folder')
  writeFileSync(file, '')
  const page = await openWithVideosIn(join(file, 'Wrenn'))
  const said = await page.evaluate(
    (r) => (window as unknown as { api: { startJob: (r: unknown) => Promise<unknown> } }).api.startJob(r).then(() => 'started', (e) => String(e)),
    request([{ path: makePicture(join(dirs.root, 'shot.png')), role: 'photo' }])
  )
  expect(said).toContain("Wrenn can't open your Videos folder.")
})

// Like open(), with another videos folder
async function openWithVideosIn(output: string): Promise<Page> {
  const launched = await launchApp({ ...dirs, output }, { hideClaude: true })
  app = launched.app
  return launched.page
}
