// Remembers how long the last few videos took, so the progress screen can say
// "About 4 min left". File: <userData>\timings.json, next to settings.json.
// Only seconds per part and the video length: nothing about the video itself,
// and it never leaves this computer.

import { app } from 'electron'
import { randomBytes } from 'crypto'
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
  type PastRun,
  type SoundKind,
  type StageTimes,
  type VideoLength
} from './eta'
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
  aiVoice = false
): Promise<StageTimes> {
  const timings = await readTimings()
  const times = averageTimes(timings[length], DEFAULT_TIMES[length], kind, ai)
  if (lookCheck) times.look = averageLook(timings[length], DEFAULT_LOOK_TIMES[length], ai)
  if (aiVoice) times.voice = averageVoice(timings[length], DEFAULT_VOICE_TIMES[length])
  return times
}

// Saves one finished video's times. Errors are ignored: this is only for the estimate.
export async function recordRun(length: VideoLength, run: PastRun): Promise<void> {
  // Each save gets its own temp file, so two videos finishing at once don't write the same one
  const target = timingsPath()
  const temp = `${target}.${randomBytes(6).toString('hex')}.tmp`
  try {
    const timings = await readTimings()
    timings[length] = addRun(timings[length], run)
    await fs.mkdir(app.getPath('userData'), { recursive: true })
    await fs.writeFile(temp, JSON.stringify(timings, null, 2), 'utf8')
    await fs.rename(temp, target)
  } catch (error) {
    console.error('Could not save video timings:', error)
    // Don't leave a half-written temp file behind
    await fs.rm(temp, { force: true }).catch(() => {})
  }
}
