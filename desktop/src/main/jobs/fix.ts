// "Fix this": one change on a finished video. Wrenn puts that version's scene back in the job
// folder, the AI changes only what was asked, Wrenn compares the frames of the other scenes, and
// the result becomes a new video next to the old one. Nothing the user has is ever replaced.

import { nativeImage, powerSaveBlocker, type WebContents } from 'electron'
import { cp, readFile, rm, writeFile } from 'fs/promises'
import { existsSync } from 'fs'
import { join } from 'path'

import { type FixInfo, type FixRequest, KEEP_DAYS } from '../../shared/fixes'
import { helperFor } from '../ai'
import { FIX_PROMPT, SHOWREEL_REVIEW_PROMPT } from '../ai/review'
import { jobOfVideo, outputDir } from '../library'
import { SIZE_PX } from '../edit/filters'
import { sleep } from '../sleep'
import { checkScene, renderStills } from '../render/render'
import { expectedTimes } from '../timings'

import { readyHelper, runAgain } from './aiRun'
import { finishVideo, PlainError } from './finish'
import { checkFix, cleanScenes, fixCheckText, fixRange, fixText, outsideTimes, type Range } from './fixText'
import { jobsDir } from './folder'
import { type RunningJob, jobs, send, soundKind, stopping } from './job'
import { keptFolder, readKept, versionScene } from './kept'
import { keepVersion, restoreFirstVersion } from './lookCheck'
import { songForBrief } from './showreelBrief'
import { takeLookPictures } from './lookPictures'

const FIX_TIME_LIMIT_MS = 20 * 60 * 1000
// First guess for the AI's part of a fix, in seconds: the change, then one look at it
const FIX_SECONDS = 420

const TOO_OLD = `Wrenn keeps the working files of a video for ${KEEP_DAYS} days. They're gone for this one, so it can't be changed this way anymore. You can still use "Edit this video".`

export async function fixInfo(video: unknown): Promise<FixInfo> {
  const from = await jobOfVideo(video)
  const kept = from && (await readKept(from.id))
  const version = kept?.versions[from!.version - 1]
  if (!kept || !version) return { can: 'old', scenes: [] }
  return { can: kept.showreel ? 'all' : 'music', aiName: helperFor(kept.ai).name, scenes: version.scenes }
}

export async function startFix(sender: WebContents, input: unknown): Promise<{ jobId: string }> {
  const fix = checkFix(input)
  const from = await jobOfVideo(fix.video)
  const kept = from && (await readKept(from.id))
  const version = kept?.versions[from!.version - 1]
  if (!from || !kept || !version || !existsSync(versionScene(from.id, from.version))) throw new Error(TOO_OLD)
  if (jobs.has(from.id)) throw new Error('Wrenn is still changing this video. Wait until it is done.')
  if (fix.kind !== 'music' && !kept.showreel) throw new Error('Only the music can be changed on this video.')
  outputDir()
  const helper = helperFor(kept.ai)
  // Changing the music needs no AI at all
  if (fix.kind !== 'music') await readyHelper(helper)

  const { versions: _versions, ai: _ai, ...same } = kept
  // A song ElevenLabs made is used again, not paid for again
  const madeSong = join(jobsDir(), from.id, 'music', 'elevenlabs.mp3')
  const music =
    fix.kind === 'music'
      ? { music: fix.vibe === 'none' ? ('none' as const) : ('wrenn' as const), vibe: fix.vibe === 'none' ? version.vibe : fix.vibe!, notSong: version.song }
      : // Also when ElevenLabs couldn't make a song back then: the version keeps the song it got
        version.song
        ? { music: 'wrenn' as const, vibe: version.vibe, song: version.song, map: version.map }
        : version.music === 'elevenlabs' && existsSync(madeSong)
        ? { music: 'own' as const, vibe: version.vibe, ownSongFile: madeSong }
        : { music: version.music, vibe: version.vibe, ownSongFile: version.ownSongFile, map: version.map }
  const times = await expectedTimes(kept.length, soundKind(music.music), kept.ai, false, kept.voice === 'ai', kept.showreel)
  // A cancelled change may need a moment to stop
  for (let i = 0; stopping.has(from.id) && i < 100; i++) await sleep(200)
  // Asked again after the waits above: two quick clicks must not start two AIs in one folder
  if (jobs.has(from.id) || stopping.has(from.id)) throw new Error('Wrenn is still changing this video. Wait until it is done.')
  const job: RunningJob = {
    ...same,
    ...music,
    id: from.id,
    dir: join(jobsDir(), from.id),
    helper,
    fix,
    scenes: version.scenes,
    toConvert: [],
    sender,
    abort: new AbortController(),
    busy: true,
    lookCheck: false,
    ideasFirst: false,
    times: { ...times, claude: fix.kind === 'music' ? 1 : FIX_SECONDS },
    startedAt: Date.now(),
    awake: powerSaveBlocker.start('prevent-app-suspension'),
    part: 'claude',
    partStartedAt: Date.now(),
    partTimes: {}
  }
  jobs.set(job.id, job)
  send(job, { stage: 'waiting-for-claude', message: 'Getting started' })
  job.ticker = setInterval(() => {
    if (job.lastEvent) send(job, job.lastEvent)
  }, 1000)
  void finishVideo(job, async () => {
    const scene = join(job.dir, 'scene')
    await rm(scene, { recursive: true, force: true })
    await cp(versionScene(job.id, from.version), scene, { recursive: true })
    if (fix.kind !== 'music') await changeTheScene(job, fix)
  })
  return { jobId: job.id }
}

