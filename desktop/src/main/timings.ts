// Remembers how long the last few videos took, so the progress screen can say
// "About 4 min left". File: <userData>\timings.json, next to settings.json.
// Only seconds per part and the video length: nothing about the video itself,
// and it never leaves this computer.

import { app } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'path'

import {
  addRun,
  averageLook,
  averageTimes,
  averageVoice,
  DEFAULT_LOOK_TIMES,
  DEFAULT_TIMES,
  DEFAULT_VOICE_TIMES,
  SHOWREEL_TIMES,
  type PastRun,
  type SoundKind,
  type StageTimes,
  type VideoLength
} from './eta'
import { writeJsonFile } from './jsonFile'
import type { AiId } from '../shared/models'

// Each run may say which kind of music it had ("kind"). Older files don't, and still load.
type TimingsFile = Partial<Record<VideoLength, PastRun[]>>

function timingsPath(): string {
  return join(app.getPath('userData'), 'timings.json')
}

// Keep only runs that look right (the file could be edited or broken)
function cleanRuns(value: unknown): PastRun[] {
  if (!Array.isArray(value)) return []
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 24 * 3600
  return value
    .filter((r) => r && ok(r.claude) && ok(r.render) && ok(r.sound))
    .map((r) => ({
      claude: r.claude,
      render: r.render,
      sound: r.sound,
      // Only runs with the look check on have it
      ...(ok(r.look) ? { look: r.look } : {}),
      // Only runs with the AI voice have it
      ...(ok(r.voice) ? { voice: r.voice } : {}),
      ...(r.showreel === true ? { showreel: true } : {}),
      kind: r.kind === 'elevenlabs' ? 'elevenlabs' : 'other',
      // Older runs have no "ai": they were all Claude
      ai: r.ai === 'codex' || r.ai === 'free' ? r.ai : 'claude'
    }))
}

async function readTimings(): Promise<TimingsFile> {
  try {
    const file = JSON.parse(await fs.readFile(timingsPath(), 'utf8'))
    if (!file || typeof file !== 'object') return {}
    const timings: TimingsFile = {}
    for (const length of Object.keys(DEFAULT_TIMES) as VideoLength[]) timings[length] = cleanRuns(file[length])
    return timings
  } catch {
    // No file yet, or a broken one: start fresh
    return {}
  }
}

// The expected seconds for each part of a video of this length, kind of music and AI.
// lookCheck: the look check is on, so its part gets a time too. aiVoice: same for the AI voice.
export async function expectedTimes(
  length: VideoLength,
  kind: SoundKind,
  ai: AiId,
  lookCheck = false,
  aiVoice = false,
  showreel = false
): Promise<StageTimes> {
  const timings = await readTimings()
  const guess = showreel ? SHOWREEL_TIMES[length] : DEFAULT_TIMES[length]
  // The AI parts only learn from runs with the same kind of brief, the rest from every run
  const sameBrief = timings[length]?.filter((run) => (run.showreel ?? false) === showreel)
  const times = averageTimes(timings[length], guess, kind, ai)
  times.claude = averageTimes(sameBrief, guess, kind, ai).claude
  if (lookCheck) times.look = averageLook(sameBrief, guess.look ?? DEFAULT_LOOK_TIMES[length], ai)
  if (aiVoice) times.voice = averageVoice(timings[length], DEFAULT_VOICE_TIMES[length])
  return times
}

// Saves one finished video's times. Errors are ignored: this is only for the estimate.
export async function recordRun(length: VideoLength, run: PastRun): Promise<void> {
  try {
    const timings = await readTimings()
    timings[length] = addRun(timings[length], run)
    await writeJsonFile(timingsPath(), timings)
  } catch (error) {
    console.error('Could not save video timings:', error)
  }
}
