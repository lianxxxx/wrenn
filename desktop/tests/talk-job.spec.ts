// "Talk + subtitles": the template card, the checks on the talk file, and (with the speech model
// on disk) the whole start of a job: the talk is written down into transcript.json and
// brief.json before the AI starts. A FAKE Claude Code is used, so no tokens are spent.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, truncateSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { CHECKED_FILE_NAME, MODEL_FILES, MODEL_ID, MODEL_LABEL } from '../src/main/subtitles/model'
import { ffmpeg, launchApp, makeTempDirs, removeTempDirs, seedSettings, stopFakeClaude, type TestDirs } from './helpers'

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

type JobEvent = { jobId: string; stage: string; message?: string; talk?: boolean }

const request = {
  templateId: 'talk-subtitles',
  size: 'reels',
  length: '30',
  vibe: 'clean',
  brandName: 'Test Brand',
  endingText: '',
  files: [],
  music: 'none'
}

// Starts a job and collects its events until one matches "until" (or it fails), then cancels it
function runUntil(req: Record<string, unknown>, until: string): Promise<{ jobId?: string; events: JobEvent[]; error?: string }> {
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
      let jobId: string | undefined
      const reached = new Promise<void>((resolve) => {
        const stop = api.onJobEvent((e) => {
          events.push(e)
          if (e.stage === until || e.stage === 'failed') {
            stop()
            resolve()
          }
        })
      })
      try {
        jobId = (await api.startJob(r)).jobId
      } catch (error) {
        return { events, error: String(error) }
      }
      await reached
      await api.cancelJob(jobId)
      return { jobId, events }
    },
    { r: req, until }
  )
}

test('the card shows, and the talk step asks for a video or a voice recording', async () => {
  await page.getByRole('button', { name: /Make from a template/ }).click()
  await page.getByRole('button', { name: /Talk \+ subtitles/ }).click()
  await expect(page.getByRole('heading', { name: 'How should it look?' })).toBeVisible()
  // The talk is the voice: no voiceover choice, and the length is the most it can be
  await expect(page.getByText('Voiceover')).toHaveCount(0)
  await expect(page.getByText('Your video is as long as your talk.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()

  await expect(page.getByText('Your talk', { exact: true })).toBeVisible()
  // Subtitles are always on here: no switch, the choices show right away
  await expect(page.getByRole('switch', { name: 'Add subtitles' })).toHaveCount(0)
  await expect(page.getByRole('radio', { name: /Plain/ })).toBeChecked()
  await expect(page.getByRole('switch', { name: 'Add a little motion' })).toHaveAttribute('aria-checked', 'false')
  await page.getByLabel('Brand name').fill('Test Brand')
  await expect(page.getByRole('button', { name: 'Make my video' })).toBeDisabled()
  await expect(page.getByText('Add your talk.')).toBeVisible()
})

test('a talk job needs a talk file Wrenn can use', async () => {
  const none = await runUntil(request, 'listening')
  expect(none.error).toContain('Add a video of you talking, or a voice recording.')

  const picture = join(dirs.root, 'not-a-talk.png')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x64', '-frames:v', '1', picture])
  const wrong = await runUntil({ ...request, talkFile: picture }, 'listening')
  expect(wrong.error).toContain("isn't a video or recording Wrenn can use")
})

test('a talk file in a network folder gets a plain message', async () => {
  const run = await runUntil({ ...request, talkFile: '\\\\server\\share\\me talking.mp4' }, 'listening')
  expect(run.error).toContain('network folder')
  expect(existsSync(join(dirs.userData, 'jobs')) ? readdirSync(join(dirs.userData, 'jobs')) : []).toEqual([])
})

test('a talk that fails to be written down leaves no job folder behind', async () => {
  // A stand-in speech model: the right sizes and marked as checked, but empty. A silent talk
  // never loads it, so the job fails at "no talk heard" without any download.
  const models = join(dirs.root, 'models')
  for (const f of MODEL_FILES) {
    const file = join(models, MODEL_ID, ...f.name.split('/'))
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, '')
    truncateSync(file, f.bytes)
  }
  writeFileSync(join(models, MODEL_ID, CHECKED_FILE_NAME), MODEL_LABEL + '\n')
  await stopFakeClaude(dirs)
  await app.close()
  const before = process.env.WRENN_TEST_MODELS_DIR
  process.env.WRENN_TEST_MODELS_DIR = models
  try {
    ;({ app, page } = await launchApp(dirs, { fakeClaude: true }))
  } finally {
    if (before === undefined) delete process.env.WRENN_TEST_MODELS_DIR
    else process.env.WRENN_TEST_MODELS_DIR = before
  }
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()

  const quiet = join(dirs.root, 'quiet.wav')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '3', quiet])
  const run = await runUntil({ ...request, talkFile: quiet }, 'waiting-for-claude')
  expect(run.events.at(-1)?.stage).toBe('failed')
  expect(run.events.at(-1)?.message).toContain("couldn't hear any talk")
  const jobs = join(dirs.userData, 'jobs')
  await expect.poll(() => readdirSync(jobs)).toEqual([])
})

