// Using Wrenn with only the keyboard: the focus never gets lost (back to the top of the page),
// and what's focused is never hidden. The AI checks are stand-ins, so nothing is ever installed.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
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

async function open(settings: Record<string, unknown>): Promise<Page> {
  seedSettings(dirs, { setupDone: true, ...settings })
  const launched = await launchApp(dirs, { hideClaude: true })
  app = launched.app
  await expect(launched.page.getByRole('heading', { name: /What are we/ })).toBeVisible()
  return launched.page
}

// Focuses a control and presses a key on it, like someone without a mouse
async function press(page: Page, name: string, key = 'Enter'): Promise<void> {
  await page.getByRole('button', { name, exact: true }).focus()
  await page.keyboard.press(key)
}

async function openSettings(page: Page): Promise<void> {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
}

test('Settings: Check key keeps the focus, and Remove key hands it to the key box', async () => {
  const page = await open({ ai: 'free', openrouterKey: 'a-test-key' })
  // The key check answers when the test says so
  await app!.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('check-free-key')
    ipcMain.handle('check-free-key', () => new Promise((resolve) => ((globalThis as Record<string, unknown>).answerKey = resolve)))
  })
  await openSettings(page)

  await press(page, 'Check key')
  await expect(page.getByText('Checking your key...')).toBeVisible()
  const check = page.getByRole('button', { name: 'Check key' })
  await expect(check).toBeFocused()
  await expect(check).toBeDisabled()
  // Remove key waits too
  await press(page, 'Remove key')
  await expect(page.getByText('Checking your key...')).toBeVisible()
  await check.focus()
  await app!.evaluate(() => ((globalThis as Record<string, unknown>).answerKey as (problem: string) => void)(''))
  await expect(page.getByText('Your key works.')).toBeVisible()
  await expect(check).toBeFocused()

  await press(page, 'Remove key')
  await expect(page.getByRole('button', { name: 'Remove key' })).toHaveCount(0)
  await expect(page.getByLabel('Your OpenRouter key')).toBeFocused()
})

test('Settings: installing and signing in keep the focus in the AI part', async () => {
  const page = await open({ ai: 'claude' })
  // No real installer or sign-in window: stand-ins that go from missing, to signed out, to ready
  await app!.evaluate(({ ipcMain }) => {
    const status = { installed: false, signedIn: false }
    const answer = (channel: string, reply: () => unknown): void => {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, reply)
    }
    answer('check-ai', () => status)
    answer('install-ai', () => {
      status.installed = true
      return { ok: true }
    })
    answer('open-ai-sign-in', () => {
      status.signedIn = true
    })
  })
  await openSettings(page)
  const part = page.getByRole('group', { name: 'Claude Code' })

  await press(page, 'Install Claude Code')
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  await expect(part).toBeFocused()
  // The next Tab is the next button here, not the top of the page
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeFocused()

  await page.keyboard.press('Enter')
  await expect(page.getByText(/^Ready\./)).toBeVisible()
  await expect(part).toBeFocused()
})

test('Settings: going back with Shift+Tab never stops behind the top bar', async () => {
  const page = await open({ ai: 'free', openrouterKey: 'a-test-key' })
  await openSettings(page)
  await expect(page.getByText(/Couldn't load the free models/)).toBeVisible()
  await page.getByRole('radio', { name: 'Light' }).focus()
  const bar = (await page.getByRole('banner').boundingBox())!
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Shift+Tab')
    // Radio buttons are tiny or hidden: their whole card is what you see
    const top = await page.evaluate(() => (document.activeElement!.closest('label') ?? document.activeElement!).getBoundingClientRect().top)
    expect(top, await page.evaluate(() => document.activeElement!.outerHTML.slice(0, 120))).toBeGreaterThanOrEqual(bar.y + bar.height)
  }
})
