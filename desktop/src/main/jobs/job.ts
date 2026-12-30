// A running job: what Wrenn keeps in memory for it, and how it tells the screen about its progress.

import { powerSaveBlocker, type WebContents } from 'electron'

import type { IdeaChoice, JobEvent, JobRequest, MusicChoice, SizeId } from '../../preload'
import type { KeepTiming, SongMap } from '../audio/songMap'
import type { AiHelper, AiRun } from '../ai'
import { estimate, type EtaStage, type SoundKind, type StageTimes } from '../eta'
import { notifyJobEnd } from '../notify'
import { recordRun } from '../timings'
import type { FixRequest } from '../../shared/fixes'
import type { SubtitleSettings } from '../../shared/subtitles'
import type { Line } from '../subtitles/lines'

import type { CheckedRequest } from './request'

export const VIDEO_EXTS = ['.mp4', '.webm', '.mov']

export const POLL_MS = 2000

// What we keep in memory for each job that is still waiting or rendering
export type RunningJob = {
  id: string
  dir: string
  size: SizeId
  // The brand name the user typed: the video's title, the start of its file name and the notification
  brandName: string
  // For the sound: where the music comes from, the vibe, and the length in seconds
  music: MusicChoice
  vibe: JobRequest['vibe']
  duration: number
  // Only for music "own": the song copied into the job folder
  ownSongFile?: string
  // The voiceover: none, the user's own (copied into the job folder), or the AI voice
  voice: CheckedRequest['voice']
  ownVoiceFile?: string
  aiVoice?: CheckedRequest['aiVoice']
  // Subtitles of the voiceover, burned in after the render
  voiceSubtitles?: boolean
  // "Talk + subtitles": the talk copied into the job folder, video or voice only, and how the
  // subtitles look. lines are filled in once Wrenn wrote down the talk.
  talk?: { file: string; kind: 'video' | 'audio'; subtitles: SubtitleSettings; lines?: Line[] }
  // Recordings in assets/ (file names) to convert before the AI starts. Empty for most jobs.
  toConvert: string[]
  // The window that started the job: progress goes back to it
  sender: WebContents
  timer?: NodeJS.Timeout
  // Stops the render when the user cancels
  abort: AbortController
  // True while we read done.json or render, so the timer doesn't start a second render
  busy: boolean
  // How many checks in a row found done.json but couldn't read it
  badDoneChecks?: number
  // The AI that makes this video (Claude Code or Codex), and the model picked in Settings
  helper: AiHelper
  model: string
  // The AI's run (a background program, or the free AI inside Wrenn), while it's working
  ai?: AiRun
  // Look check on for this job (from Settings when it started), and whether it has run yet
  lookCheck: boolean
  lookChecked?: boolean
  // Made with the v2 brief (showreelBrief.ts): up to 3 looking rounds, and its idea is remembered
  showreel: boolean
  idea?: string
  // When its scenes start, in seconds (the AI says so in done.json), for "Fix this"
  scenes?: number[]
  // Only when this job changes a finished video (fix.ts)
  fix?: FixRequest
  // The exact Wrenn song (file name) to use again, or the one to stay away from
  song?: string
  notSong?: string
  // The map of the song in this version, and the moments the scenes were built on: another song
  // has to land on those too (fix.ts)
  map?: SongMap
  keep?: KeepTiming
  // "Three ideas first" (ideasFirst.ts): on for this job, what to do with the user's tap, and
  // whether they already asked for 3 new ones
  ideasFirst: boolean
  ideaChoice?: (choice: IdeaChoice) => void
  askedForNewIdeas?: boolean
  // Shown on the Done screen when the plan didn't have the picked model
  modelNote?: string
  // The Wrenn logo on the last second (from Settings when it started)
  watermark: boolean
  // A copy of the scene from before the look check, put back if the check goes wrong
  firstVersion?: string
  // For the progress bar (see eta.ts): the video length, the expected seconds per part,
  // which part is running and since when, and how long the finished parts took
  length: JobRequest['length']
  times: StageTimes
  startedAt: number
  part: EtaStage
  partStartedAt: number
  partTimes: Partial<StageTimes>
  // The last progress event, sent again by the ticker
  lastEvent?: Omit<JobEvent, 'jobId'>
  ticker?: NodeJS.Timeout
  // Keeps the computer from going to sleep while the video is made (Electron's powerSaveBlocker id).
  // A video takes about 20 minutes, and sleeping in the middle can lose it. The screen may turn off.
  awake: number
}

