// The editor ("Edit my video", part 2), for real: makes a short test video with ffmpeg, saves
// edits from a timeline through the same bridge the screens use (window.api), and drives the
// editor screen (split, delete, save). Slow-ish: each save takes a few seconds.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readdirSync, readFileSync } from 'fs'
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

// A tone, as a stand-in for a voiceover
function makeTone(file: string, seconds: number, extra: string[] = []): string {
  ffmpeg(['-y', '-f', 'lavfi', '-i', `sine=f=220:d=${seconds}`, ...extra, file])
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

// The quiet parts of a file's sound, as [start, end] pairs
function silences(file: string): number[][] {
  const log = ffmpeg(['-hide_banner', '-nostats', '-i', file, '-af', 'silencedetect=noise=-45dB:d=0.3', '-f', 'null', '-'], true)
  const out: number[][] = []
  let start: number | null = null
  for (const line of log.split(/\r?\n/)) {
    const s = /silence_start: (-?[\d.]+)/.exec(line)
    if (s) start = Math.max(0, Number(s[1]))
    const e = /silence_end: ([\d.]+)/.exec(line)
    if (e && start !== null) {
      out.push([start, Number(e[1])])
      start = null
    }
  }
  return out
}

type Result = { stage: string; message?: string; video?: { filePath: string; kind: string; size: string } }

// Starts an edit and waits for it to finish, fail or be refused
function runEdit(p: Page, request: Record<string, unknown>): Promise<Result> {
  return p.evaluate(
    (request) =>
      new Promise<Result>((resolve) => {
        const stop = window.api.onEditEvent((event) => {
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
    request
  )
}

const base = {
  cutPauses: false,
  cleanAudio: false,
  music: 'none',
  vibe: 'calm',
  keepOriginalSound: true,
  look: 'none',
  size: 'reels'
}

const twoPieces = [
  { id: 'a', start: 0, end: 2 },
  { id: 'b', start: 4, end: 6 }
]

test('lists Wrenn songs and sound effects, and plays them only from the sounds folder', async () => {
  const sounds = await page.evaluate(() => window.api.editSounds())
  expect(sounds.songs.length).toBeGreaterThan(0)
  expect(sounds.effects.length).toBeGreaterThan(0)
  expect(sounds.songs[0].url).toMatch(/^wrenn-media:\/\/sound\/music\//)
  expect(existsSync(sounds.songs[0].file)).toBe(true)

  // Played the way the editor plays them: an audio element reads the length, or fails
  const answers = await page.evaluate(async (urls) => {
    const out: string[] = []
    for (const url of urls) {
      out.push(
        await new Promise<string>((resolve) => {
          const a = new Audio()
          a.onloadedmetadata = () => resolve(a.duration > 0 ? 'plays' : 'empty')
          a.onerror = () => resolve('refused')
          a.src = url
        })
      )
    }
    return out
  }, [sounds.songs[0].url, sounds.effects[0].url, 'wrenn-media://sound/sfx/sfx.json', 'wrenn-media://sound/music/..%2F..%2Fpackage.json', 'wrenn-media://sound/other/x.mp3'])
  expect(answers).toEqual(['plays', 'plays', 'refused', 'refused', 'refused'])
})

test('cut pauses: the parts to keep, without the quiet gap', async () => {
  const video = makeTalkingVideo(join(dirs.root, 'talk.mp4'))
  const keep = await page.evaluate((v) => window.api.editPauses(v), video)
  expect(keep).toHaveLength(2)
  expect(keep[0].end).toBeGreaterThan(2)
  expect(keep[0].end).toBeLessThan(2.5)
  expect(keep[1].start).toBeGreaterThan(3.5)
  expect(keep[1].start).toBeLessThan(4)
})

test('saves a timeline: a cut, a voice clip and music, sized for Reels, in Your videos', async () => {
  test.slow()
  const video = makeTalkingVideo(join(dirs.root, 'talk.mp4'))
  const voice = makeTone(join(dirs.root, 'voice.wav'), 3)
  const sounds = await page.evaluate(() => window.api.editSounds())
  const song = sounds.songs[0]

  const result = await runEdit(page, {
    ...base,
    cleanAudio: true,
    video,
    timeline: {
      video: twoPieces,
      voice: [{ id: 'v', kind: 'voice', file: voice, name: 'voice.wav', at: 1, start: 0, end: 2, length: 3 }],
      sound: [{ id: 'm', kind: 'music', file: song.file, name: song.name, at: 0, start: 0, end: 4, length: 30 }],
      volume: { video: 1, voice: 1, sound: 0.6 },
      duck: true
    }
  })
  expect(result.stage, result.message).toBe('done')
  expect(result.video?.kind).toBe('edit')

  const files = readdirSync(dirs.output)
  expect(files.filter((f) => f.endsWith('.mp4'))).toHaveLength(1)
  expect(files.some((f) => f.endsWith('.part'))).toBe(false)

  const log = info(result.video!.filePath)
  expect(log).toMatch(/Video: h264.*bt709.*1080x1920/)
  expect(log).toMatch(/Stream #0:\d+.*: Audio: aac/)
  // Two 2 second pieces
  const length = seconds(log)
  expect(length).toBeGreaterThan(3.8)
  expect(length).toBeLessThan(4.3)
  // Sound all the way through (video sound, voice and music together)
  expect(silences(result.video!.filePath)).toEqual([])

  const list = await page.evaluate(() => window.api.listVideos())
  expect(list).toHaveLength(1)
  expect(list[0].kind).toBe('edit')
})

test('a voice clip plays at its own time, and a recording from the editor can be used', async () => {
  test.slow()
  const video = makeTalkingVideo(join(dirs.root, 'talk.mp4'))
  // A real WebM recording, like the microphone makes, saved through the bridge
  const webm = makeTone(join(dirs.root, 'rec.webm'), 2, ['-c:a', 'libopus'])
  const bytes = [...readFileSync(webm)]
  const saved = await page.evaluate((b) => window.api.saveRecording(new Uint8Array(b)), bytes)
  expect(saved.startsWith(join(dirs.userData, 'jobs'))).toBe(true)
  expect(existsSync(saved)).toBe(true)

  // Not a WebM file: refused
  const bad = await page.evaluate(() => window.api.saveRecording(new Uint8Array([1, 2, 3, 4, 5])).then(() => 'saved', () => 'refused'))
  expect(bad).toBe('refused')

  // Only the voice: the video's own sound is off, the recording starts at 1 s
  const result = await runEdit(page, {
    ...base,
    video,
    size: 'keep',
    timeline: {
      video: twoPieces,
      voice: [{ id: 'r', kind: 'voice', file: saved, name: 'Recording 1', at: 1, start: 0, end: 2, length: 2 }],
      sound: [],
      volume: { video: 0, voice: 1, sound: 1 },
      duck: true
    }
  })
  expect(result.stage, result.message).toBe('done')
  const out = result.video!.filePath
  expect(info(out)).toMatch(/640x360/)
  const quiet = silences(out)
  // Quiet before the voice (0 to 1 s) and after it (3 s to the end)
  expect(quiet[0][0]).toBeCloseTo(0, 1)
  expect(quiet[0][1]).toBeGreaterThan(0.9)
  expect(quiet[0][1]).toBeLessThan(1.2)
  expect(quiet[1][0]).toBeGreaterThan(2.8)
  expect(quiet[1][0]).toBeLessThan(3.2)
})

test('bad timelines get a plain message and make nothing', async () => {
  const video = makeTalkingVideo(join(dirs.root, 'talk.mp4'), 2)
  const good = {
    video: [{ id: 'a', start: 0, end: 1 }],
    voice: [],
    sound: [],
    volume: { video: 1, voice: 1, sound: 1 },
    duck: true
  }
  const clip = { id: 'v', kind: 'voice', name: 'v', at: 0, start: 0, end: 1, length: 1 }
  for (const timeline of [
    { ...good, video: [] },
    { ...good, video: [{ id: 'a', start: 0, end: 30 }] },
    { ...good, voice: [{ ...clip, file: join(dirs.root, 'missing.wav') }] },
    { ...good, voice: [{ ...clip, file: video }] },
    { ...good, sound: [{ ...clip, kind: 'music', file: '\\\\server\\share\\a.mp3' }] },
    { ...good, volume: { video: 9, voice: 1, sound: 1 } }
  ]) {
    const result = await runEdit(page, { ...base, video, timeline })
    expect(result.stage, JSON.stringify(timeline)).toBe('refused')
    expect(result.message).toMatch(/Error/)
  }
  expect(readdirSync(dirs.output)).toEqual([])
})

test('the editor: split at the playhead, delete a piece, save, and it opens on Done', async () => {
  test.slow()
  const video = makeTalkingVideo(join(dirs.root, 'my clip.mp4'))

  await page.getByRole('button', { name: /Edit my video/ }).click()
  await expect(page.getByRole('heading', { name: 'Upload your video' })).toBeVisible()
  const next = page.getByRole('button', { name: 'Open the editor' })
  await expect(next).toBeDisabled()
  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
  await expect(page.getByText('6 s, 640 x 360')).toBeVisible()
  await next.click()

  await expect(page.getByRole('heading', { name: 'Edit your video' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Video piece 1 of 1/ })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Subtitles' })).toBeVisible()

  // Space plays and pauses
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()

  // Move the playhead to the middle (the ruler is 6 s wide) and split with S
  const ruler = page.getByTestId('ruler')
  const box = (await ruler.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.keyboard.press('s')
  await expect(page.getByRole('button', { name: /Video piece \d of 2/ })).toHaveCount(2)
  await expect(page.getByText(/Split at 0:03/)).toBeVisible()

  // Pick the second piece and delete it
  await page.getByRole('button', { name: /Video piece 2 of 2/ }).click()
  await page.keyboard.press('Delete')
  await expect(page.getByRole('button', { name: /Video piece 1 of 1/ })).toBeVisible()
  await expect(page.getByText('Your video: 0:03.0')).toBeVisible()

  // Subtitles: off to start with, the choices show once they're on
  await page.getByRole('tab', { name: 'Subtitles' }).click()
  const subtitles = page.getByRole('switch', { name: 'Add subtitles' })
  await expect(subtitles).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByRole('radio', { name: /Box/ })).toHaveCount(0)
  await subtitles.click()
  await expect(page.getByRole('radio', { name: /Plain/ })).toBeChecked()
  await expect(page.getByRole('radio', { name: 'White' })).toBeChecked()
  await expect(page.getByRole('radio', { name: /Low/ })).toBeChecked()
  await page.getByRole('radio', { name: /Box/ }).check({ force: true })
  await page.getByRole('radio', { name: 'Yellow' }).check({ force: true })
  await expect(page.getByRole('radio', { name: 'Yellow' })).toBeChecked()
  // Off again, so this save doesn't need the speech model
  await subtitles.click()
  await expect(subtitles).toHaveAttribute('aria-checked', 'false')

  // Square (in the More tab), then save
  await page.getByRole('tab', { name: 'More' }).click()
  await page.locator('label').filter({ hasText: 'Square' }).click()
  await expect(page.getByRole('radio', { name: /Square/ })).toBeChecked()
  await page.getByRole('button', { name: 'Save my video' }).click()
  await expect(page.getByRole('heading', { name: 'Your video is ready' })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText(/my clip edit .*\.mp4/)).toBeVisible()
  const files = readdirSync(dirs.output).filter((f) => f.endsWith('.mp4'))
  expect(files).toHaveLength(1)
  const log = info(join(dirs.output, files[0]))
  expect(log).toMatch(/1080x1080/)
  expect(seconds(log)).toBeGreaterThan(2.8)
  expect(seconds(log)).toBeLessThan(3.3)
})

test('the editor fits a 1280x720 window, zooms in, and keeps S and Delete out of the side panel', async () => {
  test.slow()
  // 40 seconds, so the pieces are small enough to need the zoom
  const video = makeTalkingVideo(join(dirs.root, 'my clip.mp4'), 40)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 720))
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
  await expect(page.getByText('40 s, 640 x 360')).toBeVisible()
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await expect(page.getByRole('heading', { name: 'Edit your video' })).toBeVisible()

  // Preview, timeline and Save all on one screen, no scrolling
  const height = await page.evaluate(() => window.innerHeight)
  for (const part of [page.getByRole('button', { name: 'Save my video' }), page.getByLabel('Preview of your video'), page.getByRole('group', { name: 'Timeline' })]) {
    const box = (await part.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(height)
  }
  expect((await page.getByLabel('Preview of your video').boundingBox())!.height).toBeGreaterThan(140)
  // The Voice tab is open, the rest waits in its own tab
  await expect(page.getByRole('tab', { name: 'Voice' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('button', { name: 'Upload a voiceover' })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Video sound' })).toBeHidden()
  await page.getByRole('tab', { name: 'More' }).click()
  await expect(page.getByRole('slider', { name: 'Video sound' })).toBeVisible()

  // Split in the middle from the page, then pick the second piece
  const ruler = page.getByTestId('ruler')
  const box = (await ruler.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.keyboard.press('s')
  await expect(page.getByRole('button', { name: /Video piece \d of 2/ })).toHaveCount(2)
  await page.getByRole('button', { name: /Video piece 2 of 2/ }).click()

  // In the side panel, S and Delete do nothing to the video
  await page.getByRole('tab', { name: 'Voice' }).click()
  await page.getByRole('button', { name: 'Upload a voiceover' }).focus()
  await page.keyboard.press('Delete')
  await page.keyboard.press('s')
  await expect(page.getByRole('button', { name: /Video piece \d of 2/ })).toHaveCount(2)
  // From the tools bar they work
  await page.getByRole('button', { name: 'Split' }).focus()
  await page.keyboard.press('Delete')
  await expect(page.getByRole('button', { name: /Video piece 1 of 1/ })).toBeVisible()

  // Zoom: in makes the pieces wider and the timeline scrolls sideways, the playhead stays in view
  const lane = page.getByRole('group', { name: 'Timeline' })
  const zoomOut = page.getByRole('button', { name: 'Zoom out' })
  await expect(zoomOut).toBeDisabled()
  const before = (await page.getByRole('button', { name: /Video piece 1 of 1/ }).boundingBox())!.width
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  const scroll = await lane.evaluate((el) => ({ width: el.scrollWidth, visible: el.clientWidth }))
  expect(scroll.width).toBeGreaterThan(scroll.visible * 3)
  const after = (await page.getByRole('button', { name: /Video piece 1 of 1/ }).boundingBox())!.width
  expect(after).toBeGreaterThan(before * 2)
  await expect(zoomOut).toBeEnabled()
  await zoomOut.click()
  await zoomOut.click()
  await expect(zoomOut).toBeDisabled()
})

// The whole subtitles path with the real speech model: Windows' own voice talks over a plain
// dark video, the editor saves with subtitles on, and words show up in the low band.
// Needs the model on disk already (no download in tests): set WRENN_TEST_MODELS_DIR.
test('subtitles: the talk is written down and burned in, above the app buttons', async () => {
  test.skip(!process.env.WRENN_TEST_MODELS_DIR || process.platform !== 'win32', 'Set WRENN_TEST_MODELS_DIR to a folder with the speech model (Windows only)')
  test.slow()
  const wav = join(dirs.root, 'talk.wav')
  const { execFileSync } = await import('child_process')
  execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${wav}'); $s.Speak('Hi there. Today I will show you how it works.'); $s.Dispose()`
  ])
  const video = join(dirs.root, 'talk.mp4')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'color=c=0x102030:s=1080x1920:r=30', '-i', wav, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', video])
  const length = seconds(info(video))

  const result = await runEdit(page, {
    ...base,
    video,
    timeline: { video: [{ id: 'a', start: 0, end: length }], voice: [], sound: [], volume: { video: 1, voice: 1, sound: 1 }, duck: true },
    subtitles: { on: true, style: 'plain', color: '#ffffff', position: 'low' }
  })
  expect(result.stage, result.message).toBe('done')
  expect(result.message).toBeUndefined()

  // The brightest the low band gets (the line sits 22% up from the bottom)
  let brightest = 0
  for (let t = 0.5; t < length; t += 0.5) {
    const raw = execFileSync(require('ffmpeg-static') as string, ['-v', 'error', '-ss', t.toFixed(2), '-i', result.video!.filePath, '-frames:v', '1', '-vf', 'crop=1080:130:0:1380,format=gray', '-f', 'rawvideo', 'pipe:1'])
    brightest = Math.max(brightest, raw.reduce((sum, v) => sum + v, 0) / raw.length)
  }
  // The plain dark video is about 30 here: white words lift it
  expect(brightest).toBeGreaterThan(40)
})
