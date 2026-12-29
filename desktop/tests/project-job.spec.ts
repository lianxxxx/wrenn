// "Your project folder" from the upload screen to the job folder, with planted secrets (all made up).

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

import { launchApp, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication | undefined
let page: Page
let project: string

test.beforeEach(async () => {
  dirs = makeTempDirs()
  seedSettings(dirs, { setupDone: true })
  project = join(dirs.root, 'my-app')
  mkdirSync(join(project, 'src'), { recursive: true })
  writeFileSync(join(project, '.env'), 'SECRET=planted-1')
  writeFileSync(join(project, 'src', 'page.tsx'), 'export default () => <h1>Hi</h1>')
  writeFileSync(join(project, 'src', 'main.css'), 'a{}')
  writeFileSync(join(project, 'src', 'pay.tsx'), 'const password = "planted-22222"')
  const launched = await launchApp(dirs)
  app = launched.app
  page = launched.page
  // The folder window can't be clicked in a test, so it answers with the folder right away
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [folder] })) as unknown as typeof dialog.showOpenDialog
  }, project)
})
test.afterEach(async () => {
  await app?.close().catch(() => undefined)
  app = undefined
  removeTempDirs(dirs)
})

function everyFile(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? everyFile(join(dir, e.name)) : [join(dir, e.name)]))
}

test('a project folder is enough on its own, the screen says what goes where, and no secret gets in', async () => {
  await page.getByRole('button', { name: /Make from a template/ }).click()
  await page.getByRole('button', { name: /Feature walkthrough/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Brand name').fill('Test Brand')
  await page.getByRole('button', { name: 'Pick a folder' }).click()
  const found = page.getByRole('region', { name: 'From your project' })
  await expect(found).toContainText('2 files from my-app will go to Claude')
  await expect(found).toContainText('1 style file')
  await expect(found).toContainText('It left out 1 file that may hold a password or key.')

  // Taking it out again means there's nothing to make a video from
  await page.getByRole('button', { name: "Don't use this folder" }).click()
  await expect(page.getByRole('button', { name: 'Make my video' })).toBeDisabled()
  await page.getByRole('button', { name: 'Pick a folder' }).click()
  await page.getByRole('button', { name: 'Make my video' }).click()
  await expect(page.getByRole('progressbar', { name: 'Making your video' })).toBeVisible()

  const jobs = join(dirs.userData, 'jobs')
  const dir = join(jobs, readdirSync(jobs)[0])
  expect(readdirSync(join(dir, 'project', 'src')).sort()).toEqual(['main.css', 'page.tsx'])
  expect(readFileSync(join(dir, 'CLAUDE.md'), 'utf8')).toContain('## Their real project (project/)')
  for (const file of everyFile(dir)) expect(readFileSync(file, 'latin1'), file).not.toContain('planted')
  expect(existsSync(join(project, '.env'))).toBe(true)
})

test('the page can never name a folder the user did not pick', async () => {
  const said = await page.evaluate(
    (projectFolder) =>
      (window as unknown as { api: { startJob: (r: unknown) => Promise<unknown> } }).api
        .startJob({ templateId: 'feature-walkthrough', size: 'reels', length: '15', vibe: 'clean', brandName: 'X', endingText: '', files: [], projectFolder })
        .then(() => 'started', (e: Error) => e.message),
    project
  )
  expect(said).toContain('Pick your project folder again.')
  expect(existsSync(join(dirs.userData, 'jobs')) ? readdirSync(join(dirs.userData, 'jobs')) : []).toEqual([])
})