// Which part of the time estimate each screen stage is
const PARTS: Partial<Record<JobEvent['stage'], EtaStage>> = {
  'waiting-for-claude': 'claude',
  'checking-look': 'look',
  rendering: 'render',
  'recording-voice': 'voice',
  'adding-sound': 'sound'
}

export const jobs = new Map<string, RunningJob>()

// Job folders where a cancelled job may still be stopping. "Fix this" waits for them, so two runs
// never work in one folder.
export const stopping = new Set<string>()

export function send(job: RunningJob, event: Omit<JobEvent, 'jobId'>): void {
  // lookCheck tells the screen to show the "Checking how it looks" step
  // aiVoice tells it to show the "Recording the voice" step
  // preparing tells it to show "Getting your files ready"
  // talk tells it to show "Listening to your talk" and "Adding the subtitles"
  const full: JobEvent = { jobId: job.id, ...event, lookCheck: job.lookCheck, aiVoice: job.voice === 'ai', preparing: job.toConvert.length > 0, talk: !!job.talk, voiceSubtitles: !!job.voiceSubtitles && !job.talk, fixing: !!job.fix, size: job.size }

  // Progress events also carry how far along the whole video is and the time left
  const part = PARTS[event.stage]
  if (part) {
    const now = Date.now()
    // A new part started: remember how long the last one took
    if (part !== job.part) {
      job.partTimes[job.part] = (now - job.partStartedAt) / 1000
      job.part = part
      job.partStartedAt = now
    }
    job.lastEvent = event
    const eta = estimate({
      stage: part,
      times: job.times,
      elapsed: (now - job.startedAt) / 1000,
      stageElapsed: (now - job.partStartedAt) / 1000,
      frame: event.frame,
      total: event.total
    })
    full.progress = eta.progress
    full.secondsLeft = Math.round(eta.secondsLeft)
  }

  // The window may have been closed while we worked
  if (!job.sender.isDestroyed()) job.sender.send('job-event', full)
  // A Windows notification if the user is in another app (see notify.ts)
  if (event.stage === 'done' || event.stage === 'failed') {
    notifyJobEnd(job.sender, event.stage === 'done', job.brandName)
  }
}

// Stop the timers and forget the job
export function finish(job: RunningJob): void {
  if (job.timer) clearInterval(job.timer)
  if (job.ticker) clearInterval(job.ticker)
  powerSaveBlocker.stop(job.awake)
  // A cancelled job can end after "Fix this" already started a new one with the same id
  if (jobs.get(job.id) === job) jobs.delete(job.id)
}

// An ElevenLabs song makes the sound part much slower, so it's timed on its own
export function soundKind(music: MusicChoice): SoundKind {
  return music === 'elevenlabs' ? 'elevenlabs' : 'other'
}

// Saves how long each part of a finished video took, for the next time estimate
export function saveTimings(job: RunningJob): void {
  // A change on a finished video says nothing about how long a new one takes
  if (job.fix) return
  const { claude, look, render, voice } = job.partTimes
  if (job.part !== 'sound' || claude === undefined || render === undefined) return
  const sound = (Date.now() - job.partStartedAt) / 1000
  void recordRun(job.length, {
    claude,
    render,
    sound,
    // Only when the look check ran
    ...(look !== undefined ? { look } : {}),
    // Only when ElevenLabs read an AI voiceover. A voice step that failed right away
    // (no script, wrong key) took almost no time and would make the next guess too short.
    ...(voice !== undefined && voice >= 3 ? { voice } : {}),
    ...(job.showreel ? { showreel: true } : {}),
    kind: soundKind(job.music),
    ai: job.helper.id
  })
}
