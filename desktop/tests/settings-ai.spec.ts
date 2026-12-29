// Which AI makes the videos (Claude or ChatGPT) and which model, saved in settings.json.
// Read and saved through the same bridge the screens use (window.api). No AI ever runs here.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { readFileSync } from 'fs'
import { join } from 'path'
import { DEFAULT_MODEL } from '../src/shared/models'
import { launchApp, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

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

type LooseApi = {
  api: {
    getSettings: () => Promise<Record<string, unknown>>
    saveSettings: (changes: unknown) => Promise<Record<string, unknown>>
  }
}

async function open(): Promise<Page> {
  const launched = await launchApp(dirs, { hideClaude: true })
  app = launched.app
  return launched.page
}

function getSettings(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(() => (window as unknown as LooseApi).api.getSettings())
}

function saveSettings(page: Page, changes: Record<string, unknown>): Promise<Record<string, unknown>> {
  return page.evaluate((c) => (window as unknown as LooseApi).api.saveSettings(c), changes)
}

test('new settings start on Claude and Opus', async () => {
  const page = await open()
  const settings = await getSettings(page)
  expect(settings.ai).toBe('claude')
  expect(settings.model).toBe('opus')
})

test('a junk ai or model in the file falls back to Claude and Opus', async () => {
  seedSettings(dirs, { setupDone: true, ai: 'gemini', model: 'rm -rf' })
  const page = await open()
  const settings = await getSettings(page)
  expect(settings.ai).toBe('claude')
  expect(settings.model).toBe('opus')
})

test('a model that belongs to the other AI in the file falls back to the default', async () => {
  seedSettings(dirs, { setupDone: true, ai: 'codex', model: 'opus' })
  const page = await open()
  const settings = await getSettings(page)
  expect(settings.ai).toBe('codex')
  expect(settings.model).toBe(DEFAULT_MODEL.codex)
})

test("switching AI resets a model that doesn't belong to it", async () => {
  const page = await open()
  expect((await saveSettings(page, { model: 'opus' })).model).toBe('opus')
  const settings = await saveSettings(page, { ai: 'codex' })
  expect(settings.ai).toBe('codex')
  expect(settings.model).toBe(DEFAULT_MODEL.codex)
})

test('a model from the other AI is ignored', async () => {
  const page = await open()
  const settings = await saveSettings(page, { model: DEFAULT_MODEL.codex })
  expect(settings.ai).toBe('claude')
  expect(settings.model).toBe('opus')
})

test('ai and model survive a restart', async () => {
  let page = await open()
  await saveSettings(page, { ai: 'codex', model: DEFAULT_MODEL.codex })
  await app?.close()
  page = await open()
  const settings = await getSettings(page)
  expect(settings.ai).toBe('codex')
  expect(settings.model).toBe(DEFAULT_MODEL.codex)
})

test("a saved key that can't be opened right now survives changing another setting", async () => {
  // Not a real encrypted key, so opening it fails (like a locked keychain)
  const locked = Buffer.from('not a real key').toString('base64')
  seedSettings(dirs, { setupDone: true, voiceoverKeyEncrypted: locked })
  const page = await open()
  expect((await saveSettings(page, { watermark: false })).voiceoverKey).toBe('')
  const file = (): Record<string, unknown> => JSON.parse(readFileSync(join(dirs.userData, 'settings.json'), 'utf8'))
  expect(file()).toMatchObject({ watermark: false, voiceoverKeyEncrypted: locked })
  // Removing the key on purpose does remove it
  await saveSettings(page, { voiceoverKey: '' })
  expect(file().voiceoverKeyEncrypted).toBeUndefined()
})

test('nobody is moved to Opus: a picked model stays, and so does an old setup with no model saved', async () => {
  seedSettings(dirs, { setupDone: true, ai: 'claude', model: 'sonnet' })
  expect((await getSettings(await open())).model).toBe('sonnet')
  await app?.close()
  seedSettings(dirs, { setupDone: true })
  expect((await getSettings(await open())).model).toBe('sonnet')
})

test("trying another AI and coming back keeps the user's own model", async () => {
  seedSettings(dirs, { setupDone: true, ai: 'claude', model: 'sonnet' })
  const page = await open()
  expect((await saveSettings(page, { ai: 'codex' })).model).toBe(DEFAULT_MODEL.codex)
  expect((await saveSettings(page, { ai: 'claude' })).model).toBe('sonnet')
})
