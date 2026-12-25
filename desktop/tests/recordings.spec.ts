// Screen recordings on the template path. An iPhone's .mov (HEVC) can show as a black box in the
// video, so Wrenn makes an H.264 MP4 of it before the AI starts. A FAKE Claude Code is used, so
// no tokens are spent.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { ffmpeg, launchApp, makeTempDirs, makeVideo, removeTempDirs, seedSettings, stopFakeClaude, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  dirs = makeTempDirs()
  seedSettings(dirs, { setupDone: true, lookCheck: false })
  ;({ app, page } = await launchApp(dirs, { fakeClaude: true }))
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()
})

test.afterEach(async () => {
  await stopFakeClaude(dirs)
  await app.close()
  removeTempDirs(dirs)
})

type JobEvent = { jobId: string; stage: string; message?: string; preparing?: boolean }

// An HEVC .mov like the ones iPhones save
function makeIphoneMov(name: string, seconds = 2): string {
  const file = join(dirs.root, name)
  ffmpeg([
    '-y', '-f', 'lavfi', '-i', `testsrc=s=320x568:r=30:d=${seconds}`, '-c:v', 'libx265', '-preset', 'ultrafast',
    '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1', '-x265-params', 'log-level=error', file
  ])
  return file
}

// Starts a job and collects its events until one matches "until" (or it fails), then cancels it
function runUntil(recordings: string[], until: string): Promise<{ jobId: string; events: JobEvent[] }> {
  const request = {
    templateId: 'feature-walkthrough',
    size: 'reels',
    length: '15',
    vibe: 'clean',
    brandName: 'Test Brand',
    endingText: '',
    files: recordings.map((path) => ({ path, role: 'recording' })),
    music: 'none'
  }
  return page.evaluate(
    async ({ r, until }) => {
      const api = (
        window as unknown as {
          api: {
            startJob: (r: unknown) => Promise<{ jobId: string }>
            cancelJob: (id: string) => Promise<void>
            onJobEvent: (cb: (e: JobEvent) => void) => () => void
          }
        }
      ).api
      const events: JobEvent[] = []
      const reached = new Promise<void>((resolve) => {
        const stop = api.onJobEvent((e) => {
          events.push(e)
          if (e.stage === until || e.stage === 'failed') {
            stop()
            resolve()
          }
        })
      })
      const { jobId } = await api.startJob(r)
      await reached
      await api.cancelJob(jobId)
      return { jobId, events }
    },
    { r: request, until }
  )
}

test('an iPhone .mov becomes an H.264 MP4 before the AI starts, other recordings stay as they are', async () => {
  const mov = makeIphoneMov('IMG_0001.mov')
  // Already has the name the converted file would get
  const mp4 = makeVideo(join(dirs.root, 'IMG_0001.mp4'))
  const webm = join(dirs.root, 'browser.webm')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=320x240:d=1:r=10', '-c:v', 'libvpx', webm])

  const { jobId, events } = await runUntil([mov, mp4, webm], 'waiting-for-claude')
  expect(events[0].stage).toBe('preparing-files')
  expect(events[0].message).toContain('IMG_0001.mov')
  expect(events.at(-1)?.stage).toBe('waiting-for-claude')
  // The screen keeps showing the step (as done) after it's finished
  expect(events.at(-1)?.preparing).toBe(true)

  const assets = join(dirs.userData, 'jobs', jobId, 'assets')
  expect(readdirSync(assets).sort()).toEqual(['IMG_0001 (2).mp4', 'IMG_0001.mp4', 'browser.webm'])
  expect(ffmpeg(['-i', join(assets, 'IMG_0001 (2).mp4')], true)).toMatch(/Video: h264 .*yuv420p\(tv, bt709/)
  expect(readFileSync(join(assets, 'IMG_0001.mp4')).equals(readFileSync(mp4))).toBe(true)
  expect(readFileSync(join(assets, 'browser.webm')).equals(readFileSync(webm))).toBe(true)
})

test('recordings that already play skip the step', async () => {
  const { events } = await runUntil([makeVideo(join(dirs.root, 'ok.mp4'))], 'waiting-for-claude')
  expect(events.map((e) => e.stage)).not.toContain('preparing-files')
  expect(events.at(-1)?.preparing).toBe(false)
})

test('a recording Wrenn cannot read gets a plain message and leaves no job folder', async () => {
  const broken = join(dirs.root, 'broken.mov')
  writeFileSync(broken, 'not a video')
  const { events } = await runUntil([broken], 'waiting-for-claude')
  expect(events.at(-1)?.stage).toBe('failed')
  expect(events.at(-1)?.message).toBe('Wrenn couldn\'t read "broken.mov". Try another recording.')
  await expect.poll(() => readdirSync(join(dirs.userData, 'jobs'))).toEqual([])
})

test('Cancel while a recording is being converted: the AI never starts', async () => {
  const { events } = await runUntil([makeIphoneMov('long.mov', 60)], 'preparing-files')
  expect(events.at(-1)?.stage).toBe('preparing-files')
  // Time enough for a job that ignored the cancel to go on to the AI
  await page.waitForTimeout(3000)
  const fake = join(dirs.root, 'fake-claude')
  expect(existsSync(fake) ? readdirSync(fake).filter((n) => n.startsWith('pid-')) : []).toEqual([])
})

test('a recording added for another template is left out', async () => {
  const broken = join(dirs.root, 'broken.mov')
  writeFileSync(broken, 'not a video')
  await page.getByRole('button', { name: /Make from a template/ }).click()
  await page.getByRole('button', { name: /Feature walkthrough/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.locator('input[type="file"][accept="video/*"]').setInputFiles(broken)
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('heading', { name: 'How should it look?' })).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  // This one has no recordings box, so there is no way to take the file out here
  await page.getByRole('button', { name: /Moving words/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Brand name').fill('Test Brand')
  await page.getByLabel('Your words').fill('Stop guessing. Start tracking.')
  await page.getByRole('button', { name: 'Make my video' }).click()
  await expect(page.getByText('Getting started...')).toBeVisible()
  const jobs = join(dirs.userData, 'jobs')
  expect(readdirSync(join(jobs, readdirSync(jobs)[0], 'assets'))).not.toContain('broken.mov')
})

test('the screen shows "Getting your files ready"', async () => {
  const mov = makeIphoneMov('IMG_0002.mov')
  await page.getByRole('button', { name: /Make from a template/ }).click()
  await page.getByRole('button', { name: /Feature walkthrough/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.locator('input[type="file"][accept="video/*"]').setInputFiles(mov)
  await page.getByLabel('Brand name').fill('Test Brand')
  await page.getByRole('button', { name: 'Make my video' }).click()
  await expect(page.getByText('Getting your files ready', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Getting started...')).toBeVisible()
  await expect(page.getByText('Getting your files ready', { exact: true })).toBeVisible()
})
