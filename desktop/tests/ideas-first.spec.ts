// "Three ideas first", end to end with a fake Claude Code (helpers.ts): the ideas, picking one,
// 3 new ones, skipping, and what happens when the ideas go wrong. No tokens.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { cleanIdeas, ideaPage, ideasText } from '../src/main/jobs/ideasText'
import { fakeClaudeCalls, launchApp, makePicture, makeTempDirs, removeTempDirs, seedSettings, type ReviewKind, type TestDirs } from './helpers'

let dirs: TestDirs | undefined
let app: ElectronApplication | undefined

test.afterEach(async () => {
  await app?.close()
  app = undefined
  if (dirs) removeTempDirs(dirs)
  dirs = undefined
})

// Fills in the upload step and clicks "Make my video"
async function make(fake: ReviewKind): Promise<Page> {
  dirs = makeTempDirs()
  seedSettings(dirs, { setupDone: true, ai: 'claude', model: 'opus', lookCheck: false, ideasFirst: true })
  const launched = await launchApp(dirs, { workingClaude: fake })
  app = launched.app
  const { page } = launched
  const picture = makePicture(join(dirs.root, 'screenshot.png'))
  await page.evaluate(async (path) => {
    const w = window as unknown as { api: { startJob: (r: unknown) => Promise<{ jobId: string }>; onJobEvent: (cb: (e: unknown) => void) => void }; events: unknown[]; jobId: string }
    w.events = []
    w.api.onJobEvent((e) => w.events.push(e))
    const { jobId } = await w.api.startJob({
      templateId: 'feature-walkthrough', size: 'square', length: '15', vibe: 'playful', brandName: 'Idea Test',
      endingText: '', files: [{ path, role: 'photo' }], music: 'none'
    })
    w.jobId = jobId
  }, picture)
  return page
}

type Event = { stage: string; ideas?: { name: string; idea: string; picture: string }[]; canAskAgain?: boolean }
const events = (page: Page): Promise<Event[]> => page.evaluate(() => (window as unknown as { events: Event[] }).events)
const choose = (page: Page, choice: unknown): Promise<void> =>
  page.evaluate((c) => {
    const w = window as unknown as { api: { pickIdea: (id: string, c: unknown) => Promise<void> }; jobId: string }
    return w.api.pickIdea(w.jobId, c)
  }, choice)
async function picks(page: Page, count: number): Promise<Event[]> {
  const asked = async (): Promise<Event[]> => (await events(page)).filter((e) => e.stage === 'pick-idea')
  await expect.poll(async () => (await asked()).length, { timeout: 40_000 }).toBe(count)
  return asked()
}
const done = (page: Page): Promise<void> => expect.poll(async () => (await events(page)).at(-1)?.stage, { timeout: 90_000 }).toBe('done')
const jobDir = (): string => join(dirs!.userData, 'jobs', readdirSync(join(dirs!.userData, 'jobs'))[0])

test('3 ideas with a real frame each, and the picked one goes into the brief', async () => {
  test.setTimeout(150_000)
  const page = await make('review-ok')
  const [asked] = await picks(page, 1)
  expect(asked.ideas?.map((i) => i.name)).toEqual(['Idea 1', 'Idea 2', 'Idea 3'])
  expect(asked.canAskAgain).toBe(true)
  // Real pictures, all different
  const pictures = asked.ideas!.map((i) => i.picture)
  for (const picture of pictures) expect(picture).toMatch(/^data:image\/jpeg;base64,.{200}/)
  expect(new Set(pictures).size).toBe(3)
  // Nothing is made until the user answers, and nonsense is no answer
  await choose(page, 7)
  await choose(page, '../x')
  expect(fakeClaudeCalls(dirs!)).toEqual(['ideas'])

  await choose(page, 1)
  await done(page)
  expect(fakeClaudeCalls(dirs!)).toEqual(['ideas', 'make'])
  expect(JSON.parse(readFileSync(join(jobDir(), 'brief.json'), 'utf8')).pickedIdea).toEqual({ name: 'Idea 2', idea: 'What happens in 2', frame: 'idea-2/index.html' })
  for (const file of ['CLAUDE.md', 'AGENTS.md']) expect(readFileSync(join(jobDir(), file), 'utf8')).toContain('## The idea is picked')
  expect(existsSync(join(jobDir(), 'IDEAS.md'))).toBe(false)
})

