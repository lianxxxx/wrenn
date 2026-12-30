// "Fix this": what the user can ask for on a finished video. Used by the screen and the main process.

import type { JobRequest } from '../preload'

export type FixKind = 'faster' | 'bigger-text' | 'opening' | 'scene' | 'music' | 'own'

export type FixRequest = {
  // The video's file name, as the library lists it
  video: string
  kind: FixKind
  // One line of the user's own words (only needed for "own")
  note?: string
  // Only with "scene": the second the user picked in the preview
  at?: number
  // Only with "music": another of Wrenn's songs with this vibe, or no music
  vibe?: JobRequest['vibe'] | 'none'
}

// What can still be changed on a video. "music": made by the free AI or a talk, so no AI changes.
// "old": its working files are gone.
export type FixInfo = { can: 'all' | 'music' | 'old'; aiName?: string; scenes: number[] }

export const FIX_NOTE_MAX = 200

/** How long Wrenn keeps the working files of a video */
export const KEEP_DAYS = 30
