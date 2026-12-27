// Opens the free AI's scene for real before its video counts as done (see SceneKeeper in loop.ts).
// Apart from loop.ts because this needs Electron, and the loop's tests run without it.

import { readFileSync } from 'fs'
import { join } from 'path'

import { checkScene, type SceneCheckOptions, type SceneProblems } from '../../render/render'
import { stillTimes } from '../../stillTimes'

// Same sizes as Wrenn.canvas in the templates' wrenn.js
const SIZES: Record<string, { width: number; height: number }> = {
  reels: { width: 1080, height: 1920 },
  feed: { width: 1080, height: 1350 },
  square: { width: 1080, height: 1080 },
  youtube: { width: 1920, height: 1080 }
}

// The size and length the user picked, from the job's brief.json
function expectedFrom(dir: string): SceneCheckOptions['expected'] {
  try {
    const brief = JSON.parse(readFileSync(join(dir, 'brief.json'), 'utf8')) as { size?: string; length?: unknown }
    const size = SIZES[brief.size ?? '']
    const duration = Number(brief.length)
    return size && duration > 0 ? { ...size, duration } : undefined
  } catch {
    return undefined
  }
}

export function checkFreeScene(dir: string, signal: AbortSignal): Promise<SceneProblems> {
  const expected = expectedFrom(dir)
  // Not the first still: a video may open on a plain color for a moment
  const times = stillTimes(expected?.duration ?? 15).slice(1)
  return checkScene({ sceneDir: join(dir, 'scene'), expected, times, signal })
}
