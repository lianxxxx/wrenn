// What Wrenn keeps of a finished video, so "Fix this" can change it later: how it was made, and a
// copy of the scene of every version. It sits next to the job folder, where the AI can't reach it.

import { createHash } from 'crypto'
import { cp, mkdir, readFile, rm } from 'fs/promises'
import { existsSync } from 'fs'
import { join } from 'path'

import type { JobRequest, MusicChoice } from '../../preload'
import type { SongMap } from '../audio/songMap'
import type { AiId } from '../../shared/models'
import { writeJsonFile } from '../jsonFile'
import { jobsDir } from './folder'
import type { RunningJob } from './job'

export type KeptVersion = {
  scenes: number[]
  // The sound of this version. song: the file name of the Wrenn song it got.
  music: MusicChoice
  vibe: JobRequest['vibe']
  song?: string
  map?: SongMap
  ownSongFile?: string
}

const KEEP = ['size', 'brandName', 'duration', 'length', 'voice', 'ownVoiceFile', 'aiVoice', 'voiceSubtitles', 'talk', 'model', 'showreel', 'watermark', 'keep'] as const
export type KeptJob = Pick<RunningJob, (typeof KEEP)[number]> & { ai: AiId; versions: KeptVersion[] }

export const keptFolder = (jobId: string): string => join(jobsDir(), `${jobId}-kept`)
export const versionScene = (jobId: string, version: number): string => join(keptFolder(jobId), `v${version}`, 'scene')

/** Saves the version that was just made. Returns its number, or undefined when it couldn't. */
export async function keepThisVersion(job: RunningJob): Promise<number | undefined> {
  try {
    const kept = job.fix ? await readKept(job.id) : undefined
    if (job.fix && !kept) return undefined
    const { music, vibe, song, map, ownSongFile } = job
    // From the first song, and never changed: the cuts stay on these beats, also after "No music"
    if (map) job.keep ??= { beat: map.beat, bigHit: map.bigHit, lastNote: map.lastNote }
    const versions = [...(kept?.versions ?? []), { scenes: job.scenes ?? [], music, vibe, song, map, ownSongFile }]
    const folder = versionScene(job.id, versions.length)
    await rm(folder, { recursive: true, force: true })
    await mkdir(folder, { recursive: true })
    await cp(join(job.dir, 'scene'), folder, { recursive: true })
    const how = Object.fromEntries(KEEP.map((key) => [key, job[key]])) as Pick<RunningJob, (typeof KEEP)[number]>
    const all: KeptJob = { ...how, ai: job.helper.id, versions }
    // Written last: a version only counts once its files are there
    await writeJsonFile(join(keptFolder(job.id), 'job.json'), all)
    return versions.length
  } catch (error) {
    // The video is fine, it just can't be changed later
    console.error(`Could not keep the working files of job ${job.id}:`, error)
    return undefined
  }
}

/** Undefined when the working files are gone (too old, or never kept) */
export async function readKept(jobId: string): Promise<KeptJob | undefined> {
  if (!existsSync(join(jobsDir(), jobId))) return undefined
  try {
    return JSON.parse(await readFile(join(keptFolder(jobId), 'job.json'), 'utf8')) as KeptJob
  } catch {
    return undefined
  }
}

/** Where the AI voice of this exact script and speaker is kept, once ElevenLabs has read it */
export async function keptVoice(job: RunningJob): Promise<string | undefined> {
  const script = await readFile(join(job.dir, 'scene', 'voice.json')).catch(() => undefined)
  if (!script) return undefined
  const name = createHash('sha256').update(script).update(job.aiVoice ?? '').digest('hex').slice(0, 16)
  return join(keptFolder(job.id), `voice-${name}.wav`)
}