test('the talk is written down before the AI starts: transcript.json and the brief', async () => {
  test.skip(!process.env.WRENN_TEST_MODELS_DIR || process.platform !== 'win32', 'Set WRENN_TEST_MODELS_DIR to a folder with the speech model (Windows only)')
  test.slow()
  const wav = join(dirs.root, 'talk.wav')
  execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${wav}'); $s.Speak('Hi there. Today I will show you how it works.'); $s.Dispose()`
  ])
  const video = join(dirs.root, 'me talking.mp4')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'color=c=0x204060:s=720x1280:r=30', '-i', wav, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', video])

  const run = await runUntil({ ...request, talkFile: video, motion: true, subtitles: { on: false, style: 'box', color: '#219ebc', position: 'middle' } }, 'waiting-for-claude')
  expect(run.error).toBeUndefined()
  const stages = run.events.map((e) => e.stage)
  expect(stages[0]).toBe('listening')
  expect(stages).toContain('waiting-for-claude')
  expect(run.events.every((e) => e.talk === true)).toBe(true)

  const dir = join(dirs.userData, 'jobs', run.jobId!)
  const transcript = JSON.parse(readFileSync(join(dir, 'transcript.json'), 'utf8'))
  expect(transcript.language).toBe('en')
  const said = transcript.words.map((w: { text: string }) => w.text.toLowerCase()).join(' ')
  expect(said).toContain('today')
  expect(transcript.lines.length).toBeGreaterThanOrEqual(2)

  const brief = JSON.parse(readFileSync(join(dir, 'brief.json'), 'utf8'))
  expect(brief.talk).toEqual({ kind: 'video', file: 'assets/talk.mp4', seconds: transcript.seconds })
  expect(brief.talk.seconds).toBeGreaterThan(2)
  expect(brief.talk.seconds).toBeLessThan(6)
  expect(brief.motion).toBe(true)
  expect(brief.subtitles.position).toBe('middle')
  expect(brief.subtitles.band.top).toBeLessThan(brief.subtitles.band.bottom)
  // The template's own instructions, and the copy for Codex
  expect(readFileSync(join(dir, 'CLAUDE.md'), 'utf8')).toContain('Talk + subtitles')
  expect(readFileSync(join(dir, 'AGENTS.md'), 'utf8')).toContain('transcript.json')
})

test('a talk job end to end: rendered, subtitles burned in, the talk is the sound', async () => {
  test.skip(!process.env.WRENN_TEST_MODELS_DIR || process.platform !== 'win32', 'Set WRENN_TEST_MODELS_DIR to a folder with the speech model (Windows only)')
  test.slow()
  // This test needs the fake that "makes" a video (it copies Wrenn's test scene)
  await stopFakeClaude(dirs)
  await app.close()
  ;({ app, page } = await launchApp(dirs, { workingClaude: 'review-ok' }))
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()

  const wav = join(dirs.root, 'talk.wav')
  execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${wav}'); $s.Speak('Hi there. This is my app.'); $s.Dispose()`
  ])

  const result = await page.evaluate(async (r) => {
    const api = (
      window as unknown as {
        api: {
          startJob: (r: unknown) => Promise<{ jobId: string }>
          onJobEvent: (cb: (e: JobEvent & { video?: { filePath: string } }) => void) => () => void
        }
      }
    ).api
    const stages: string[] = []
    const end = new Promise<{ stage: string; message?: string; filePath?: string }>((resolve) => {
      const stop = api.onJobEvent((e) => {
        if (!stages.includes(e.stage)) stages.push(e.stage)
        if (e.stage === 'done' || e.stage === 'failed') {
          stop()
          resolve({ stage: e.stage, message: e.message, filePath: e.video?.filePath })
        }
      })
    })
    const { jobId } = await api.startJob(r)
    return { jobId, stages, ...(await end) }
  }, { ...request, talkFile: wav })

  expect(result.stage, result.message).toBe('done')
  // No note: the subtitles and the sound both went in
  expect(result.message).toBeUndefined()
  expect(result.stages).toEqual(expect.arrayContaining(['listening', 'waiting-for-claude', 'rendering', 'adding-subtitles', 'adding-sound']))
  const dir = join(dirs.userData, 'jobs', result.jobId)
  expect(readFileSync(join(dir, 'subtitles.ass'), 'utf8')).toContain('Dialogue:')
  // A voice-only talk goes to voice/, not assets/
  expect(JSON.parse(readFileSync(join(dir, 'brief.json'), 'utf8')).talk.kind).toBe('audio')
  const log = ffmpeg(['-i', result.filePath!], true)
  expect(log).toMatch(/Audio: aac/)
})
