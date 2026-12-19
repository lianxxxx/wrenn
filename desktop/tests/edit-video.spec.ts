// Edit my video, for real: makes a short test video with ffmpeg (a test picture and a tone
// with a quiet gap in the middle), edits it through the same bridge the screens use
// (window.api), and checks the MP4 Wrenn saves. Slow-ish: the edit takes a few seconds.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import { ffmpeg, launchApp, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  dirs = makeTempDirs()
  seedSettings(dirs, { setupDone: true })
  ;({ app, page } = await launchApp(dirs, { hideClaude: true }))
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()
})

test.afterEach(async () => {
  await app.close()
  removeTempDirs(dirs)
})

// A landscape test video: a moving test picture and a 440 Hz tone that goes quiet from 2 s to 4 s
function makeTalkingVideo(file: string, seconds = 6): string {
  ffmpeg([
    '-y',
    '-f', 'lavfi', '-i', `testsrc=s=640x360:d=${seconds}:r=30`,
    '-f', 'lavfi', '-i', `sine=f=440:d=${seconds},volume=enable='between(t,2,4)':volume=0`,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest',
    file
  ])
  return file
}

function info(file: string): string {
  return ffmpeg(['-i', file], true)
}

function seconds(log: string): number {
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(log)
  expect(m, 'no Duration in ffmpeg output').not.toBeNull()
  return Number(m![1]) * 3600 + Number(m![2]) * 60 + Number(m![3])
}

type Result = { stage: string; message?: string; video?: { filePath: string; kind: string; size: string } }

// Starts an edit and waits for it to finish, fail or stop. stopAt: cancel when this step starts.
function runEdit(p: Page, request: Record<string, unknown>, stopAt?: string): Promise<Result> {
  return p.evaluate(
    ({ request, stopAt }) =>
      new Promise<Result>((resolve) => {
        const stop = window.api.onEditEvent((event) => {
          if (stopAt && event.step === stopAt && event.stage === 'working') window.api.cancelEdit(event.jobId)
          if (event.stage !== 'working') {
            stop()
            resolve({ stage: event.stage, message: event.message, video: event.video })
          }
        })
        window.api
          // Bad requests on purpose in some tests, so not the strict type
          .startEdit(request as unknown as Parameters<typeof window.api.startEdit>[0])
          .catch((error) => {
            stop()
            resolve({ stage: 'refused', message: String(error) })
          })
      }),
    { request, stopAt }
  )
}

const base = {
  cutPauses: true,
  cleanAudio: true,
  music: 'wrenn',
  vibe: 'calm',
  keepOriginalSound: true,
  look: 'warm',
  size: 'reels'
}

test('reads a video: length, size, sound and a still for each look', async () => {
  const video = makeTalkingVideo(join(dirs.root, 'talk.mp4'))
  const probe = await page.evaluate((v) => window.api.probeEdit(v), video)
  expect(probe.duration).toBeCloseTo(6, 0)
  expect(probe.width).toBe(640)
  expect(probe.height).toBe(360)
  expect(probe.hasAudio).toBe(true)
  expect(probe.looks.map((l) => l.id)).toEqual(['none', 'natural', 'warm', 'cool', 'punchy', 'film', 'bw'])
  for (const look of probe.looks) expect(look.still).toMatch(/^data:image\/jpeg;base64,/)
})

