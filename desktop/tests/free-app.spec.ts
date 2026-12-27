// The free AI in the app: the Setup card, Check key, the encrypted key, the model list in
// Settings, and a whole video made by a fake free AI. The "provider" is a fake server on this
// computer (127.0.0.1), passed to the app with freeBaseUrl (helpers.ts). Nothing is sent to
// OpenRouter or Google, and no real key is used.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { readdirSync, readFileSync } from 'fs'
import { createServer, type Server } from 'http'
import type { AddressInfo } from 'net'
import { join } from 'path'

import { DESKTOP, launchApp, makePicture, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication | undefined
let provider: FakeProvider | undefined

test.beforeEach(() => {
  dirs = makeTempDirs()
})

test.afterEach(async () => {
  await app?.close()
  app = undefined
  await provider?.close()
  provider = undefined
  removeTempDirs(dirs)
})

const GOOD_KEY = 'sk-or-v1-good-test-key'

type FakeProvider = { url: string; chats: unknown[]; close: () => Promise<void> }

// A fake OpenRouter: /key knows one good key, /models lists two free models and a paid one,
// and chat/completions plays the replies in order (the last one again when they run out).
async function fakeProvider(chatReplies: { status?: number; body: unknown }[] = []): Promise<FakeProvider> {
  const chats: unknown[] = []
  const server: Server = createServer(async (req, res) => {
    let text = ''
    for await (const chunk of req) text += String(chunk)
    const send = (status: number, body: unknown): void => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    const good = req.headers.authorization === `Bearer ${GOOD_KEY}`
    if (req.url === '/v1/key') return good ? send(200, { data: { label: 'test', free_model_daily_requests: { used: 7, limit: 50, remaining: 43 } } }) : send(401, { error: { message: 'bad' } })
    if (req.url === '/v1/models') {
      return send(200, {
        data: [
          { id: 'paid/model', name: 'Paid', supported_parameters: ['tools'] },
          { id: 'qwen/qwen3-coder:free', name: 'Qwen: Qwen3 Coder (free)', supported_parameters: ['tools'], architecture: { input_modalities: ['text'] } },
          { id: 'tiny/seer:free', name: 'Tiny: Seer (free)', supported_parameters: ['tools'], architecture: { input_modalities: ['text', 'image'] } }
        ]
      })
    }
    if (req.url === '/v1/chat/completions') {
      chats.push(JSON.parse(text))
      if (!good) return send(401, { error: { message: 'bad' } })
      const reply = chatReplies[Math.min(chats.length - 1, chatReplies.length - 1)]
      return reply ? send(reply.status ?? 200, reply.body) : send(500, {})
    }
    send(404, {})
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    chats,
    close: () => new Promise((resolve) => server.close(() => resolve()))
  }
}

function tools(...calls: [string, Record<string, unknown>][]): { body: unknown } {
  return {
    body: {
      choices: [
        {
          message: {
            role: 'assistant',
            content: null,
            tool_calls: calls.map(([name, args], i) => ({ id: `c${i}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }))
          }
        }
      ]
    }
  }
}

function savedSettings(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(() => (window as unknown as { api: { getSettings: () => Promise<Record<string, unknown>> } }).api.getSettings())
}

test('Setup: Free can be picked, a bad key is turned down, a good one is saved encrypted', async () => {
  provider = await fakeProvider()
  const launched = await launchApp(dirs, { hideClaude: true, freeBaseUrl: provider.url })
  app = launched.app
  const page = launched.page

  await expect(page.getByRole('heading', { name: 'Claude, ChatGPT or Free?' })).toBeVisible()
  const free = page.getByRole('button', { name: /^Free/ })
  await expect(free).not.toHaveAttribute('aria-disabled', 'true')
  await free.click()

  // The warning, OpenRouter picked to start, the link to get a key, Continue greyed out
  await expect(page.getByText(/Free models make simpler videos, have daily limits/)).toBeVisible()
  await expect(page.getByRole('radio', { name: /OpenRouter/ })).toBeChecked()
  await expect(page.getByRole('link', { name: 'Get a free OpenRouter key' })).toHaveAttribute('href', 'https://openrouter.ai/settings/keys')
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled()
  expect((await savedSettings(page)).ai).toBe('free')

  // A bad key
  const box = page.getByLabel('Your OpenRouter key')
  await box.fill('sk-or-v1-wrong')
  await page.getByRole('button', { name: 'Check key' }).click()
  await expect(page.getByRole('alert')).toHaveText("Wrenn couldn't use your free key. Check it in Settings, or paste a new one.")
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled()

  // A good key: saved, and Continue works
  await box.fill(GOOD_KEY)
  await page.getByRole('button', { name: 'Check key' }).click()
  await expect(page.getByText('Your key works.')).toBeVisible()
  await expect(page.getByText('43 of 50 free requests left today.')).toBeVisible()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()

  const file = readFileSync(join(dirs.userData, 'settings.json'), 'utf8')
  const saved = JSON.parse(file)
  expect(saved.ai).toBe('free')
  expect(saved.freeProvider).toBe('openrouter')
  // On disk the key is encrypted, never plain text (when this computer can encrypt)
  if (saved.openrouterKeyEncrypted) {
    expect(file).not.toContain(GOOD_KEY)
    expect(saved.openrouterKey).toBeUndefined()
  }
  expect((await savedSettings(page)).openrouterKey).toBe(GOOD_KEY)

  // Still there after a restart
  await app.close()
  const again = await launchApp(dirs, { hideClaude: true, freeBaseUrl: provider.url })
  app = again.app
  await expect(again.page.getByRole('heading', { name: /What are we/ })).toBeVisible()
  expect((await savedSettings(again.page)).openrouterKey).toBe(GOOD_KEY)
})

test('Setup: switching to Gemini shows its own key box and link', async () => {
  const launched = await launchApp(dirs, { hideClaude: true })
  app = launched.app
  const page = launched.page
  await page.getByRole('button', { name: /^Free/ }).click()
  await page.getByText('Google Gemini').click()
  await expect(page.getByRole('radio', { name: /Google Gemini/ })).toBeChecked()
  await expect(page.getByLabel('Your Google Gemini key')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Get a free Gemini key' })).toHaveAttribute('href', 'https://aistudio.google.com/apikey')
  await expect.poll(async () => (await savedSettings(page)).freeProvider).toBe('gemini')
  // No network to the real Google in tests: the fake address goes nowhere
  await page.getByLabel('Your Google Gemini key').fill('AIza-test')
  await page.getByRole('button', { name: 'Check key' }).click()
  await expect(page.getByRole('alert')).toHaveText("Wrenn can't reach the free AI. Check your internet connection and try again.")
})

test('Settings: Free shows the key setup and the free models, and a pick is saved', async () => {
  provider = await fakeProvider()
  seedSettings(dirs, { setupDone: true, ai: 'free', openrouterKey: GOOD_KEY })
  const launched = await launchApp(dirs, { hideClaude: true, freeBaseUrl: provider.url })
  app = launched.app
  const page = launched.page
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings' }).click()

  const aiGroup = page.getByRole('group', { name: 'Which AI makes your videos' })
  await expect(aiGroup.getByRole('radio', { name: /Free/ })).toBeChecked()
  await expect(page.getByText('Key saved.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Remove key' })).toBeVisible()

  // "Pick for me" first, then the free models (paid ones never show), the best one marked
  await expect(page.getByRole('radio', { name: 'Pick for me' })).toBeChecked()
  await expect(page.getByRole('radio', { name: /Qwen3 Coder/ })).toBeVisible()
  await expect(page.getByText('Qwen3 Coder').locator('..')).toContainText('Best videos')
  await expect(page.getByRole('radio', { name: /Paid/ })).toHaveCount(0)
  await page.getByText('Seer').click()
  await expect.poll(async () => (await savedSettings(page)).model).toBe('tiny/seer:free')

  // Back to Claude and to Free again: Claude's models, then the free list again
  await aiGroup.getByText('Claude', { exact: true }).click()
  await expect(page.getByRole('radio', { name: /Sonnet/ })).toBeVisible()
  await aiGroup.getByText('Free', { exact: true }).click()
  await expect(page.getByRole('radio', { name: 'Pick for me' })).toBeVisible()
})

// Starts a video through the bridge and waits until it's done or failed. Returns every event.
async function makeVideo(page: Page): Promise<{ stage: string; message?: string; lookCheck?: boolean }[]> {
  const picture = makePicture(join(dirs.root, 'screenshot.png'))
  const req = {
    templateId: 'feature-walkthrough',
    size: 'reels',
    length: '15',
    vibe: 'playful',
    brandName: 'Free Test',
    endingText: '',
    files: [{ path: picture, role: 'photo' }],
    music: 'none'
  }
  return page.evaluate(async (r) => {
    type Event = { stage: string; message?: string; lookCheck?: boolean }
    const api = (
      window as unknown as {
        api: { startJob: (r: unknown) => Promise<unknown>; onJobEvent: (cb: (e: Event) => void) => () => void }
      }
    ).api
    const events: Event[] = []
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

test('a whole video with the free AI: it writes the scene, calls done, and the MP4 comes out', async () => {
  test.setTimeout(150_000)
  // The fake model writes the template's own starter scene back (it renders), then calls done
  const starter = readFileSync(join(DESKTOP, 'templates', 'feature-walkthrough', 'template', 'scene', 'index.html'), 'utf8').replace(/duration: 8\b/g, 'duration: 15')
  // Its first try has a typo in the script: Wrenn opens the scene, and the error goes back
  provider = await fakeProvider([
    tools(['write_file', { path: 'scene/index.html', content: starter.replace('(async () => {', '(async () => { let = ;') }]),
    tools(['done', { ok: true }]),
    tools(
      ['write_file', { path: 'scene/index.html', content: `${starter}\n<!-- made by the free AI -->\n` }],
      ['write_file', { path: 'scene/sound.json', content: '{ "hits": [ { "t": 0.5, "type": "pop" } ] }' }]
    ),
    tools(['done', { ok: true }])
  ])
  // Qwen3 Coder ("pick for me") can't see pictures, so the look check goes to Seer, which can
  seedSettings(dirs, { setupDone: true, ai: 'free', openrouterKey: GOOD_KEY, lookCheck: true })
  const launched = await launchApp(dirs, { hideClaude: true, freeBaseUrl: provider.url })
  app = launched.app
  await expect(launched.page.getByRole('heading', { name: /What are we/ })).toBeVisible()

  const events = await makeVideo(launched.page)
  const last = events[events.length - 1]
  expect(last.stage, last.message).toBe('done')
  expect(events.some((e) => e.message === 'Building your scenes')).toBe(true)
  expect(events.some((e) => e.stage === 'checking-look')).toBe(true)

  // The best free model made it, with the brief in the first call and the error in the third
  const calls = provider.chats as { model: string }[]
  const making = calls.filter((c) => c.model === 'qwen/qwen3-coder:free')
  expect(calls.length).toBeGreaterThan(making.length)
  expect(calls.slice(making.length).every((c) => c.model === 'tiny/seer:free')).toBe(true)
  expect(JSON.stringify(making[2])).toMatch(/SyntaxError/)
  const first = provider.chats[0] as { model: string; messages: { content: unknown }[] }
  expect(first.model).toBe('qwen/qwen3-coder:free')
  expect(JSON.stringify(first.messages[1].content)).toContain('Free Test')

  const jobs = join(dirs.userData, 'jobs')
  const job = join(jobs, readdirSync(jobs)[0])
  expect(readFileSync(join(job, 'scene', 'index.html'), 'utf8')).toContain('made by the free AI')
  expect(readdirSync(dirs.output).filter((name) => name.endsWith('.mp4'))).toHaveLength(1)
})

test("the free daily limit: the video stops with a plain message, and no video", async () => {
  provider = await fakeProvider([{ status: 429, body: { error: { message: 'Rate limit exceeded: free-models-per-day' } } }])
  seedSettings(dirs, { setupDone: true, ai: 'free', openrouterKey: GOOD_KEY, lookCheck: false })
  const launched = await launchApp(dirs, { hideClaude: true, freeBaseUrl: provider.url })
  app = launched.app
  await expect(launched.page.getByRole('heading', { name: /What are we/ })).toBeVisible()

  const events = await makeVideo(launched.page)
  const last = events[events.length - 1]
  expect(last.stage).toBe('failed')
  expect(last.message).toBe("You've used today's free videos. Try again tomorrow, or switch to Claude or ChatGPT in Settings.")
  expect(readdirSync(dirs.output).filter((name) => name.endsWith('.mp4'))).toHaveLength(0)
})

test('no free key saved: a video request says where to fix it', async () => {
  seedSettings(dirs, { setupDone: true, ai: 'free' })
  const launched = await launchApp(dirs, { hideClaude: true })
  app = launched.app
  await expect(launched.page.getByRole('heading', { name: /What are we/ })).toBeVisible()
  const picture = makePicture(join(dirs.root, 'screenshot.png'))
  const error = await launched.page.evaluate(async (path) => {
    const api = (window as unknown as { api: { startJob: (r: unknown) => Promise<unknown> } }).api
    try {
      await api.startJob({
        templateId: 'feature-walkthrough',
        size: 'reels',
        length: '15',
        vibe: 'playful',
        brandName: 'No Key',
        endingText: '',
        files: [{ path, role: 'photo' }],
        music: 'none'
      })
      return ''
    } catch (e) {
      return String(e)
    }
  }, picture)
  expect(error).toContain('Finish setting up Free AI in Settings.')
})