test('3 new ones, only once, then "Pick for me" takes the first of the new ones', async () => {
  test.setTimeout(150_000)
  const page = await make('review-ok')
  await picks(page, 1)
  await choose(page, 'new')
  const asked = await picks(page, 2)
  expect(asked[1].ideas?.map((i) => i.name)).toEqual(['Idea 4', 'Idea 5', 'Idea 6'])
  expect(asked[1].canAskAgain).toBe(false)
  await choose(page, 'any')
  await done(page)
  expect(fakeClaudeCalls(dirs!)).toEqual(['ideas', 'ideas', 'make'])
  expect(JSON.parse(readFileSync(join(jobDir(), 'brief.json'), 'utf8')).pickedIdea.name).toBe('Idea 4')
})

test('skipping while the ideas are being made stops that AI and makes the video', async () => {
  test.setTimeout(150_000)
  const page = await make('ideas-wait')
  await expect.poll(() => fakeClaudeCalls(dirs!), { timeout: 30_000 }).toEqual(['ideas'])
  await choose(page, 'skip')
  await done(page)
  expect(fakeClaudeCalls(dirs!)).toEqual(['ideas', 'make'])
  expect(readFileSync(join(jobDir(), 'CLAUDE.md'), 'utf8')).not.toContain('## The idea is picked')
})

test('skipping the 3 new ones makes the video too, and does not ask again', async () => {
  test.setTimeout(150_000)
  const page = await make('ideas-wait-again')
  await picks(page, 1)
  await choose(page, 'new')
  await expect.poll(() => fakeClaudeCalls(dirs!), { timeout: 30_000 }).toEqual(['ideas', 'ideas'])
  await choose(page, 'skip')
  await done(page)
  await picks(page, 1)
  expect(fakeClaudeCalls(dirs!)).toEqual(['ideas', 'ideas', 'make'])
})

test('the page crashes while Wrenn waits for an answer: the video is still made', async () => {
  test.setTimeout(150_000)
  const page = await make('review-ok')
  await picks(page, 1)
  await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer())
  await expect.poll(() => readdirSync(dirs!.output).filter((f) => f.endsWith('.mp4')).length, { timeout: 90_000 }).toBe(1)
})

test("a plan without Opus still gets its 3 ideas, with Sonnet", async () => {
  test.setTimeout(150_000)
  const page = await make('no-opus')
  await picks(page, 1)
  await choose(page, 0)
  await done(page)
  expect(fakeClaudeCalls(dirs!)).toEqual(['no opus', 'ideas', 'make'])
})

test('ideas that go wrong never cost the user their video', async () => {
  test.setTimeout(150_000)
  const page = await make('ideas-fail')
  await done(page)
  expect((await events(page)).some((e) => e.stage === 'pick-idea')).toBe(false)
  expect(fakeClaudeCalls(dirs!)).toEqual(['ideas', 'make'])
})

test('cancel while Wrenn waits for an answer: no video', async () => {
  test.setTimeout(90_000)
  const page = await make('review-ok')
  await picks(page, 1)
  await page.evaluate(() => {
    const w = window as unknown as { api: { cancelJob: (id: string) => Promise<void> }; jobId: string }
    return w.api.cancelJob(w.jobId)
  })
  await expect.poll(async () => (await events(page)).at(-1)?.stage).toBe('cancelled')
  await page.waitForTimeout(3000)
  expect(fakeClaudeCalls(dirs!)).toEqual(['ideas'])
  expect(readdirSync(dirs!.output)).toEqual([])
})

test('cleanIdeas: 3 short plain lines, or nothing', () => {
  const idea = { name: 'Paper  city\n', idea: '<b>Folds</b> up' }
  expect(cleanIdeas([idea, idea, idea, idea])).toEqual(Array(3).fill({ name: 'Paper city', idea: '‹b›Folds‹/b› up' }))
  expect(cleanIdeas([{ name: 'x'.repeat(99), idea: 'y'.repeat(999) }, idea, idea])?.[0]).toEqual({ name: 'x'.repeat(40), idea: 'y'.repeat(200) })
  // Never half an emoji
  expect(cleanIdeas([{ name: `${'x'.repeat(39)}🎉`, idea: 'Up' }, idea, idea])?.[0].name).toBe('x'.repeat(39))
  for (const bad of [undefined, {}, [idea, idea], [idea, idea, { idea: 'no name' }], [idea, idea, null]]) expect(cleanIdeas(bad)).toBeUndefined()
})

test('the ideas text: which pages to fill, and the ones the user already saw', () => {
  expect(ideaPage(1080, 1920)).toContain('width: 1080, height: 1920, fps: 30, duration: 1')
  expect(ideasText(1, [])).toContain('idea-3/index.html')
  expect(ideasText(1, [])).not.toContain('The user saw these')
  const again = ideasText(4, [{ name: 'Paper city', idea: 'Folds up' }])
  expect(again).toContain('idea-4/index.html')
  expect(again).toContain('- Paper city: Folds up')
})
