// Edit my video: one edit job, from the request to the finished MP4 in Videos\Wrenn.
//
// Steps (each one sends an "edit-event" so the screen can follow):
// 1. reading: check the request and read the video (done before startEdit answers,
//    so a bad file gets a plain message right away)
// 2. cutting: find the pauses (ffmpeg silencedetect) and make the cut list
// 3. music: pick the song and find its first beat (audio/beats.ts)
// 4. saving: one ffmpeg run does everything else (filters.ts), written as .mp4.part,
//    then renamed to .mp4 and added to "Your videos"

import type { WebContents } from 'electron'
import { randomBytes } from 'crypto'
import { existsSync, statSync } from 'fs'
import { mkdtemp, readdir, rename, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { basename, extname, isAbsolute, join } from 'path'

import type { EditEvent, EditLook, EditRequest, SizeId, VideoInfo } from '../../preload'
import { AUDIO_EXTS } from '../../shared/limits'
import { isUsableSong, wrennSong } from '../audio'
import { beatPlan } from '../audio/beats'
import { DISK_FULL, isDiskFull } from '../diskFull'
import { addVideo, hasWrennMark, outputDir, SIZES } from '../library'
import { watermarkFile } from '../render/watermark'
import { getSettings } from '../settings'
import { parseSubtitleSettings, type SubtitleSettings } from '../../shared/subtitles'
import { clipStarts, parseTimeline, timelineLength, type Timeline } from '../../shared/timeline'
import { ensureModel, modelReady, placeWords, subtitleFontsDir, transcribe, writeSubtitleFile, type Word } from '../subtitles'
import { buildEditArgs, buildTimelineArgs, LOOKS, SIZE_PX } from './filters'
import { writeTextAss } from './textAss'
import { abortError, findPauses, probeVideo, runFfmpeg } from './probe'
import { keepSegments, nearestSize, totalLength, type Segment, type VideoProbe } from './parse'

export const VIDEO_EXTS = ['.mp4', '.mov', '.webm', '.m4v']
// Voice clips can also be recordings from the editor (WebM sound, see sounds.ts)
const VOICE_EXTS = [...AUDIO_EXTS, '.webm']
const VIBES = ['playful', 'clean', 'bold', 'calm'] as const
// After the cuts, a video shorter than this is almost surely a wrong guess: keep it whole
const MIN_CUT_LENGTH = 1

// How much of the bar each step fills (the saving step gets the rest)
const AFTER_READING = 0.03
const AFTER_CUTTING = 0.1
const AFTER_MUSIC = 0.15
// With subtitles: the one-time model download, then writing down the talk
const AFTER_MODEL = 0.2
const AFTER_SUBTITLES = 0.3

type Checked = Omit<EditRequest, 'timeline' | 'subtitles'> & { probe: VideoProbe; timeline?: Timeline; subtitles: SubtitleSettings }

type RunningEdit = {
  id: string
  sender: WebContents
  controller: AbortController
  request: Checked
  // True when the saved video gets the Wrenn logo (written in its sidecar)
  marked?: boolean
}

const edits = new Map<string, RunningEdit>()

/**
 * Should the saved edit end with the Wrenn logo? Only when the watermark setting is on, and not
 * when the video is one Wrenn made whose ending is still in: it has the logo there already.
 */
async function wantsMark(video: string, pieces: { end: number }[], sourceLength: number): Promise<boolean> {
  if (!(await getSettings()).watermark) return false
  const last = pieces[pieces.length - 1]
  const keepsEnding = !!last && last.end >= sourceLength - 0.05
  return !(keepsEnding && (await hasWrennMark(video)))
}

/** Network paths (\\server\share) are turned down: opening one would make Windows sign in to that server */
export function isNetworkPath(value: string): boolean {
  return /^[\\/]{2}/.test(value)
}

// A path the user picked: a real, existing file with one of the allowed endings
export function checkFile(value: unknown, exts: string[], what: string): string {
  if (typeof value !== 'string' || !isAbsolute(value) || isNetworkPath(value) || !exts.includes(extname(value).toLowerCase())) {
    throw new Error(`Wrenn can't use that ${what}.`)
  }
  if (!existsSync(value) || !statSync(value).isFile()) throw new Error(`Wrenn can't find your ${what}. Was it moved?`)
  return value
}

/** Checks everything the screen sent, and reads the video. Throws a plain message when something is off. */
export async function checkEditRequest(input: unknown): Promise<Checked> {
  if (!input || typeof input !== 'object') throw new Error('Something went wrong. Try again.')
  const r = input as Record<string, unknown>

  const video = checkFile(r.video, VIDEO_EXTS, 'video')
  const music = r.music
  if (music !== 'wrenn' && music !== 'own' && music !== 'none') throw new Error('Pick the music again.')
  const vibe = VIBES.find((v) => v === r.vibe) ?? 'calm'
  const musicFile = music === 'own' ? checkFile(r.musicFile, AUDIO_EXTS, 'song') : undefined
  const voiceover = r.voiceover === undefined || r.voiceover === '' ? undefined : checkFile(r.voiceover, AUDIO_EXTS, 'voiceover')
  const look = LOOKS.find((l) => l.id === r.look)?.id
  if (!look) throw new Error('Pick a color look again.')
  const size = r.size === 'keep' || SIZES.includes(r.size as SizeId) ? (r.size as SizeId | 'keep') : undefined
  if (!size) throw new Error('Pick the size again.')
  // Every size at once: only from the editor
  const allSizes = r.allSizes === true && r.timeline !== undefined

  const probe = await probeVideo(video)

  // The editor's timeline: shapes and numbers first, then every sound file on the disk
  let timeline: Timeline | undefined
  if (r.timeline !== undefined) {
    timeline = parseTimeline(r.timeline, probe.duration)
    for (const clip of timeline.voice) clip.file = checkFile(clip.file, VOICE_EXTS, 'voiceover')
    for (const clip of timeline.sound) clip.file = checkFile(clip.file, AUDIO_EXTS, 'sound')
  }

  return {
    timeline,
    // Only the editor sends them, and only its export burns them in
    subtitles: parseSubtitleSettings(r.subtitles),
    video,
    cutPauses: r.cutPauses !== false,
    cleanAudio: r.cleanAudio !== false,
    music,
    vibe,
    musicFile,
    voiceover,
    // Without a voiceover the video's own sound always stays (the switch only shows with one)
    keepOriginalSound: !voiceover || r.keepOriginalSound !== false,
    look: look as EditLook,
    size,
    allSizes,
    probe
  }
}

function send(edit: RunningEdit, event: Omit<EditEvent, 'jobId'>): void {
  if (!edit.sender.isDestroyed()) edit.sender.send('edit-event', { jobId: edit.id, ...event })
}

// Windows doesn't allow \ / : * ? " < > | in names, or a name ending in a dot or space
function namePart(text: string): string {
  const clean = text
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .replace(/[. ]+$/, '')
  return clean || 'video'
}

// "my clip edit 2026-12-19 14-03-22.mp4" (local time). Adds " (2)" if that name is taken.
// label: the size, when one edit is saved in every size ("my clip edit square 2026-...")
function editFileName(source: string, label?: string): string {
  const d = new Date()
  const two = (n: number): string => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}`
  const start = `${namePart(basename(source, extname(source)))} edit${label ? ` ${label}` : ''}`
  let name = `${start} ${stamp}.mp4`
  for (let n = 2; existsSync(join(outputDir(), name)) || existsSync(join(outputDir(), `${name}.part`)); n++) {
    name = `${start} ${stamp} (${n}).mp4`
  }
  return name
}

// The song to use, and a note when we had to use another one
async function pickSong(edit: RunningEdit): Promise<{ file?: string; note?: string }> {
  const r = edit.request
  const signal = edit.controller.signal
  if (r.music === 'none') return {}
  if (r.music === 'own') {
    if (r.musicFile && (await isUsableSong(r.musicFile))) return { file: r.musicFile }
    return { file: await wrennSong(r.vibe, edit.id, signal), note: "Wrenn couldn't play your song, so it used one of its own." }
  }
  return { file: await wrennSong(r.vibe, edit.id, signal) }
}

// Reads ffmpeg's "-progress" lines and turns them into 0 to 1
function progressReader(duration: number, onProgress: (part: number) => void): (text: string) => void {
  let buffer = ''
  return (text) => {
    buffer += text
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      // out_time_us is in microseconds (out_time_ms too, despite its name)
      const m = /^out_time_(?:us|ms)=(\d+)/.exec(line)
      if (m) onProgress(Math.min(1, Number(m[1]) / 1_000_000 / duration))
    }
  }
}

// The one big ffmpeg run, then the file is renamed to .mp4 and added to "Your videos".
// from, to: where the bar is when this save starts and ends. size: what this file was saved as.
async function save(
  edit: RunningEdit,
  args: string[],
  duration: number,
  range: { from: number; to: number },
  partFile: string,
  finalFile: string,
  size: SizeId | 'keep'
): Promise<VideoInfo> {
  const r = edit.request
  const signal = edit.controller.signal
  let lastSent = 0
  await runFfmpeg(args, {
    signal,
    onStdout: progressReader(duration, (part) => {
      // About 4 updates a second is plenty for the bar
      const now = Date.now()
      if (now - lastSent < 250) return
      lastSent = now
      send(edit, { stage: 'working', step: 'saving', progress: range.from + (range.to - range.from) * part })
    })
  })

  // Cancel came right as ffmpeg finished: don't save it
  if (signal.aborted) throw abortError()
  await rename(partFile, finalFile)
  return addVideo({
    filePath: finalFile,
    kind: 'edit',
    size: size === 'keep' ? nearestSize(r.probe.width, r.probe.height) : size,
    title: basename(r.video, extname(r.video)),
    createdAt: new Date(),
    watermark: !!edit.marked
  })
}

// The pixel size a video is saved at
function frameFor(r: Checked, size: SizeId | 'keep'): { width: number; height: number } {
  return size === 'keep' ? { width: even(r.probe.width), height: even(r.probe.height) } : SIZE_PX[size]
}

// The editor's subtitles: the speech model (first time only), then every word said in the
// video's own sound and the voice clips, moved to where they play after the cuts, written as an
// .ass file in a temp folder. Subtitles never cost the user their video: if anything goes wrong
// the video is saved without them and a note says so. Only a cancel stops the edit here.
// The temp folder is deleted here unless the subtitles are handed back (runEdit deletes it then).
async function editSubtitles(
  edit: RunningEdit,
  t: Timeline,
  sizes: (SizeId | 'keep')[]
): Promise<{ assFiles?: string[]; dir?: string; note?: string }> {
  const r = edit.request
  const signal = edit.controller.signal
  let dir: string | undefined
  let handedBack = false
  try {
    if (!(await modelReady())) {
      send(edit, { stage: 'working', step: 'speech-model', progress: AFTER_READING })
      let lastSent = 0
      await ensureModel((part) => {
        const now = Date.now()
        if (now - lastSent < 250) return
        lastSent = now
        send(edit, { stage: 'working', step: 'speech-model', progress: AFTER_READING + (AFTER_MODEL - AFTER_READING) * part })
      }, signal)
    }
    send(edit, { stage: 'working', step: 'subtitles', progress: AFTER_MODEL })

    const words: Word[] = []
    const end = timelineLength(t.video)
    // A file over 30 minutes is only written down that far (transcribe.ts MAX_SECONDS)
    let cut = false
    // The video's own talk, if it's heard in the export
    if (r.probe.hasAudio && t.volume.video > 0) {
      const heard = await transcribe(r.video, signal)
      cut ||= heard.cut === true
      const starts = clipStarts(t.video)
      words.push(...placeWords(heard.words, t.video.map((c, i) => ({ at: starts[i], start: c.start, end: c.end }))))
    }
    // Each voice clip, where it plays
    if (t.volume.voice > 0) {
      for (const c of t.voice) {
        const heard = await transcribe(c.file, signal)
        cut ||= heard.cut === true
        words.push(...placeWords(heard.words, [{ at: c.at, start: c.start, end: Math.min(c.end, c.start + (end - c.at)) }]))
      }
    }
    if (signal.aborted) throw abortError()

    dir = await mkdtemp(join(tmpdir(), 'wrenn-subtitles-'))
    words.sort((a, b) => a.start - b.start)
    // One file for each size: the words are placed and sized for that frame
    const assFiles: string[] = []
    for (const [i, size] of sizes.entries()) {
      const assFile = join(dir, `subtitles-${i}.ass`)
      const lines = await writeSubtitleFile(assFile, words, { ...r.subtitles, ...frameFor(r, size) })
      if (lines === 0) return { note: "Wrenn didn't hear any talk, so your video has no subtitles." }
      assFiles.push(assFile)
    }
    handedBack = true
    return { assFiles, dir, ...(cut ? { note: 'Subtitles stop at 30 minutes.' } : {}) }
  } catch (error) {
    if (signal.aborted) throw abortError()
    console.error('Subtitles failed:', error)
    const offline = error instanceof Error && error.message.startsWith("Wrenn couldn't get the speech model")
    return {
      note: offline
        ? "Wrenn couldn't get the speech model, so your video has no subtitles. Check your internet and save again."
        : "Wrenn couldn't write the subtitles this time, so your video has none."
    }
  } finally {
    if (dir && !handedBack) await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

// H.264 needs even sizes (same as reframeFilter's "keep")
const even = (n: number): number => Math.floor(n / 2) * 2

async function runEdit(edit: RunningEdit): Promise<void> {
  const r = edit.request
  const signal = edit.controller.signal
  const finalFile = join(outputDir(), editFileName(r.video))
  // The file being written right now (deleted if the edit fails or is stopped)
  let partFile = `${finalFile}.part`
  // "All 4 sizes": the sizes already saved. All or nothing: they go too if a later one fails.
  const saved: VideoInfo[] = []

  try {
    send(edit, { stage: 'working', step: 'reading', progress: AFTER_READING })

    // From the editor: the user already made every choice, so straight to saving
    if (r.timeline) {
      const t = r.timeline
      const duration = timelineLength(t.video)
      edit.marked = await wantsMark(r.video, t.video, r.probe.duration)
      // "All 4 sizes": the same edit saved once for each size, one after another
      const sizes: (SizeId | 'keep')[] = r.allSizes ? SIZES : [r.size]
      const subs = r.subtitles.on ? await editSubtitles(edit, t, sizes) : {}
      // The text on screen: one .ass file for each size, in a temp folder deleted below
      const texts = t.text?.length ? await mkdtemp(join(tmpdir(), 'wrenn-text-')) : undefined
      const from = r.subtitles.on ? AFTER_SUBTITLES : AFTER_READING
      // The subtitles' temp folder goes away whatever happens next
      try {
        send(edit, { stage: 'working', step: 'saving', progress: from })
        for (const [i, size] of sizes.entries()) {
          const target = i === 0 && !r.allSizes ? finalFile : join(outputDir(), editFileName(r.video, r.allSizes ? size : undefined))
          partFile = `${target}.part`
          let text: { assFile: string; fontsDir: string } | undefined
          if (texts && t.text) {
            const assFile = join(texts, `text-${i}.ass`)
            await writeFile(assFile, writeTextAss(t.text, frameFor(r, size)), 'utf8')
            text = { assFile, fontsDir: subtitleFontsDir() }
          }
          const args = buildTimelineArgs({
            input: r.video,
            output: partFile,
            hasAudio: r.probe.hasAudio,
            clips: t.video,
            cleanAudio: r.cleanAudio,
            look: r.look,
            size,
            volume: t.volume,
            duck: t.duck,
            voice: t.voice,
            sound: t.sound,
            subtitles: subs.assFiles ? { assFile: subs.assFiles[i], fontsDir: subtitleFontsDir() } : undefined,
            text,
            hdr: r.probe.hdr,
            mark: edit.marked ? { file: watermarkFile(), frame: frameFor(r, size) } : undefined
          })
          const step = (1 - from) / sizes.length
          saved.push(await save(edit, args, duration, { from: from + step * i, to: from + step * (i + 1) }, partFile, target, size))
        }
        const also = r.allSizes ? 'Saved in all 4 sizes. Find them in Your videos.' : undefined
        send(edit, { stage: 'done', video: saved[0], message: [subs.note, also].filter(Boolean).join(' ') || undefined })
      } finally {
        if (subs.dir) await rm(subs.dir, { recursive: true, force: true }).catch(() => {})
        if (texts) await rm(texts, { recursive: true, force: true }).catch(() => {})
      }
      return
    }

    // Pauses (only when there's sound to listen to)
    let segments: Segment[] | null = null
    // Only when the video's own sound is kept: cutting at pauses of a sound that's left out
    // would only make the voiceover drift away from the picture
    if (r.cutPauses && r.probe.hasAudio && r.keepOriginalSound) {
      send(edit, { stage: 'working', step: 'cutting', progress: AFTER_READING })
      const keep = keepSegments(await findPauses(r.video, r.probe.duration, signal), r.probe.duration)
      const cutsSomething = keep.length > 1 || keep[0].start > 0 || keep[0].end < r.probe.duration
      if (cutsSomething && totalLength(keep) >= MIN_CUT_LENGTH) segments = keep
    }
    const duration = segments ? totalLength(segments) : r.probe.duration

    // Music, starting on its first beat
    let music: { file: string; start: number; tempo: number } | undefined
    let note: string | undefined
    if (r.music !== 'none') {
      send(edit, { stage: 'working', step: 'music', progress: AFTER_CUTTING })
      const song = await pickSong(edit)
      note = song.note
      if (song.file) {
        const beat = await beatPlan(song.file, signal)
        // Start on the first beat, but keep the song's own speed: a filmed video has no 120 BPM grid
        music = { file: song.file, start: beat.start, tempo: 1 }
      }
    }

    send(edit, { stage: 'working', step: 'saving', progress: AFTER_MUSIC })
    const args = buildEditArgs({
      input: r.video,
      output: partFile,
      hasAudio: r.probe.hasAudio,
      segments,
      duration,
      cleanAudio: r.cleanAudio,
      look: r.look,
      size: r.size,
      keepOriginalSound: r.keepOriginalSound,
      voiceover: r.voiceover,
      music,
      hdr: r.probe.hdr
    })
    const video = await save(edit, args, duration, { from: AFTER_MUSIC, to: 1 }, partFile, finalFile, r.size)
    send(edit, { stage: 'done', video, message: note })
  } catch (error) {
    await rm(partFile, { force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {})
    for (const v of saved) {
      await rm(v.filePath, { force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {})
      await rm(`${v.filePath}.json`, { force: true }).catch(() => {})
    }
    if (signal.aborted) {
      send(edit, { stage: 'cancelled' })
    } else {
      console.error('Edit failed:', error)
      send(edit, { stage: 'failed', message: isDiskFull(error) ? DISK_FULL : "Wrenn couldn't edit this video. Try again, or try another video." })
    }
  } finally {
    edits.delete(edit.id)
  }
}

/** Checks the request, then edits in the background. Progress goes to the window that asked. */
export async function startEdit(sender: WebContents, input: unknown): Promise<{ jobId: string }> {
  const request = await checkEditRequest(input)
  // Throws a plain message if the videos folder can't be used
  outputDir()
  const edit: RunningEdit = { id: `edit-${randomBytes(6).toString('hex')}`, sender, controller: new AbortController(), request }
  edits.set(edit.id, edit)
  // Not awaited: the screen follows along with edit-event
  void runEdit(edit)
  return { jobId: edit.id }
}

/**
 * The editor's "Cut pauses" button: the parts of the video to keep (seconds in the file).
 * The whole video when it has no sound, no pauses, or the cuts would leave almost nothing.
 */
export async function pausesFor(input: unknown): Promise<Segment[]> {
  const video = checkFile(input, VIDEO_EXTS, 'video')
  const probe = await probeVideo(video)
  const whole = [{ start: 0, end: probe.duration }]
  if (!probe.hasAudio) return whole
  const keep = keepSegments(await findPauses(video, probe.duration), probe.duration)
  return totalLength(keep) >= MIN_CUT_LENGTH ? keep : whole
}

export function cancelEdit(jobId: unknown): void {
  if (typeof jobId === 'string') edits.get(jobId)?.controller.abort()
}

/** Is an edit being saved right now? */
export function anyEditRunning(): boolean {
  return edits.size > 0
}

/** Wrenn is closing: stop every edit (their .part files are deleted) */
export function stopAllEdits(): void {
  for (const edit of edits.values()) edit.controller.abort()
}

/** Deletes half-made edits and launch packs left from a Wrenn that closed midway. Runs when Wrenn opens. */
export async function cleanPartFiles(): Promise<void> {
  let dir: string
  try {
    dir = outputDir()
  } catch {
    // No videos folder right now (it's already in the log): nothing to clean
    return
  }
  const names = await readdir(dir).catch(() => [] as string[])
  for (const name of names) {
    if (name.toLowerCase().endsWith('.mp4.part')) await rm(join(dir, name), { force: true }).catch(() => {})
    // A launch pack folder that was still being made (launchPack.ts)
    else if (/ launch pack\.part-[0-9a-f]{6}$/.test(name)) await rm(join(dir, name), { recursive: true, force: true }).catch(() => {})
  }
}