test('edits a video: pauses cut, music added, reframed to Reels, saved to Your videos', async () => {
  test.slow()
  const video = makeTalkingVideo(join(dirs.root, 'talk.mp4'))

  const result = await runEdit(page, { ...base, video })
  expect(result.stage, result.message).toBe('done')
  expect(result.video?.kind).toBe('edit')
  expect(result.video?.size).toBe('reels')

  // One finished MP4 in Videos\Wrenn, no half-made file left
  const files = readdirSync(dirs.output)
  expect(files.filter((f) => f.endsWith('.mp4'))).toHaveLength(1)
  expect(files.some((f) => f.endsWith('.part'))).toBe(false)
  const out = result.video!.filePath
  expect(existsSync(out)).toBe(true)

  const log = info(out)
  expect(log).toMatch(/Video: h264.*bt709.*1080x1920/)
  expect(log).toMatch(/Stream #0:\d+.*: Audio: aac/)
  // The 2 second gap is cut (minus a little padding on each side)
  const length = seconds(log)
  expect(length).toBeGreaterThan(3.6)
  expect(length).toBeLessThan(5)

  // It shows in the list, as an edit
  const list = await page.evaluate(() => window.api.listVideos())
  expect(list).toHaveLength(1)
  expect(list[0].kind).toBe('edit')
})

test('a voiceover replaces the video sound, size kept as it is', async () => {
  test.slow()
  const video = makeTalkingVideo(join(dirs.root, 'talk.mp4'))
  const voiceover = join(dirs.root, 'voice.wav')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'sine=f=220:d=3', voiceover])

  const result = await runEdit(page, {
    ...base,
    video,
    cutPauses: false,
    music: 'none',
    voiceover,
    keepOriginalSound: false,
    look: 'none',
    size: 'keep'
  })
  expect(result.stage, result.message).toBe('done')
  expect(result.video?.size).toBe('youtube')
  const log = info(result.video!.filePath)
  expect(log).toMatch(/640x360/)
  expect(log).toMatch(/Audio: aac/)
  // Not cut: as long as the video
  expect(seconds(log)).toBeCloseTo(6, 0)
})

test('Cancel stops the edit and leaves nothing behind', async () => {
  test.slow()
  // Longer and bigger, so it's still saving when Cancel comes
  const video = join(dirs.root, 'long.mp4')
  ffmpeg([
    '-y',
    '-f', 'lavfi', '-i', 'testsrc=s=1280x720:d=40:r=30',
    '-f', 'lavfi', '-i', 'sine=f=440:d=40',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest',
    video
  ])
  const result = await runEdit(page, { ...base, video, cutPauses: false, music: 'none' }, 'saving')
  expect(result.stage).toBe('cancelled')
  // Give Windows a moment to let go of the file
  await page.waitForTimeout(500)
  expect(readdirSync(dirs.output)).toEqual([])
})

test('bad requests get a plain message and make nothing', async () => {
  const notVideo = join(dirs.root, 'notes.txt')
  writeFileSync(notVideo, 'hello')
  const video = makeTalkingVideo(join(dirs.root, 'talk.mp4'), 2)

  for (const bad of [
    { ...base, video: join(dirs.root, 'missing.mp4') },
    { ...base, video: notVideo },
    // A network path: Wrenn never opens one
    { ...base, video: '\\\\server\\share\\clip.mp4' },
    { ...base, video, music: 'own' },
    { ...base, video, music: 'elevenlabs' },
    { ...base, video, look: 'neon' },
    { ...base, video, size: 'huge' },
    { ...base, video, voiceover: notVideo }
  ]) {
    const result = await runEdit(page, bad)
    expect(result.stage, JSON.stringify(bad)).toBe('refused')
    expect(result.message).toMatch(/Error/)
  }
  expect(readdirSync(dirs.output)).toEqual([])
})

test('the screens: pick a video, see the looks on it in the editor, save it, and it opens on Done', async () => {
  test.slow()
  const video = makeTalkingVideo(join(dirs.root, 'my clip.mp4'))

  await page.getByRole('button', { name: /Edit my video/ }).click()
  await expect(page.getByRole('heading', { name: 'Upload your video' })).toBeVisible()
  const next = page.getByRole('button', { name: 'Open the editor' })
  await expect(next).toBeDisabled()

  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
  // Wrenn read the video: its length and size show under the box
  await expect(page.getByText('6 s, 640 x 360')).toBeVisible()
  await expect(next).toBeEnabled()
  await next.click()

  // Every look shows on a still from this video
  const panel = page.getByRole('complementary', { name: 'Editor options' })
  // Color sits under More, folded away until it's opened
  await panel.getByText('More', { exact: true }).click()
  await expect(panel.locator('fieldset img')).toHaveCount(7)
  await page.getByRole('radio', { name: /Punchy/ }).check({ force: true })

  await page.getByRole('button', { name: 'Save my video' }).click()
  await expect(page.getByRole('heading', { name: 'Your video is ready' })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText(/my clip edit .*\.mp4/)).toBeVisible()
  const files = readdirSync(dirs.output).filter((f) => f.endsWith('.mp4'))
  expect(files).toHaveLength(1)
  // Kept as it is, the whole 6 seconds
  const log = info(join(dirs.output, files[0]))
  expect(log).toMatch(/640x360/)
  expect(seconds(log)).toBeCloseTo(6, 0)
})
