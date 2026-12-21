// Undo and redo for the editor. Keeps copies of the parts of the edit the user changes
// (cuts, sounds, volume, look, size, subtitles), not the video or where they are in it.
//
// Changes that come quickly one after another (dragging a clip sends many) count as one step,
// so one Undo takes back the whole drag.

import { useCallback, useRef, useState } from 'react'
import type { EditDraft } from './data'

type Snapshot = Pick<EditDraft, 'timeline' | 'cleanAudio' | 'look' | 'size' | 'subtitles'>

const KEYS = ['timeline', 'cleanAudio', 'look', 'size', 'subtitles'] as const
// Changes closer together than this are one step
const GROUP_MS = 600
// Oldest steps are dropped after this many
const MAX_STEPS = 100

function snapshot(d: EditDraft): Snapshot {
  return { timeline: d.timeline, cleanAudio: d.cleanAudio, look: d.look, size: d.size, subtitles: d.subtitles }
}

/** True if these changes are part of the edit itself (not the open tab or the playhead) */
export function changesEdit(changes: Partial<EditDraft>): boolean {
  return KEYS.some((k) => k in changes)
}

export function useEditHistory(current: EditDraft, setDraft: (d: EditDraft) => void) {
  const past = useRef<Snapshot[]>([])
  const future = useRef<Snapshot[]>([])
  const lastChange = useRef(0)
  // Bumped so the Undo and Redo buttons update
  const [, setVersion] = useState(0)
  const latest = useRef(current)
  latest.current = current

  /** Call before a change to the edit: remembers how it was */
  const record = useCallback(() => {
    const now = Date.now()
    // A video that's still being read has no edit yet: nothing to go back to
    if (!latest.current.timeline) return
    if (now - lastChange.current > GROUP_MS) {
      past.current.push(snapshot(latest.current))
      if (past.current.length > MAX_STEPS) past.current.shift()
      setVersion((v) => v + 1)
    }
    lastChange.current = now
    if (future.current.length) {
      future.current = []
      setVersion((v) => v + 1)
    }
  }, [])

  const move = useCallback(
    (from: { current: Snapshot[] }, to: { current: Snapshot[] }) => {
      const step = from.current.pop()
      if (!step) return
      to.current.push(snapshot(latest.current))
      lastChange.current = 0
      setDraft({ ...latest.current, ...step })
      setVersion((v) => v + 1)
    },
    [setDraft]
  )

  /** The next change starts its own step (adding or deleting something is never part of a drag or typing) */
  const step = useCallback(() => {
    lastChange.current = 0
  }, [])

  const undo = useCallback(() => move(past, future), [move])
  const redo = useCallback(() => move(future, past), [move])

  /** A different video (or a fresh start): the old steps don't apply */
  const reset = useCallback(() => {
    past.current = []
    future.current = []
    lastChange.current = 0
    setVersion((v) => v + 1)
  }, [])

  return { record, undo, redo, reset, step, canUndo: past.current.length > 0, canRedo: future.current.length > 0 }
}
