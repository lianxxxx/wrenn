// The main process checks every video request before it touches the disk.
// These send BAD requests only, through the same bridge the screens use (window.api).
// Never send a fully valid request here: that would open the real Claude Code and use tokens.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readdirSync } from 'fs'
import { join } from 'path'
import { DEFAULT_MODEL } from '../src/shared/models'
import { launchApp, makeFontFile, makePicture, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication
let page: Page
let picture: string

test.beforeEach(async () => {
  dirs = makeTempDirs()
  seedSettings(dirs, { setupDone: true })
  picture = makePicture(join(dirs.root, 'screenshot.png'))
  // hideClaude: even if a request slipped through by mistake, Claude Code can't start
  ;({ app, page } = await launchApp(dirs, { hideClaude: true }))
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()
})

test.afterEach(async () => {
  await app.close()
  removeTempDirs(dirs)
})

// A request that's fine except for what each test changes
function request(changes: Record<string, unknown>): Record<string, unknown> {
  return {
    templateId: 'feature-walkthrough',
    size: 'reels',
    length: '15',
    vibe: 'playful',
    brandName: 'Test Brand',
    endingText: '',
    files: [{ path: picture, role: 'photo' }],
    music: 'none',
    ...changes
  }
}

// Sends the request and returns the error message the screen would get
async function startJobError(req: Record<string, unknown>): Promise<string> {
  return page.evaluate(async (r) => {
    try {
      // The page's own types don't exist here, so call it loosely
      await (window as unknown as { api: { startJob: (r: unknown) => Promise<unknown> } }).api.startJob(r)
      return 'NO ERROR'
    } catch (error) {
      return (error as Error).message
    }
  }, req)
}

function jobFolders(): string[] {
  const jobs = join(dirs.userData, 'jobs')
  return existsSync(jobs) ? readdirSync(jobs) : []
}

test('startJob turns down bad requests with plain messages', async () => {
  expect(await startJobError(request({ brandName: '' }))).toContain('Add your brand name.')
  expect(await startJobError(request({ brandName: '   ' }))).toContain('Add your brand name.')

  expect(await startJobError(request({ music: 'own' }))).toContain("Your song couldn't be read. Try adding it again.")

  expect(await startJobError(request({ music: 'radio' }))).toContain('Pick where the music comes from.')

  expect(await startJobError(request({ files: [] }))).toContain('Add at least one screenshot or recording.')
  expect(await startJobError(request({ about: 'a'.repeat(301) }))).toContain('Keep "What does it do?" under 300 letters.')
  expect(await startJobError(request({ extra: 'a'.repeat(1001) }))).toContain('Keep the extra instructions under 1000 letters.')

  // A picture can't pass as a font
  expect(await startJobError(request({ files: [{ path: picture, role: 'font' }] }))).toContain(
    `"screenshot.png" isn't a font Wrenn can use.`
  )
  expect(await startJobError(request({ templateId: '../secret' }))).toContain("That template doesn't exist.")

  // No ElevenLabs key saved in the test settings
  expect(await startJobError(request({ music: 'elevenlabs' }))).toContain('Add your ElevenLabs key in Settings first')

  // None of these made a job folder
  expect(jobFolders()).toEqual([])
})

test('startJob turns down bad voiceover requests with plain messages', async () => {
  expect(await startJobError(request({ voice: 'robot' }))).toContain('Pick a voice option.')
  expect(await startJobError(request({ voice: 'own' }))).toContain("Your voiceover couldn't be read. Try adding it again.")
  expect(await startJobError(request({ voice: 'own', voiceFile: 'voice.mp3' }))).toContain("Your voiceover couldn't be read.")
  expect(await startJobError(request({ voice: 'own', voiceFile: picture }))).toContain(
    `"screenshot.png" isn't a sound file Wrenn can use.`
  )
  expect(await startJobError(request({ voice: 'own', voiceFile: join(dirs.root, 'gone.mp3') }))).toContain(
    `Wrenn can't find "gone.mp3" anymore.`
  )
  // No ElevenLabs key saved in the test settings
  expect(await startJobError(request({ voice: 'ai' }))).toContain(
    'Add your ElevenLabs key in Settings first, or pick another voice option.'
  )
  expect(jobFolders()).toEqual([])
})

test('startJob takes WOFF2, WOFF, TTF and OTF fonts', async () => {
  const fonts = ['Brand.woff2', 'Brand.woff', 'Brand.ttf', 'BRAND-BOLD.OTF'].map((name) => ({
    path: makeFontFile(join(dirs.root, name)),
    role: 'font'
  }))
  // The fonts pass the check, so the next thing missing is Claude Code (hidden in these tests)
  const error = await startJobError(request({ files: [{ path: picture, role: 'photo' }, ...fonts] }))
  expect(error).toContain('Finish setting up Claude in Settings.')
  expect(jobFolders()).toEqual([])
})

test('startJob turns down a My own prompt template that was deleted', async () => {
  expect(await startJobError(request({ templateId: 'custom-0123456789ab' }))).toContain(
    "That template doesn't exist anymore. Pick another one."
  )
  expect(jobFolders()).toEqual([])
})

test('ChatGPT picked but not set up: plain message, no folder', async () => {
  // Start again with ChatGPT saved as the AI. hideClaude hides Codex too (see helpers.ts).
  await app.close()
  seedSettings(dirs, { setupDone: true, ai: 'codex', model: DEFAULT_MODEL.codex })
  ;({ app, page } = await launchApp(dirs, { hideClaude: true, hideCodex: true }))
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()

  expect(await startJobError(request({}))).toContain('Finish setting up ChatGPT in Settings.')
  expect(jobFolders()).toEqual([])
})

test('AI calls ignore an unknown AI name', async () => {
  const result = await page.evaluate(async () => {
    const api = (
      window as unknown as {
        api: {
          checkAi: (ai: unknown) => Promise<unknown>
          installAi: (ai: unknown) => Promise<unknown>
          openAiSignIn: (ai: unknown) => Promise<unknown>
        }
      }
    ).api
    return {
      check: await api.checkAi('gemini'),
      install: await api.installAi('../claude'),
      signIn: await api.openAiSignIn({ toString: 'claude' }).then(() => 'ignored')
    }
  })
  // An unknown name is treated as "not there": nothing runs, nothing installs
  expect(result.check).toEqual({ installed: false, signedIn: false })
  expect(result.install).toEqual({ ok: false, message: "Wrenn doesn't know that AI." })
  expect(result.signIn).toBe('ignored')
})
