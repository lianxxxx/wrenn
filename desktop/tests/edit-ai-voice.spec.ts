// The AI voice in the editor: type what it says, pick a voice, and the clip lands on the timeline.
// A fake ElevenLabs on this computer answers, so no credits are used.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readFileSync } from 'fs'
import { createServer, type Server } from 'http'
import type { AddressInfo } from 'net'
import { join } from 'path'
import { MAX_VOICE_TEXT } from '../src/shared/limits'
import { AI_VOICES } from '../src/shared/voices'
import { ffmpeg, launchApp, makeTempDirs, makeVideo, removeTempDirs, seedSettings, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication | undefined
let server: Server | undefined
let spoken: { url: string; key: string; text: string }[]

test.beforeEach(() => {
  dirs = makeTempDirs()
  spoken = []
})

test.afterEach(async () => {
  await app?.close()
  app = undefined
  if (server) await new Promise((resolve) => server!.close(resolve))
  server = undefined
  removeTempDirs(dirs)
})

// A fake ElevenLabs: answers with a 1 second MP3, or an error
async function fakeElevenLabs(status = 200, waitMs = 0): Promise<string> {
  const clip = join(dirs.root, 'clip.mp3')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'sine=f=220:d=1', '-c:a', 'libmp3lame', '-b:a', '64k', clip])
  const audio = readFileSync(clip)
  server = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      spoken.push({ url: req.url ?? '', key: String(req.headers['xi-api-key']), text: JSON.parse(body).text })
      setTimeout(() => {
        res.writeHead(status, { 'Content-Type': status === 200 ? 'audio/mpeg' : 'application/json' })
        res.end(status === 200 ? audio : JSON.stringify({ detail: { message: 'secret detail' } }))
      }, waitMs)
    })
  })
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

async function open(key: string, elevenLabsUrl?: string): Promise<Page> {
  seedSettings(dirs, { setupDone: true, voiceoverKey: key })
  const launched = await launchApp(dirs, { hideClaude: true, elevenLabsUrl: elevenLabsUrl ?? 'http://127.0.0.1:9' })
  app = launched.app
  await expect(launched.page.getByRole('heading', { name: /What are we/ })).toBeVisible()
  return launched.page
}

async function openEditor(page: Page): Promise<void> {
  const video = makeVideo(join(dirs.root, 'clip.mp4'))
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await expect(page.getByRole('heading', { name: 'Edit your video' })).toBeVisible()
  await page.getByRole('tab', { name: 'Voice' }).click()
}

test('type a line, pick a voice: the clip lands on the Voice track', async () => {
  const page = await open('sk_test', await fakeElevenLabs())
  await openEditor(page)
  const make = page.getByRole('button', { name: 'Make the voice' })
  await expect(make).toBeDisabled()
  await page.getByLabel('What should it say?').fill('  Hello from Wrenn.  ')
  await page.getByRole('combobox', { name: /AI voice/ }).selectOption('george')
  await make.click()
  await expect(page.getByText('George 1 added at 0:00.0.')).toBeVisible()
  await expect(page.getByRole('button', { name: /George 1/ })).toBeVisible()

  expect(spoken).toHaveLength(1)
  expect(spoken[0].text).toBe('Hello from Wrenn.')
  expect(spoken[0].key).toBe('sk_test')
  expect(spoken[0].url).toContain(AI_VOICES.find((v) => v.id === 'george')!.elevenLabsId)

  // One Undo takes it off again
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button', { name: /George 1/ })).toHaveCount(0)
})

test('leaving the editor while the voice is made: it never lands on top of newer edits', async () => {
  const page = await open('sk_test', await fakeElevenLabs(200, 5000))
  await openEditor(page)
  await page.getByLabel('What should it say?').fill('Too late.')
  await page.getByRole('button', { name: 'Make the voice' }).click()
  await expect.poll(() => spoken.length).toBe(1)
  // Keyboard focus stays on the button while it works
  await expect(page.getByRole('button', { name: 'Making the voice...' })).toBeFocused()

  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Open the editor' }).click()
  const ruler = page.getByTestId('ruler')
  const box = (await ruler.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.keyboard.press('s')
  await expect(page.getByRole('button', { name: /Video piece \d of 2/ })).toHaveCount(2)

  // Past the late answer: the split is still there, and no clip came in
  await page.waitForTimeout(6000)
  await expect(page.getByRole('button', { name: /Video piece \d of 2/ })).toHaveCount(2)
  await expect(page.getByRole('button', { name: /Sarah 1/ })).toHaveCount(0)
})

test('the clip is a real file in the jobs folder, so saving can mix it', async () => {
  const page = await open('sk_test', await fakeElevenLabs())
  const voice = await page.evaluate(async () => {
    const v = await window.api.speakText('Hi.', 'sarah')
    return { path: v.path, bytes: v.data.length }
  })
  expect(voice.path.startsWith(join(dirs.userData, 'jobs'))).toBe(true)
  expect(existsSync(voice.path)).toBe(true)
  expect(readFileSync(voice.path)).toHaveLength(voice.bytes)
})

test('ElevenLabs says no: a short reason, the text stays', async () => {
  const page = await open('sk_test', await fakeElevenLabs(402))
  await openEditor(page)
  await page.getByLabel('What should it say?').fill('Hello.')
  await page.getByRole('button', { name: 'Make the voice' }).click()
  await expect(page.getByText("ElevenLabs didn't read it: ElevenLabs asked for payment (no credits left).")).toBeVisible()
  await expect(page.getByText('secret detail')).toHaveCount(0)
  await expect(page.getByLabel('What should it say?')).toHaveValue('Hello.')
  await expect(page.getByRole('button', { name: 'Make the voice' })).toBeEnabled()
})

test('no key: the panel says where to add it', async () => {
  const page = await open('')
  await openEditor(page)
  await expect(page.getByLabel('What should it say?')).toHaveCount(0)
  await page.getByRole('button', { name: 'Add it in Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
})

test('bad requests get a plain message and never reach ElevenLabs', async () => {
  const page = await open('sk_test', await fakeElevenLabs())
  const say = (text: unknown): Promise<string> =>
    page.evaluate((t) => window.api.speakText(t as string, 'sarah').then(() => 'made', (e) => String(e)), text)
  expect(await say('   ')).toContain('Type what the voice should say.')
  expect(await say(42)).toContain('Type what the voice should say.')
  expect(await say('a'.repeat(MAX_VOICE_TEXT + 1))).toContain(`Keep it under ${MAX_VOICE_TEXT} letters.`)
  expect(spoken).toHaveLength(0)
})
