// Keeps the editor's work between app opens: one file, <userData>\edit-draft.json.
//
// The screen sends the draft a moment after each change. We keep it as it came (it's the
// screen's own data), with a few checks: it must be a small object with a real video path.
//
// The draft's files (the video and its voice and music clips) are the only files on the disk
// that wrenn-media://file/... may play (see media.ts). The list only grows while the app is open:
// a clip deleted and brought back with Undo must still play, and Done's Before and after plays
// the edit's video after the draft moved on.

import { app } from 'electron'
import { promises as fs, statSync } from 'fs'
import { join, resolve } from 'path'

import { isNetworkPath } from './edit/run'
import { writeJsonFile } from './jsonFile'

// A draft is a few KB. Anything near this is a mistake, so it isn't saved.
const MAX_BYTES = 1_000_000

type Clip = { file?: unknown }
type Draft = { videoPath: string; timeline?: { voice?: Clip[]; sound?: Clip[] } } & Record<string, unknown>

// The files wrenn-media://file/ may play, as full lower-case paths
let allowed = new Set<string>()
// One save at a time, in order, so an older draft can't land after a newer one
let queue: Promise<unknown> = Promise.resolve()

function draftPath(): string {
  return join(app.getPath('userData'), 'edit-draft.json')
}

function key(path: string): string {
  return resolve(path).toLowerCase()
}

// A real file on this computer (not a network path)
function isLocalFile(value: unknown): value is string {
  if (typeof value !== 'string' || !value || isNetworkPath(value)) return false
  try {
    return statSync(value).isFile()
  } catch {
    return false
  }
}

function asDraft(value: unknown): Draft | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const d = value as Draft
  return typeof d.videoPath === 'string' && d.videoPath !== '' && !isNetworkPath(d.videoPath) ? d : null
}

function clipsOf(draft: Draft): Clip[] {
  const t = draft.timeline
  if (!t || typeof t !== 'object') return []
  return [...(Array.isArray(t.voice) ? t.voice : []), ...(Array.isArray(t.sound) ? t.sound : [])]
}

function allow(draft: Draft | null): void {
  const next = new Set(allowed)
  if (draft) {
    // Only real files on this computer: never a network path (opening one makes Windows sign in there)
    if (isLocalFile(draft.videoPath)) next.add(key(draft.videoPath))
    for (const clip of clipsOf(draft)) if (isLocalFile(clip?.file)) next.add(key(clip.file))
  }
  allowed = next
}

/** True if this file belongs to the saved edit, so the editor may play it */
export function isDraftFile(path: string): boolean {
  return allowed.has(key(path))
}

/** The saved edit, or null. A draft whose video is gone is deleted. Clips whose file is gone are left out. */
export async function loadEditDraft(): Promise<unknown> {
  let draft: Draft | null = null
  try {
    draft = asDraft(JSON.parse(await fs.readFile(draftPath(), 'utf8')))
  } catch {
    // No draft yet, or a broken file
  }
  if (draft && !isLocalFile(draft.videoPath)) {
    await clearEditDraft()
    return null
  }
  if (draft?.timeline && typeof draft.timeline === 'object') {
    const t = draft.timeline
    if (Array.isArray(t.voice)) t.voice = t.voice.filter((c) => isLocalFile(c?.file))
    if (Array.isArray(t.sound)) t.sound = t.sound.filter((c) => isLocalFile(c?.file))
  }
  allow(draft)
  return draft
}

/** Saves the editor's draft. Returns false if it was turned down. */
export function saveEditDraft(value: unknown): Promise<boolean> {
  const run = async (): Promise<boolean> => {
    const draft = asDraft(value)
    if (!draft) return false
    if (JSON.stringify(draft).length > MAX_BYTES) return false
    await writeJsonFile(draftPath(), draft)
    allow(draft)
    return true
  }
  const result = queue.then(run, run)
  queue = result.catch(() => undefined)
  return result
}

/** Resolves once every save so far is on the disk (closing the app waits for it) */
export async function editDraftSaved(): Promise<void> {
  await queue
}

/** "Start over", or a new video: forget the saved edit */
export function clearEditDraft(): Promise<void> {
  const run = async (): Promise<void> => {
    await fs.rm(draftPath(), { force: true })
  }
  const result = queue.then(run, run)
  queue = result.catch(() => undefined)
  return result
}
