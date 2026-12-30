// What Wrenn keeps of a finished video, so "Fix this" can change it later: how it was made, and a
// copy of the scene of every version. It sits next to the job folder, where the AI can't reach it.

import { cp, mkdir, readFile, rm } from 'fs/promises'
import { existsSync } from 'fs'
import { join } from 'path'

import type { JobRequest, MusicChoice } from '../../preload'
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
  ownSongFile?: string
}

export type KeptJob = Pick<
  RunningJob,
  'size' | 'brandName' | 'duration' | 'length' | 'voice' | 'ownVoiceFile' | 'aiVoice' | 'voiceSubtitles' | 'talk' | 'model' | 'showreel' | 'watermark'
> & { ai: AiId; versions: KeptVersion[] }

export const keptFolder = (jobId: string): string => join(jobsDir(), `${jobId}-kept`)
export const versionScene = (jobId: string, version: number): string => join(keptFolder(jobId), `v${version}`, 'scene')

/** Saves the version that was just made. Returns its number, or undefined when it couldn't. */
export async function keepThisVersion(job: RunningJob, song: string | undefined): Promise<number | undefined> {
  try {
    const kept = job.fix ? await readKept(job.id) : undefined
    if (job.fix && !kept) return undefined
    const { size, brandName, duration, length, voice, ownVoiceFile, aiVoice, voiceSubtitles, talk, model, showreel, watermark, music, vibe, ownSongFile } = job
    const versions = [...(kept?.versions ?? []), { scenes: job.scenes ?? [], music, vibe, song, ownSongFile }]
    const folder = versionScene(job.id, versions.length)
    await rm(folder, { recursive: true, force: true })
    await mkdir(folder, { recursive: true })
    await cp(join(job.dir, 'scene'), folder, { recursive: true })
    const all: KeptJob = { size, brandName, duration, length, voice, ownVoiceFile, aiVoice, voiceSubtitles, talk, model, showreel, watermark, ai: job.helper.id, versions }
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

/** Is the voiceover script still the one of the version before? */
export async function sameScript(job: RunningJob): Promise<boolean> {
  const kept = await readKept(job.id)
  if (!kept) return false
  const read = (folder: string): Promise<string> => readFile(join(folder, 'voice.json'), 'utf8').catch(() => '')
  // voice/ai.wav is what ElevenLabs read last, so only the newest version counts
  return (await read(join(job.dir, 'scene'))) === (await read(versionScene(job.id, kept.versions.length)))
}
