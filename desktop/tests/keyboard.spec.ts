// Using Wrenn with only the keyboard: the focus never gets lost (back to the top of the page),
// and what's focused is never hidden. The AI checks are stand-ins, so nothing is ever installed.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { join } from 'path'
import { ffmpeg, launchApp, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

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

// A tall video with a tone (so Phone view and Cut pauses are there), open in the editor
async function openEditor(): Promise<Page> {
  const page = await open({})
  const video = join(dirs.root, 'clip.mp4')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=360x640:d=6:r=30', '-f', 'lavfi', '-i', 'sine=d=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video])
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await expect(page.getByRole('button', { name: /Video piece 1 of 1/ })).toBeVisible()
  // One real key press, so the app knows the keyboard is in use
  await page.keyboard.press('Tab')
  return page
}

// Splits the video at 2 seconds, from the keyboard
async function split(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Video piece 1 of 1/ }).focus()
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('s')
  await expect(page.getByRole('button', { name: /Video piece \d of 2/ })).toHaveCount(2)
}

test('editor: the tools keep the focus when they have nothing left to do', async () => {
  const page = await openEditor()
  await split(page)
  const tool = (name: string) => page.getByRole('toolbar', { name: 'Editing tools' }).getByRole('button', { name, exact: true })
  await press(page, 'Undo')
  await expect(tool('Undo')).toBeDisabled()
  await expect(tool('Undo')).toBeFocused()
  await press(page, 'Redo')
  await expect(tool('Redo')).toBeDisabled()
  await expect(tool('Redo')).toBeFocused()

  await page.getByRole('button', { name: /Video piece 2 of 2/ }).focus()
  await press(page, 'Delete')
  await expect(page.getByRole('button', { name: /Video piece 1 of 1/ })).toBeVisible()
  await expect(tool('Delete')).toBeDisabled()
  await expect(tool('Delete')).toBeFocused()
  // Switched off means nothing happens
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: /Video piece 1 of 1/ })).toBeVisible()

  await press(page, 'Cut pauses')
  await expect(page.getByText('No long pauses found.')).toBeVisible()
  await expect(tool('Cut pauses')).toBeFocused()
})

test('editor: zooming all the way keeps the focus on the zoom button', async () => {
  const page = await openEditor()
  const zoomIn = page.getByRole('button', { name: 'Zoom in' })
  await zoomIn.focus()
  while (await zoomIn.isEnabled()) await page.keyboard.press('Enter')
  await expect(zoomIn).toBeFocused()
  const zoomOut = page.getByRole('button', { name: 'Zoom out' })
  await zoomOut.focus()
  while (await zoomOut.isEnabled()) await page.keyboard.press('Enter')
  await expect(zoomOut).toBeFocused()
})

test('editor: deleting the focused piece keeps the focus on the timeline', async () => {
  const page = await openEditor()
  await split(page)
  await page.getByRole('button', { name: /Video piece 2 of 2/ }).focus()
  await page.keyboard.press('Delete')
  await expect(page.getByRole('button', { name: /Video piece 1 of 1/ })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Timeline' })).toBeFocused()
  // The editor's keys still work from there, and the next Tab is the piece that's left
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('button', { name: /Video piece \d of 2/ })).toHaveCount(2)
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: /Video piece 1 of 2/ })).toBeFocused()
})

test('editor: the side panel tabs use the arrow keys, and folding the panel keeps the focus', async () => {
  const page = await openEditor()
  const tab = (name: string) => page.getByRole('tab', { name })
  await tab('Voice').focus()
  await page.keyboard.press('ArrowRight')
  await expect(tab('Music')).toBeFocused()
  await expect(page.getByRole('tabpanel', { name: 'Music' })).toBeVisible()
  await page.keyboard.press('End')
  await expect(tab('More')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(tab('Voice')).toHaveAttribute('aria-selected', 'true')
  // Tab goes past the other tabs, into the open panel
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Upload a voiceover' })).toBeFocused()

  await press(page, 'Hide the side panel')
  await expect(page.getByRole('button', { name: 'Show the side panel' })).toBeFocused()
  const panel = page.getByRole('complementary', { name: 'Editor options' })
  // The open tab isn't only a drawn circle
  await expect(panel.getByRole('button', { name: 'Voice' })).toHaveAttribute('aria-current', 'true')
  await panel.getByRole('button', { name: 'Text' }).focus()
  await page.keyboard.press('Enter')
  await expect(tab('Text')).toBeFocused()
  await expect(page.getByRole('button', { name: 'Add text' })).toBeVisible()
})

test('editor: full screen keeps the focus on its button', async () => {
  const page = await openEditor()
  await press(page, 'Full screen')
  await expect(page.getByRole('button', { name: 'Exit full screen' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Full screen', exact: true })).toBeFocused()
})

test('editor: typing text on the video is one stop, and Enter goes back to the text', async () => {
  const page = await openEditor()
  await page.getByRole('tab', { name: 'Text' }).click()
  await press(page, 'Add text')
  const input = page.getByRole('textbox', { name: 'Text on the video' })
  await expect(input).toBeFocused()
  // No nameless button around the text box
  const text = page.getByTestId('text-on-video')
  await expect(text).not.toHaveAttribute('role', 'button')
  await expect(text).toHaveAttribute('tabindex', '-1')

  await page.keyboard.type('Hello')
  await page.keyboard.press('Enter')
  await expect(input).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Text: Hello/ })).toBeFocused()
  // So the arrow keys move it right away
  const before = (await text.boundingBox())!.y
  await page.keyboard.press('Shift+ArrowUp')
  await expect.poll(async () => (await text.boundingBox())!.y).toBeLessThan(before)

  // Escape lets go of the text: the focus goes to the preview
  await page.keyboard.press('Enter')
  await expect(input).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(input).toHaveCount(0)
  await expect(page.getByLabel('Preview of your video')).toBeFocused()
  await text.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')

  // Deleted: the focus goes to the preview, where the editor's keys work
  await page.keyboard.press('Delete')
  await expect(text).toHaveCount(0)
  await expect(page.getByLabel('Preview of your video')).toBeFocused()
  await page.keyboard.press('Control+z')
  await expect(text).toBeVisible()
})

test('editor: the same note twice is read out twice', async () => {
  const page = await openEditor()
  await split(page)
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('s')
  await page.keyboard.press('Control+z')
  const note = page.getByText('Undone.', { exact: true })
  await expect(note).toBeVisible()
  // Screen readers read what's new on the page: the second one must be a new note
  const first = await note.elementHandle()
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('button', { name: /Video piece 1 of 1/ })).toBeVisible()
  await expect(note).toBeVisible()
  expect(await first!.evaluate((el) => el.isConnected)).toBe(false)
})

test("editor: a save that can't start keeps the focus on Save", async () => {
  const page = await openEditor()
  await app!.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('start-edit')
    ipcMain.handle('start-edit', async () => {
      await new Promise((resolve) => setTimeout(resolve, 300))
      throw new Error('Not today.')
    })
  })
  await press(page, 'Save my video')
  await expect(page.getByRole('alert')).toHaveText('Not today.')
  await expect(page.getByRole('button', { name: 'Save my video' })).toBeFocused()
})
