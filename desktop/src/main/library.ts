// The video library: every finished MP4 in Videos\Wrenn.
// No database: each video can have a small "sidecar" file next to it
// ("my video.mp4.json") that remembers what kind of video it is and its size.

import { app } from 'electron'
import { mkdirSync, promises as fs } from 'fs'
import { basename, join } from 'path'

import type { SizeId, VideoInfo } from '../preload'
import type { PostCaption } from '../shared/caption'
import { cleanCaption } from './caption'

// Every video size. jobs/ uses it too, to check the size a new job asks for.
export const SIZES: SizeId[] = ['reels', 'feed', 'square', 'youtube']

// What the sidecar file holds
type Sidecar = {
  kind: 'template' | 'edit'
  size: SizeId
  createdAt: string
  // The brand name, shown as the video's title. Older videos don't have one.
  title?: string
  // True when the Wrenn logo was put on its last second. Older videos don't say.
  watermark?: boolean
  // The text to post with it (caption.ts). Older videos and edits don't have one.
  caption?: PostCaption
  // Its working files (jobs/kept.ts) and which version it is, for "Fix this"
  job?: JobVersion
}

// A job id looks like "1762500000000-a1b2c3" (time + short random part)
export const JOB_ID = /^\d{13}-[0-9a-f]{6}$/
export type JobVersion = { id: string; version: number }

// The sidecar is a plain file anyone could change
function cleanJob(value: unknown): JobVersion | undefined {
  const { id, version } = (value ?? {}) as Partial<JobVersion>
  return typeof id === 'string' && JOB_ID.test(id) && Number.isInteger(version) && version! > 0 ? { id, version: version! } : undefined
}

// Where Wrenn saves videos. Makes the folder if it isn't there yet.
export function outputDir(): string {
  // Test-only: Playwright tests use a temp folder, so they never write in the real Videos folder
  const dir = process.env.WRENN_TEST_OUTPUT_DIR || join(app.getPath('videos'), 'Wrenn')
  try {
    mkdirSync(dir, { recursive: true })
  } catch (error) {
    // For example a Videos folder on a drive that isn't plugged in
    console.error('Could not open the videos folder:', error)
    throw new Error("Wrenn can't open your Videos folder. Check that its drive is connected, then try again.")
  }
  return dir
}

function sidecarPath(videoPath: string): string {
  return `${videoPath}.json`
}

function toVideoInfo(filePath: string, data: Sidecar): VideoInfo {
  const fileName = basename(filePath)
  return {
    id: fileName,
    fileName,
    filePath,
    url: `wrenn-media://video/${encodeURIComponent(fileName)}`,
    kind: data.kind,
    size: data.size,
    createdAt: data.createdAt,
    title: data.title,
    caption: data.caption,
    job: data.job
  }
}

// Saves the sidecar for a new video and returns its library entry
export async function addVideo(info: {
  filePath: string
  kind: 'template' | 'edit'
  size: SizeId
  title?: string
  createdAt: Date
  watermark: boolean
  caption?: PostCaption
  job?: JobVersion
}): Promise<VideoInfo> {
  const data: Sidecar = {
    kind: info.kind,
    size: info.size,
    createdAt: info.createdAt.toISOString(),
    title: info.title?.trim() || undefined,
    watermark: info.watermark,
    caption: info.caption,
    job: info.job
  }
  await fs.writeFile(sidecarPath(info.filePath), JSON.stringify(data, null, 2), 'utf8')
  return toVideoInfo(info.filePath, data)
}

// Old test videos have no sidecar, so guess the size from words in the file name.
// Reading the real width and height would mean opening every video: too slow for a list.
function guessSize(fileName: string): SizeId {
  const name = fileName.toLowerCase()
  return SIZES.find((size) => name.includes(size)) ?? 'reels'
}

// Reads a sidecar if there is one and it looks right. Otherwise returns null.
async function readSidecar(videoPath: string): Promise<Partial<Sidecar> | null> {
  try {
    const parsed = JSON.parse(await fs.readFile(sidecarPath(videoPath), 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

/**
 * True when this is a video Wrenn made with its logo on the last second. Older videos don't say,
 * and the logo (then a label) was on by default, so they count as having it.
 */
export async function hasWrennMark(videoPath: string): Promise<boolean> {
  const sidecar = await readSidecar(videoPath)
  return sidecar !== null && sidecar.watermark !== false
}

/**
 * The full path of a video in the output folder, from its file name (what the screens know).
 * Throws for anything else: a path, another folder, a file that isn't there.
 */
export async function videoPathFor(fileName: unknown): Promise<string> {
  if (typeof fileName !== 'string' || basename(fileName) !== fileName || !fileName.toLowerCase().endsWith('.mp4')) {
    throw new Error("Couldn't find that video.")
  }
  const filePath = join(outputDir(), fileName)
  const stats = await fs.stat(filePath).catch(() => null)
  if (!stats?.isFile()) throw new Error("Couldn't find that video.")
  return filePath
}

/** The job and version of a video in the library, or undefined when Wrenn doesn't know */
export async function jobOfVideo(fileName: unknown): Promise<JobVersion | undefined> {
  return cleanJob((await readSidecar(await videoPathFor(fileName)))?.job)
}

// The launch pack's folder for a video: "Trackr 2026-11-07 14-03-22 launch pack", next to it.
// listVideos only reads .mp4 files right in the output folder, so it never shows up as a video.
export function launchPackFolder(videoPath: string): string {
  return join(outputDir(), `${basename(videoPath).replace(/\.mp4$/i, '')} launch pack`)
}

// Every .mp4 directly inside the output folder, newest first
export async function listVideos(): Promise<VideoInfo[]> {
  const dir = outputDir()
  let names: string[]
  try {
    names = await fs.readdir(dir)
  } catch {
    return []
  }

  const videos: VideoInfo[] = []
  for (const fileName of names) {
    if (!fileName.toLowerCase().endsWith('.mp4')) continue
    const filePath = join(dir, fileName)
    try {
      const stats = await fs.stat(filePath)
      if (!stats.isFile()) continue

      const sidecar = await readSidecar(filePath)
      // Use each sidecar field only if it's valid, otherwise fall back to a guess
      const kind = sidecar?.kind === 'edit' || sidecar?.kind === 'template' ? sidecar.kind : 'template'
      const size = sidecar?.size && SIZES.includes(sidecar.size) ? sidecar.size : guessSize(fileName)
      const createdAt =
        typeof sidecar?.createdAt === 'string' && !isNaN(Date.parse(sidecar.createdAt))
          ? sidecar.createdAt
          : stats.mtime.toISOString()

      const title = typeof sidecar?.title === 'string' && sidecar.title.trim() ? sidecar.title.trim().slice(0, 80) : undefined

      // Checked again: the sidecar is a plain file anyone could change
      const caption = cleanCaption(sidecar?.caption) ?? undefined

      videos.push(toVideoInfo(filePath, { kind, size, createdAt, title, caption, job: cleanJob(sidecar?.job) }))
    } catch {
      // Can't read this file (locked, deleted mid-scan): skip it
    }
  }

  // Newest first
  videos.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  return videos
}
