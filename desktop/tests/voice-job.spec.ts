// Voiceover on the template path, end to end, with the fake Claude Code that "makes" a video
// (workingClaude in helpers.ts) and, for the AI voice, a fake ElevenLabs on this computer.
// Wrenn really renders, reads the voice, mixes it and saves the MP4. No tokens, no credits.
// Slow: each test renders a 5 second video.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { createServer, type Server } from 'http'
import type { AddressInfo } from 'net'
import { existsSync, readdirSync, readFileSync } from 'fs'
import { basename, join } from 'path'
import { AI_VOICES } from '../src/shared/voices'
import { ffmpeg, launchApp, makePicture, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication | undefined
let server: Server | undefined

test.beforeEach(() => {
  dirs = makeTempDirs()
})

test.afterEach(async () => {
  await app?.close()
  app = undefined
  if (server) await new Promise((resolve) => server!.close(resolve))
  server = undefined
  removeTempDirs(dirs)
})

type JobEvent = { jobId: string; stage: string; message?: string; aiVoice?: boolean }
type Spoken = { url: string; key: string; text: string }

async function open(settings: Record<string, unknown>, elevenLabsUrl?: string): Promise<Page> {
  seedSettings(dirs, { setupDone: true, lookCheck: false, ...settings })
  const launched = await launchApp(dirs, { workingClaude: 'review-ok', elevenLabsUrl })
  app = launched.app
  await expect(launched.page.getByRole('heading', { name: /What are we/ })).toBeVisible()
  return launched.page
}

// A fake ElevenLabs: answers every line with a short spoken-like MP3 (or an error)
async function fakeElevenLabs(status = 200): Promise<{ url: string; spoken: Spoken[] }> {
  const clip = join(dirs.root, 'clip.mp3')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'sine=f=220:d=1', '-c:a', 'libmp3lame', '-b:a', '64k', clip])
  const audio = readFileSync(clip)
  const spoken: Spoken[] = []
  server = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      spoken.push({ url: req.url ?? '', key: String(req.headers['xi-api-key']), text: JSON.parse(body).text })
      if (status === 200) {
        res.writeHead(200, { 'Content-Type': 'audio/mpeg' })
        res.end(audio)
      } else {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ detail: { message: 'Invalid API key' } }))
      }
    })
  })
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${(server!.address() as AddressInfo).port}`, spoken }
}

// Starts a job through the bridge and waits until it's done or failed. Returns every event.
async function makeVideo(page: Page, changes: Record<string, unknown>): Promise<JobEvent[]> {
  const picture = makePicture(join(dirs.root, 'screenshot.png'))
  const req = {
    templateId: 'feature-walkthrough',
    size: 'reels',
    length: '15',
    vibe: 'playful',
    brandName: 'Voice Test',
    endingText: '',
    files: [{ path: picture, role: 'photo' }],
    music: 'wrenn',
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

function theVideo(): string {
  const names = readdirSync(dirs.output).filter((name) => name.endsWith('.mp4'))
  expect(names).toHaveLength(1)
  return join(dirs.output, names[0])
}

function streamSeconds(file: string, stream: 'v' | 'a'): number {
  const out = ffmpeg(['-i', file, '-map', `0:${stream}:0`, '-f', 'null', '-'])
  const times = [...out.matchAll(/time=(\d+):(\d+):([\d.]+)/g)]
  const [, h, m, s] = times[times.length - 1]
  return Number(h) * 3600 + Number(m) * 60 + Number(s)
}

test('own voiceover: copied in, its length in brief.json, mixed in and cut to the video', async () => {
  test.setTimeout(150_000)
  const page = await open({})
  // 8 seconds of "voice" for a 5 second test scene
  const voice = join(dirs.root, 'my voice.wav')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'sine=f=300:d=8', voice])

  const events = await makeVideo(page, { voice: 'own', voiceFile: voice })
  expect(events.at(-1)?.stage).toBe('done')
  expect(events.at(-1)?.message).toBeUndefined()
  expect(events.map((e) => e.stage)).not.toContain('recording-voice')

  const dir = jobDir()
  expect(existsSync(join(dir, 'voice', 'own.wav'))).toBe(true)
  const brief = JSON.parse(readFileSync(join(dir, 'brief.json'), 'utf8'))
  expect(brief.voiceover.kind).toBe('own')
  expect(brief.voiceover.seconds).toBeCloseTo(8, 0)
  expect(readFileSync(join(dir, 'CLAUDE.md'), 'utf8')).toContain("## The user's own voiceover")
  expect(readFileSync(join(dir, 'AGENTS.md'), 'utf8')).toContain("## The user's own voiceover")

  const video = theVideo()
  expect(ffmpeg(['-i', video], true)).toMatch(/Stream #0:\d+.*: Audio:/)
  expect(Math.abs(streamSeconds(video, 'a') - streamSeconds(video, 'v'))).toBeLessThan(0.1)
})

test('AI voice from the screens: Recording the voice shows, ElevenLabs (fake) reads each line', async () => {
  test.setTimeout(150_000)
  const fake = await fakeElevenLabs()
  const page = await open({ voiceoverKey: 'test-key' }, fake.url)
  const picture = makePicture(join(dirs.root, 'screenshot.png'))

  await page.getByRole('button', { name: /Make from a template/ }).click()
  await page.getByRole('button', { name: /Feature walkthrough/ }).click()
  await page.getByRole('group', { name: 'Voiceover' }).getByText('AI voice').click()
  await page.getByRole('group', { name: 'Voice', exact: true }).getByText('George').click()
  // Subtitles are on to start with: off here, so the test never downloads the speech model
  await page.getByRole('switch', { name: 'Add subtitles' }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Brand name').fill('Voice Test')
  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles(picture)
  await page.getByRole('button', { name: 'Make my video' }).click()

  await expect(page.getByRole('progressbar', { name: 'Making your video' })).toBeVisible()
  await expect(page.getByText('Recording the voice', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: /Your video is/ })).toBeVisible({ timeout: 120_000 })
  // Nothing went wrong, so no note
  await expect(page.getByText(/so your video has no voice/)).toHaveCount(0)

  // The AI's two lines, in order, with the user's key and George's voice
  expect(fake.spoken.map((s) => s.text)).toEqual(['First line.', 'Second line.'])
  expect(fake.spoken.every((s) => s.key === 'test-key')).toBe(true)
  const george = AI_VOICES.find((v) => v.id === 'george')!.elevenLabsId
  expect(fake.spoken.every((s) => s.url.startsWith(`/v1/text-to-speech/${george}?`))).toBe(true)

  const dir = jobDir()
  expect(readFileSync(join(dir, 'CLAUDE.md'), 'utf8')).toContain('## Voiceover (scene/voice.json)')
  expect(JSON.parse(readFileSync(join(dir, 'brief.json'), 'utf8')).voiceover).toEqual({ kind: 'ai' })
  expect(existsSync(join(dir, 'voice', 'ai.wav'))).toBe(true)
  const video = theVideo()
  expect(Math.abs(streamSeconds(video, 'a') - streamSeconds(video, 'v'))).toBeLessThan(0.1)

  // "Fix this", other music: the voice was read already, so it isn't paid for again
  await page.evaluate(
    (video) =>
      new Promise<void>((resolve, reject) => {
        const { api } = window as unknown as { api: { startFix: (fix: unknown) => Promise<unknown>; onJobEvent: (cb: (e: JobEvent) => void) => void } }
        api.onJobEvent((e) => (e.stage === 'done' ? resolve() : e.stage === 'failed' ? reject(new Error(e.message)) : undefined))
        api.startFix({ video, kind: 'music', vibe: 'bold' }).catch(reject)
      }),
    basename(video)
  )
  expect(readdirSync(dirs.output).filter((name) => name.endsWith('.mp4'))).toHaveLength(2)
  expect(fake.spoken).toHaveLength(2)
})

test('AI voice, ElevenLabs says no: the video still comes out, with a short note', async () => {
  test.setTimeout(150_000)
  const fake = await fakeElevenLabs(401)
  const page = await open({ voiceoverKey: 'wrong-key' }, fake.url)

  const events = await makeVideo(page, { voice: 'ai', aiVoice: 'sarah' })
  const stages = events.map((e) => e.stage)
  expect(stages.at(-1)).toBe('done')
  expect(stages.indexOf('recording-voice')).toBeGreaterThan(stages.indexOf('rendering'))
  expect(stages.indexOf('recording-voice')).toBeLessThan(stages.indexOf('adding-sound'))
  expect(events.every((e) => e.aiVoice === true)).toBe(true)
  // Stopped after the first line, and the note is one short line without the key
  expect(fake.spoken).toHaveLength(1)
  const note = events.at(-1)?.message ?? ''
  expect(note).toBe("ElevenLabs didn't read the voiceover (the key was not accepted), so your video has no voice.")
  expect(note).not.toContain('wrong-key')
  theVideo()
})

test('record a voiceover in step 2: it can be listened to, and the video uses it', async () => {
  test.setTimeout(150_000)
  const page = await open({})
  const picture = makePicture(join(dirs.root, 'screenshot.png'))
  // A pretend microphone: a steady tone, so the test needs no real one
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const audio = new AudioContext()
      const tone = audio.createOscillator()
      const out = audio.createMediaStreamDestination()
      tone.connect(out)
      tone.start()
      return out.stream
    }
  })

  await page.getByRole('button', { name: /Make from a template/ }).click()
  await page.getByRole('button', { name: /Feature walkthrough/ }).click()
  await page.getByRole('group', { name: 'Voiceover' }).getByText('Your own voice').click()
  const next = page.getByRole('button', { name: 'Next' })
  await expect(next).toBeDisabled()

  // From the keyboard: the button keeps focus, so the same key stops it
  await page.getByRole('button', { name: 'Record it now' }).focus()
  await page.keyboard.press('Space')
  const stop = page.getByRole('button', { name: 'Stop recording' })
  await expect(stop).toBeFocused()
  await expect(stop).toHaveText(/^Stop 0:02/)
  await expect(next).toBeDisabled()
  await page.keyboard.press('Space')
  await expect(page.getByText('Recording saved.')).toBeVisible()
  await expect(page.getByText('My recording.webm')).toBeVisible()
  await expect(page.getByLabel('Listen to your voiceover')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Record a new one' })).toBeVisible()

  await page.getByRole('switch', { name: 'Add subtitles' }).click()
  await next.click()
  await page.getByLabel('Brand name').fill('Voice Test')
  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles(picture)
  await page.getByRole('button', { name: 'Make my video' }).click()
  await expect(page.getByRole('heading', { name: /Your video is/ })).toBeVisible({ timeout: 120_000 })

  // The AI is told how long it is, which needs the length in the file
  // (the recording has a folder of its own next to the job's)
  const jobs = join(jobDir(), '..')
  const dir = join(jobs, readdirSync(jobs).find((name) => existsSync(join(jobs, name, 'brief.json')))!)
  expect(existsSync(join(dir, 'voice', 'own.webm'))).toBe(true)
  const brief = JSON.parse(readFileSync(join(dir, 'brief.json'), 'utf8'))
  expect(brief.voiceover.seconds).toBeGreaterThan(1.5)
  expect(brief.voiceover.seconds).toBeLessThan(6)
})

test('recording in step 2: an unplugged microphone keeps the sound, and an added file wins', async () => {
  const page = await open({})
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const audio = new AudioContext()
      const tone = audio.createOscillator()
      const out = audio.createMediaStreamDestination()
      tone.connect(out)
      tone.start()
      ;(window as unknown as { unplug: () => void }).unplug = () => out.stream.getTracks().forEach((t) => t.stop())
      return out.stream
    }
  })
  await page.getByRole('button', { name: /Make from a template/ }).click()
  await page.getByRole('button', { name: /Feature walkthrough/ }).click()
  await page.getByRole('group', { name: 'Voiceover' }).getByText('Your own voice').click()
  const stop = page.getByRole('button', { name: 'Stop recording' })

  // The microphone goes away after a second: Stop still gives what was recorded
  await page.getByRole('button', { name: 'Record it now' }).click()
  await expect(stop).toHaveText(/^Stop 0:01/)
  await page.evaluate(() => (window as unknown as { unplug: () => void }).unplug())
  await stop.click()
  await expect(page.getByText('My recording.webm')).toBeVisible()

  // A file added while recording is the one that's kept
  await page.getByRole('button', { name: 'Record a new one' }).click()
  await expect(stop).toBeVisible()
  const voice = join(dirs.root, 'voice.wav')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'sine=f=300:d=2', voice])
  await page.locator('input[type="file"]').last().setInputFiles(voice)
  await expect(page.getByText('Recording stopped. Wrenn uses the file you added.')).toBeVisible()
  await expect(page.getByText('voice.wav')).toBeVisible()
  await expect(stop).toHaveCount(0)
})
