// The look check, end to end, with a fake Claude Code that "makes" a video (workingClaude in
// helpers.ts). It copies a small test scene and writes done.json, so Wrenn really takes the
// stills, runs the review, renders and saves the MP4. Nothing is sent to Claude, no tokens.
// Slow: each test renders a 5 second video.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { fakeClaudeCalls, launchApp, makePicture, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication | undefined

test.afterEach(async () => {
  await app?.close()
  app = undefined
  removeTempDirs(dirs)
})

type JobEvent = { jobId: string; stage: string; message?: string; lookCheck?: boolean }

async function start(review: 'review-ok' | 'review-fails', settings: Record<string, unknown>): Promise<Page> {
  dirs = makeTempDirs()
  seedSettings(dirs, { setupDone: true, ...settings })
  const launched = await launchApp(dirs, { workingClaude: review })
  app = launched.app
  await expect(launched.page.getByRole('heading', { name: /What are we/ })).toBeVisible()
  return launched.page
}

// Starts a job through the bridge and waits until it's done or failed. Returns every event.
async function makeVideo(page: Page): Promise<JobEvent[]> {
  const picture = makePicture(join(dirs.root, 'screenshot.png'))
  const req = {
    templateId: 'feature-walkthrough',
    size: 'reels',
    length: '15',
    vibe: 'playful',
    brandName: 'Look Test',
    endingText: '',
    files: [{ path: picture, role: 'photo' }],
    music: 'none'
  }
  return page.evaluate(async (r) => {
    const api = (
      window as unknown as {
        api: {
          startJob: (r: unknown) => Promise<{ jobId: string }>
          onJobEvent: (cb: (e: JobEvent) => void) => () => void
        }
      }
    ).api
    const events: JobEvent[] = []
    const ended = new Promise<void>((resolve) => {
      const stop = api.onJobEvent((e) => {
        events.push(e)
        if (e.stage === 'done' || e.stage === 'failed') {
          stop()
          resolve()
        }
      })
    })
    await api.startJob(r)
    await ended
    return events
  }, req)
}

function jobDir(): string {
  const jobs = join(dirs.userData, 'jobs')
  return join(jobs, readdirSync(jobs)[0])
}

function videos(): string[] {
  return readdirSync(dirs.output).filter((name) => name.endsWith('.mp4'))
}

test('look check on: the AI runs twice, looks at 6 stills, and the checked video comes out', async () => {
  test.setTimeout(150_000)
  const page = await start('review-ok', {})
  const events = await makeVideo(page)

  expect(events.at(-1)?.stage).toBe('done')
  expect(fakeClaudeCalls(dirs)).toEqual(['make', 'review 6'])
  // The new step shows between building and rendering, with its own text
  const stages = events.map((e) => e.stage)
  expect(stages).toContain('checking-look')
  expect(stages.indexOf('checking-look')).toBeLessThan(stages.indexOf('rendering'))
  expect(events.find((e) => e.stage === 'checking-look')?.message).toBe('Checking how it looks')
  expect(events.every((e) => e.lookCheck === true)).toBe(true)
  // The review's change is what got rendered
  expect(readFileSync(join(jobDir(), 'scene', 'index.html'), 'utf8')).toContain('<!-- checked -->')
  expect(videos()).toHaveLength(1)
})

test('look check on, but the review breaks the scene and stops: the first version still comes out', async () => {
  test.setTimeout(150_000)
  const page = await start('review-fails', {})
  const events = await makeVideo(page)

  expect(fakeClaudeCalls(dirs)).toEqual(['make', 'review 6'])
  expect(events.at(-1)?.stage).toBe('done')
  // The scene was put back the way the first run left it
  expect(existsSync(join(jobDir(), 'scene', 'index.html'))).toBe(true)
  expect(videos()).toHaveLength(1)
})

test('look check off: the AI runs once, no stills, straight to rendering', async () => {
  test.setTimeout(150_000)
  const page = await start('review-ok', { lookCheck: false })
  const events = await makeVideo(page)

  expect(events.at(-1)?.stage).toBe('done')
  expect(fakeClaudeCalls(dirs)).toEqual(['make'])
  expect(events.map((e) => e.stage)).not.toContain('checking-look')
  expect(existsSync(join(jobDir(), 'review'))).toBe(false)
  expect(videos()).toHaveLength(1)
})

test('Cancel during the look check stops the job: no review run, no video', async () => {
  test.setTimeout(90_000)
  const page = await start('review-ok', {})
  const picture = makePicture(join(dirs.root, 'screenshot.png'))
  const req = {
    templateId: 'feature-walkthrough',
    size: 'reels',
    length: '15',
    vibe: 'playful',
    brandName: 'Look Test',
    endingText: '',
    files: [{ path: picture, role: 'photo' }],
    music: 'none'
  }
  const stages = await page.evaluate(async (r) => {
    const api = (
      window as unknown as {
        api: {
          startJob: (r: unknown) => Promise<{ jobId: string }>
          cancelJob: (id: string) => Promise<void>
          onJobEvent: (cb: (e: JobEvent) => void) => () => void
        }
      }
    ).api
    const seen: string[] = []
    let jobId = ''
    const checking = new Promise<void>((resolve) => {
      api.onJobEvent((e) => {
        seen.push(e.stage)
        if (e.stage === 'checking-look') resolve()
      })
    })
    ;({ jobId } = await api.startJob(r))
    await checking
    await api.cancelJob(jobId)
    // Give anything that was still running time to (wrongly) carry on
    await new Promise((resolve) => setTimeout(resolve, 8000))
    return seen
  }, req)

  expect(stages).toContain('cancelled')
  expect(stages).not.toContain('rendering')
  expect(stages).not.toContain('done')
  expect(fakeClaudeCalls(dirs)).toEqual(['make'])
  expect(videos()).toHaveLength(0)
})

test('the progress screen shows "Checking how it looks" between building and putting it together', async () => {
  test.setTimeout(90_000)
  const page = await start('review-ok', {})
  const picture = makePicture(join(dirs.root, 'screenshot.png'))
  await page.getByRole('button', { name: /Make from a template/ }).click()
  await page.getByRole('button', { name: /Feature walkthrough/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Brand name').fill('Look Test')
  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles(picture)
  await page.getByRole('button', { name: 'Make my video' }).click()

  await expect(page.getByRole('progressbar', { name: 'Making your video' })).toBeVisible()
  // Its own step on the list, and screen readers hear it when it starts
  await expect(page.getByText('Checking how it looks', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Checking how it looks', { timeout: 30_000 })
  await expect(page.getByRole('status')).toHaveText('Putting your video together', { timeout: 30_000 })
})
