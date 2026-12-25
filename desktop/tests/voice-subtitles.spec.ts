// Subtitles of the voiceover on any template ("Add subtitles" under Voiceover).
// The fake Claude Code "makes" the video, and a stand-in speech model means no download:
// a silent voiceover never loads it, so the job ends with a note instead of subtitles.
// The burn itself is tested in subtitles.spec.ts, the real model in talk-job.spec.ts.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdirSync, readdirSync, readFileSync, truncateSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { CHECKED_FILE_NAME, MODEL_FILES, MODEL_ID, MODEL_LABEL } from '../src/main/subtitles/model'
import { ffmpeg, launchApp, makePicture, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication | undefined

test.beforeEach(() => {
  dirs = makeTempDirs()
})

test.afterEach(async () => {
  await app?.close()
  app = undefined
  removeTempDirs(dirs)
})

type JobEvent = { jobId: string; stage: string; message?: string }

async function open(): Promise<Page> {
  seedSettings(dirs, { setupDone: true, lookCheck: false })
  // A stand-in speech model: the right sizes and marked as checked, but empty
  const models = join(dirs.root, 'models')
  for (const f of MODEL_FILES) {
    const file = join(models, MODEL_ID, ...f.name.split('/'))
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, '')
    truncateSync(file, f.bytes)
  }
  writeFileSync(join(models, MODEL_ID, CHECKED_FILE_NAME), MODEL_LABEL + '\n')
  const before = process.env.WRENN_TEST_MODELS_DIR
  process.env.WRENN_TEST_MODELS_DIR = models
  try {
    const launched = await launchApp(dirs, { workingClaude: 'review-ok' })
    app = launched.app
    await expect(launched.page.getByRole('heading', { name: /What are we/ })).toBeVisible()
    return launched.page
  } finally {
    if (before === undefined) delete process.env.WRENN_TEST_MODELS_DIR
    else process.env.WRENN_TEST_MODELS_DIR = before
  }
}

async function makeVideo(page: Page, changes: Record<string, unknown>): Promise<JobEvent[]> {
  const picture = makePicture(join(dirs.root, 'screenshot.png'))
  const req = {
    templateId: 'feature-walkthrough',
    size: 'reels',
    length: '15',
    vibe: 'playful',
    brandName: 'Subtitle Test',
    endingText: '',
    files: [{ path: picture, role: 'photo' }],
    music: 'none',
    ...changes
  }
  return page.evaluate(async (r) => {
    const api = (
      window as unknown as {
        api: { startJob: (r: unknown) => Promise<{ jobId: string }>; onJobEvent: (cb: (e: JobEvent) => void) => () => void }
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

test('own voiceover with subtitles: the AI keeps the band free, then Wrenn writes the voice down', async () => {
  test.setTimeout(150_000)
  const page = await open()
  const voice = join(dirs.root, 'quiet voice.wav')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '4', voice])

  const events = await makeVideo(page, { voice: 'own', voiceFile: voice, voiceSubtitles: true })
  expect(events.at(-1)?.stage, events.at(-1)?.message).toBe('done')
  expect(events.map((e) => e.stage)).toContain('adding-subtitles')
  // Silent: nothing to write, and the video still comes out
  expect(events.at(-1)?.message).toContain("didn't hear any words")

  const dir = jobDir()
  const brief = JSON.parse(readFileSync(join(dir, 'brief.json'), 'utf8'))
  expect(brief.subtitles.position).toBe('low')
  expect(brief.subtitles.band.bottom).toBeGreaterThan(brief.subtitles.band.top)
  expect(readFileSync(join(dir, 'CLAUDE.md'), 'utf8')).toContain('## Subtitles of the voiceover')
  expect(readFileSync(join(dir, 'AGENTS.md'), 'utf8')).toContain('## Subtitles of the voiceover')
})

test('subtitles off, or no voiceover: no band, no subtitle step', async () => {
  test.setTimeout(150_000)
  const page = await open()
  const events = await makeVideo(page, { voice: 'none', voiceSubtitles: true })
  expect(events.at(-1)?.stage, events.at(-1)?.message).toBe('done')
  expect(events.map((e) => e.stage)).not.toContain('adding-subtitles')
  const brief = JSON.parse(readFileSync(join(jobDir(), 'brief.json'), 'utf8'))
  expect(brief.subtitles).toBeUndefined()
})

test('the Add subtitles switch shows under a voiceover, on to start with', async () => {
  const page = await open()
  await page.getByRole('button', { name: /Make from a template/ }).click()
  await page.getByRole('button', { name: /Feature walkthrough/ }).click()
  // Wait for the step to open: a click while it still moves in can miss the card
  await expect(page.getByRole('heading', { name: 'How should it look?' })).toBeVisible()
  await expect(page.getByRole('switch', { name: 'Add subtitles' })).toHaveCount(0)
  await page.locator('label').filter({ hasText: 'Your own voice' }).click()
  await expect(page.getByRole('switch', { name: 'Add subtitles' })).toHaveAttribute('aria-checked', 'true')
})
