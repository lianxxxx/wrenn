// "Three ideas first": before the full video, the AI makes 3 different ideas with one real frame
// each. The user picks one, lets Wrenn pick, asks once for 3 new ones, or skips it.
// It never costs the user their video: if anything goes wrong here, the video is made without it.

import { nativeImage, powerSaveBlocker } from 'electron'
import { appendFile, copyFile, mkdir, readFile, rm, writeFile } from 'fs/promises'
import { join } from 'path'

import type { IdeaChoice, VideoIdea } from '../../preload'
import { parseAiJson } from '../aiJson'
import { IDEAS_PROMPT } from '../ai/review'
import { SIZE_PX } from '../edit/filters'
import { notifyIdeasReady } from '../notify'
import { renderStills } from '../render/render'

import { runAgain } from './aiRun'
import { type RunningJob, jobs, send } from './job'
import { cleanIdeas, ideaPage, ideasText } from './ideasText'

const IDEAS_TIME_LIMIT_MS = 15 * 60 * 1000

export async function chooseIdea(job: RunningJob): Promise<void> {
  // "Skip" stops the AI and the pictures, but not the job
  const skip = new AbortController()
  // The window closed or its page crashed, so nobody can answer: make the video anyway, like before
  const gone = new AbortController()
  const leave = (): void => gone.abort()
  job.sender.once('destroyed', leave)
  job.sender.once('render-process-gone', leave)
  try {
    let ideas = await makeIdeas(job, [], skip)
    for (;;) {
      if (!ideas || skip.signal.aborted || job.abort.signal.aborted) return
      const choice = await askTheUser(job, ideas, gone.signal)
      if (choice === 'skip' || job.abort.signal.aborted) return
      if (choice === 'new' && !job.askedForNewIdeas) {
        job.askedForNewIdeas = true
        // The second try didn't work out: the first 3 are still there to pick from
        const first = ideas
        ideas = (await makeIdeas(job, first, skip).catch(() => undefined)) ?? first
        continue
      }
      // "Pick for me": the AI puts its strongest idea first
      const index = typeof choice === 'number' ? choice : 0
      return await useIdea(job, ideas[index])
    }
  } catch (error) {
    if (!job.abort.signal.aborted) console.warn(`The ideas didn't work out for job ${job.id}, making the video without them:`, error)
  } finally {
    job.ideaChoice = undefined
    if (!job.sender.isDestroyed()) {
      job.sender.off('destroyed', leave)
      job.sender.off('render-process-gone', leave)
    }
    for (const file of ['done.json', 'ideas.json', 'IDEAS.md']) await rm(join(job.dir, file), { force: true }).catch(() => undefined)
  }
}

// Undefined when the user skipped, or the AI didn't get there
async function makeIdeas(job: RunningJob, seen: VideoIdea[], skip: AbortController): Promise<VideoIdea[] | undefined> {
  const { width, height } = SIZE_PX[job.size]
  const signal = AbortSignal.any([job.abort.signal, skip.signal])
  job.ideaChoice = (choice) => {
    if (choice === 'skip') skip.abort()
  }
  send(job, { stage: 'making-ideas' })
  // The new ones get their own folders, so the first 3 stay whole
  const first = seen.length + 1
  for (let n = first; n < first + 3; n++) {
    // Always a fresh folder: the AI could have put a link there that leads somewhere else
    await rm(join(job.dir, `idea-${n}`), { recursive: true, force: true })
    await mkdir(join(job.dir, `idea-${n}`), { recursive: true })
    await writeFile(join(job.dir, `idea-${n}`, 'index.html'), ideaPage(width, height), 'utf8')
  }
  await writeFile(join(job.dir, 'IDEAS.md'), ideasText(first, seen), 'utf8')
  for (const file of ['ideas.json', 'done.json']) await rm(join(job.dir, file), { force: true })
  const done = await runAgain(job, IDEAS_PROMPT, IDEAS_TIME_LIMIT_MS, signal)
  if (!done) return undefined

  const ideas = cleanIdeas(parseAiJson(await readFile(join(job.dir, 'ideas.json'))))
  if (!ideas) throw new Error('ideas.json does not have 3 ideas')
  return Promise.all(
    ideas.map(async (idea, i) => {
      const frame = join(job.dir, `idea-${first + i}`, 'frame')
      await rm(frame, { recursive: true, force: true })
      const [file] = await renderStills({ sceneDir: join(job.dir, `idea-${first + i}`), times: [0], outDir: frame, signal })
      const picture = nativeImage.createFromPath(file).resize({ width: width / 2, height: height / 2 })
      return { ...idea, folder: `idea-${first + i}`, picture: `data:image/jpeg;base64,${picture.toJPEG(85).toString('base64')}` }
    })
  )
}

function askTheUser(job: RunningJob, ideas: VideoIdea[], gone: AbortSignal): Promise<IdeaChoice> {
  if (gone.aborted) return Promise.resolve('any')
  // They may take hours to answer: let the computer sleep meanwhile
  powerSaveBlocker.stop(job.awake)
  return new Promise<IdeaChoice>((resolve) => {
    job.ideaChoice = resolve
    job.abort.signal.addEventListener('abort', () => resolve('skip'), { once: true })
    gone.addEventListener('abort', () => resolve('any'), { once: true })
    send(job, { stage: 'pick-idea', ideas, canAskAgain: !job.askedForNewIdeas })
    notifyIdeasReady(job.sender, job.brandName)
  }).finally(() => {
    if (!job.abort.signal.aborted) job.awake = powerSaveBlocker.start('prevent-app-suspension')
  })
}

async function useIdea(job: RunningJob, { name, idea, folder }: VideoIdea): Promise<void> {
  const briefFile = join(job.dir, 'brief.json')
  const brief = JSON.parse(await readFile(briefFile, 'utf8')) as Record<string, unknown>
  await writeFile(briefFile, JSON.stringify({ ...brief, pickedIdea: { name, idea, frame: `${folder}/index.html` } }, null, 2) + '\n', 'utf8')
  await appendFile(
    join(job.dir, 'CLAUDE.md'),
    `

## The idea is picked

The user looked at 3 frames and picked \`pickedIdea\` in \`brief.json\`. That is your one big idea now. Its page drew the frame they fell for: keep its world, colors, type and look, and make that frame a moment in the video, moving and even better. The other \`idea-\` folders are not used.
`,
    'utf8'
  )
  await copyFile(join(job.dir, 'CLAUDE.md'), join(job.dir, 'AGENTS.md'))
}

// What the user tapped. Anything else, or a job that isn't asking, is ignored.
export function pickIdea(jobId: unknown, choice: unknown): void {
  const job = typeof jobId === 'string' ? jobs.get(jobId) : undefined
  if (choice === 0 || choice === 1 || choice === 2 || choice === 'any' || choice === 'new' || choice === 'skip') job?.ideaChoice?.(choice)
}