async function changeTheScene(job: RunningJob, fix: FixRequest): Promise<void> {
  const range = fixRange(fix, job.scenes ?? [], job.duration)
  // Kept where the AI can't reach them
  const pictures = join(keptFolder(job.id), 'compare')
  try {
    const compare = range ? await takeBefore(job, range, pictures) : async (): Promise<number[]> => []
    await changeAndCheck(job, fix, range, compare)
  } finally {
    await rm(pictures, { recursive: true, force: true }).catch(() => undefined)
  }
}

async function changeAndCheck(job: RunningJob, fix: FixRequest, range: Range | undefined, compare: () => Promise<number[]>): Promise<void> {
  const { signal } = job.abort
  // What was already off (size, length) before the change doesn't count against it
  const offBefore = await sizeProblems(job)
  const sizeStays = async (): Promise<boolean> => (await sizeProblems(job)).every((problem) => offBefore.includes(problem))
  const failed = new PlainError(`${job.helper.name} couldn't make this change. Your video is still as it was.`)

  await writeFile(join(job.dir, 'FIX.md'), fixText(fix, range), 'utf8')
  await songInBrief(job)
  await rm(join(job.dir, 'done.json'), { force: true })
  send(job, { stage: 'waiting-for-claude', message: 'Making your change' })
  const first = await runAgain(job, FIX_PROMPT, FIX_TIME_LIMIT_MS)
  if (signal.aborted) return
  if (!first) throw failed

  // One look at the result, with the pictures of other parts that changed by accident
  send(job, { stage: 'waiting-for-claude', message: 'Checking your change' })
  let changed: number[] = []
  const opens = await takeLookPictures(job, true, async () => fixCheckText((changed = await compare())))
  if (opens && !changed.length && (await sizeStays())) await keepVersion(job)
  await rm(join(job.dir, 'done.json'), { force: true })
  const second = await runAgain(job, SHOWREEL_REVIEW_PROMPT, FIX_TIME_LIMIT_MS)
  if (signal.aborted) return

  const good = second && (await stillGood(job, compare, sizeStays))
  if (signal.aborted) return
  if (!good) {
    if (!job.firstVersion) throw changed.length ? new PlainError(`${job.helper.name} changed other parts of the video too, so Wrenn didn't use it. Your video is still as it was. Try again, or pick another change.`) : failed
    await restoreFirstVersion(job)
  }
  // The second look may not say where the scenes are: the first one did
  const scenes = cleanScenes((good && second.scenes) || first.scenes, job.duration)
  if (scenes.length > 1) job.scenes = scenes
}

// The version may have another song than the first one, with other hits
async function songInBrief(job: RunningJob): Promise<void> {
  if (!job.keep) return
  const file = join(job.dir, 'brief.json')
  try {
    const brief = JSON.parse(await readFile(file, 'utf8')) as object
    await writeFile(file, JSON.stringify({ ...brief, song: job.map ? songForBrief(job.map) : job.keep }, null, 2) + '\n', 'utf8')
  } catch (error) {
    console.warn(`Could not update brief.json of job ${job.id}:`, error)
  }
}

// Not the size or length the video has to be
async function sizeProblems(job: RunningJob): Promise<string[]> {
  const { wrong } = await checkScene({ sceneDir: join(job.dir, 'scene'), expected: { ...SIZE_PX[job.size], duration: job.duration }, times: [], signal: job.abort.signal })
  return wrong
}

// It opens at the right size and length, and the other scenes are the same pictures as before
async function stillGood(job: RunningJob, compare: () => Promise<number[]>, sizeStays: () => Promise<boolean>): Promise<boolean> {
  try {
    await renderStills({ sceneDir: join(job.dir, 'scene'), times: [job.duration / 2], outDir: join(job.dir, 'stills'), signal: job.abort.signal })
    return (await sizeStays()) && (await compare()).length === 0
  } catch (error) {
    console.warn(`The changed scene of job ${job.id} doesn't open:`, error)
    return false
  }
}

// Pictures of the parts that must not change. Returns a function that says which of them did.
async function takeBefore(job: RunningJob, range: Range, folder: string): Promise<() => Promise<number[]>> {
  const times = outsideTimes(range, job.duration)
  const pictures = (outDir: string): Promise<string[]> => renderStills({ sceneDir: join(job.dir, 'scene'), times, outDir, signal: job.abort.signal })
  await rm(folder, { recursive: true, force: true })
  const old = times.length ? await pictures(join(folder, 'before')) : []
  return async () => {
    if (!times.length) return []
    const now = await pictures(join(folder, 'after'))
    return times.filter((_, i) => !samePicture(old[i], now[i]))
  }
}

// The same code draws the same pixels: in a real 30 second video not one of these differed. So even
// one changed digit counts. The small room is for Chromium's own edge smoothing.
function samePicture(a: string, b: string): boolean {
  const [one, two] = [a, b].map((file) => nativeImage.createFromPath(file).resize({ width: 540 }).toBitmap())
  if (one.length !== two.length) return false
  let different = 0
  for (let i = 0; i < one.length; i += 4) {
    if (Math.abs(one[i] - two[i]) > 12 || Math.abs(one[i + 1] - two[i + 1]) > 12 || Math.abs(one[i + 2] - two[i + 2]) > 12) different++
  }
  return different <= 20
}
