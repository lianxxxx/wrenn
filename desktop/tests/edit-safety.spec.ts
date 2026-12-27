// The editor keeps your work safe when things happen at an odd moment: leaving while Wrenn still
// works on something, clicking twice, a playhead at the very end, keys after using the side panel.
// Slow answers come from stand-ins for the main process, so nothing real is slowed down or called.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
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

const pieces = (): ReturnType<Page['getByRole']> => page.getByRole('button', { name: /^Video piece / })

async function pickVideo(): Promise<void> {
  const video = join(dirs.root, 'clip.mp4')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=640x360:d=6:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', video])
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
}

async function openEditor(): Promise<void> {
  await pickVideo()
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await expect(page.getByRole('heading', { name: 'Edit your video' })).toBeVisible()
}

// Clicks the ruler at a part of its width (0 to 1): the ruler is 6 s wide
async function seekTo(part: number): Promise<void> {
  const box = (await page.getByTestId('ruler').boundingBox())!
  await page.mouse.click(box.x + box.width * part, box.y + box.height / 2)
}

function makeTone(name: string): string {
  const file = join(dirs.root, name)
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'sine=f=220:d=2', file])
  return file
}

test('leaving while Wrenn finds the pauses: the late answer never replaces newer cuts', async () => {
  await openEditor()
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('edit-pauses')
    ipcMain.handle('edit-pauses', () => new Promise((r) => setTimeout(() => r([0, 1, 2].map((n) => ({ start: n * 2, end: n * 2 + 1 }))), 3000)))
  })
  await page.getByRole('button', { name: 'Cut pauses' }).click()
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await seekTo(0.5)
  await page.keyboard.press('s')
  await expect(pieces()).toHaveCount(2)
  await page.waitForTimeout(3500)
  await expect(pieces()).toHaveCount(2)
})

test('a video read twice (Back while it was reading): the late answer never wipes the cuts', async () => {
  // The first read is answered after 1.5 s, the second one after 4 s
  await app.evaluate(({ ipcMain }) => {
    let reads = 0
    ipcMain.removeHandler('edit-probe')
    ipcMain.handle('edit-probe', () => {
      const wait = reads++ === 0 ? 1500 : 4000
      return new Promise((r) => setTimeout(() => r({ duration: 6, width: 640, height: 360, hasAudio: true, looks: [] }), wait))
    })
  })
  await pickVideo()
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await seekTo(0.5)
  await page.keyboard.press('s')
  await expect(pieces()).toHaveCount(2)
  await page.waitForTimeout(4000)
  await expect(pieces()).toHaveCount(2)
})

// A pretend microphone that counts how many are on
async function pretendMicrophone(): Promise<void> {
  await page.evaluate(() => {
    const streams: MediaStream[] = []
    ;(window as unknown as { micsOn: () => number }).micsOn = () => streams.filter((s) => s.getTracks().some((t) => t.readyState === 'live')).length
    navigator.mediaDevices.getUserMedia = async () => {
      const audio = new AudioContext()
      const tone = audio.createOscillator()
      const out = audio.createMediaStreamDestination()
      tone.connect(out)
      tone.start()
      streams.push(out.stream)
      return out.stream
    }
  })
  // The computer takes a moment to say yes
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('ask-microphone')
    ipcMain.handle('ask-microphone', () => new Promise((r) => setTimeout(() => r(true), 800)))
  })
}
const micsOn = (): Promise<number> => page.evaluate(() => (window as unknown as { micsOn: () => number }).micsOn())

test('Record clicked twice turns on one microphone, and Stop turns it off', async () => {
  await openEditor()
  await pretendMicrophone()
  await page.getByRole('button', { name: 'Record', exact: true }).dblclick()
  const stop = page.getByRole('button', { name: /^Stop / })
  await expect(stop).toBeVisible()
  await page.waitForTimeout(1200)
  expect(await micsOn()).toBe(1)
  await stop.click()
  await expect(page.getByRole('button', { name: /^Recording 1, starts at/ })).toBeVisible()
  expect(await micsOn()).toBe(0)
})

test('leaving before the microphone starts: it never stays on', async () => {
  await openEditor()
  await pretendMicrophone()
  await page.getByRole('button', { name: 'Record', exact: true }).click()
  await page.getByRole('button', { name: 'Back' }).click()
  await page.waitForTimeout(1500)
  expect(await micsOn()).toBe(0)
})

test('a sound added with the playhead at the end goes to the start, not past the video', async () => {
  await openEditor()
  await seekTo(0.999)
  await expect(page.getByText('At 0:06.0 of 0:06.0')).toBeAttached()
  await page.getByLabel('Upload a voiceover').setInputFiles(makeTone('voice.wav'))
  await expect(page.getByRole('button', { name: /^voice\.wav, starts at 0 seconds/ })).toBeVisible()
})

test('Ctrl+Z works right after picking something in the side panel, and says when there is nothing to undo', async () => {
  await openEditor()
  await page.keyboard.press('Control+z')
  await expect(page.getByText('Nothing to undo.')).toBeVisible()

  await page.getByRole('tab', { name: 'More' }).click()
  await page.locator('label').filter({ hasText: 'Warm' }).click()
  await expect(page.getByRole('radio', { name: /Warm/ })).toBeChecked()
  // Keyboard focus is still on the picked look
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('radio', { name: /None/ })).toBeChecked()
})

test('new text stays on screen at the playhead, and emptied text gets its words back', async () => {
  await openEditor()
  await page.getByRole('tab', { name: 'Text' }).click()
  // 0:01.98: rounding to a tenth would start the text just after the playhead
  await seekTo(0.33)
  await page.getByRole('button', { name: 'Add text' }).click()
  await page.keyboard.type('Here')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('text-on-video')).toHaveText('Here')

  await page.getByTestId('text-on-video').click()
  const box = page.getByRole('textbox', { name: 'Text on the video' })
  await expect(box).toBeFocused()
  await box.fill('')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('text-on-video')).toHaveText('Your text')
})

test('trimming: the timeline fits the shorter video as soon as the drag ends', async () => {
  await openEditor()
  // The playhead stays at the start, so only the trim changes the timeline
  const lane = (await page.getByTestId('ruler').boundingBox())!
  const end = (await page.getByRole('slider', { name: 'End of video piece 1' }).boundingBox())!
  await page.mouse.move(end.x + 6, end.y + 10)
  await page.mouse.down()
  await page.mouse.move(lane.x + lane.width / 2, end.y + 10, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => (await pieces().first().boundingBox())!.width).toBeGreaterThan(lane.width * 0.95)
})

test('a video the preview cannot play says so', async () => {
  await pickVideo()
  await expect(page.getByText('6 s, 640 x 360')).toBeVisible()
  // A stand-in for a video this computer has no player for
  await page.evaluate(() => {
    URL.createObjectURL = () => 'blob:file:///nothing-here'
  })
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await expect(page.getByText("Wrenn can't show this video here.", { exact: false })).toBeVisible()
})
