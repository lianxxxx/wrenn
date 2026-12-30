// From done.json to the finished MP4: look check, render, subtitles, voice, sound, library.

import { existsSync } from 'fs'
import { copyFile, mkdir, readFile, rename, rm } from 'fs/promises'
import { dirname, join } from 'path'

import { parseAiJson } from '../aiJson'
import { readCaption } from '../caption'
import { addSound } from '../audio'
import { makeAiVoice } from '../audio/aiVoice'
import { videoDuration } from '../audio/mix'
import { DISK_FULL, isDiskFull } from '../diskFull'
import { fileNamePart, fileStamp } from '../fileName'
import { addVideo, outputDir } from '../library'
import { renderScene } from '../render/render'
import { getSettings } from '../settings'
import { elevenLabsVoiceId } from '../../shared/voices'

import { POLL_MS, type RunningJob, send, finish, saveTimings, stopping } from './job'
import { addTalkSubtitles, addVoiceSubtitles } from './talk'
import { type DoneFile, stopAi, waitForAiToStop } from './aiRun'
import { ideasFile } from './folder'
import { cleanScenes } from './fixText'
import { cleanIdea, saveIdea } from './ideas'
import { keepThisVersion, keptVoice } from './kept'
import { restoreFirstVersion, checkTheLook } from './lookCheck'
import { sendPicture } from './pictures'

// A done.json that stays unreadable this long is broken, not half-written
const BAD_DONE_LIMIT_MS = 30_000

// Send at most about 10 progress updates per second to the screen
const PROGRESS_EVERY_MS = 100

// "Trackr 2026-11-07 14-03-22.mp4" (local time). Adds " (2)" if that name is taken.
function videoFileName(brandName: string): string {
  const stamp = fileStamp()
  const start = fileNamePart(brandName, 'wrenn')
  let name = `${start} ${stamp}.mp4`
  for (let n = 2; existsSync(join(outputDir(), name)); n++) name = `${start} ${stamp} (${n}).mp4`
  return name
}

// Move a file, even to another drive (rename can't do that, so copy then delete).
// The copy is a .part file until it's whole, so a full drive never leaves half a video in the library.
async function moveFile(from: string, to: string): Promise<void> {
  try {
    await rename(from, to)
  } catch {
    const part = `${to}.part`
    try {
      await copyFile(from, part)
      await rename(part, to)
    } catch (error) {
      await rm(part, { force: true }).catch(() => undefined)
      throw error
    }
    await rm(from, { force: true })
  }
}

// Renders the job's scene/index.html to outFile. Sends about 10 progress updates a second.
async function renderJob(job: RunningJob, outFile: string): Promise<void> {
  let lastSent = 0
  send(job, { stage: 'rendering', frame: 0 })
  await renderScene({
    sceneDir: join(job.dir, 'scene'),
    outFile,
    signal: job.abort.signal,
    watermark: job.watermark,
    onPicture: (picture, seconds) => sendPicture(job, picture, seconds),
    onProgress: (frame, total) => {
      const now = Date.now()
      if (now - lastSent >= PROGRESS_EVERY_MS || frame === total) {
        lastSent = now
        send(job, { stage: 'rendering', frame, total })
      }
    }
  })
}

// Music and sound effects. Sound is a bonus: if the mix fails we keep the silent video.
// Returns a short note for the Done screen if the sound didn't go as picked.
// Never throws: after a cancel it just returns, and the caller checks the cancel.
async function addJobSound(job: RunningJob, videoFile: string, voiceFile?: string): Promise<string | undefined> {
  const message =
    job.music === 'elevenlabs' ? 'Making your song' : job.music === 'none' ? 'Adding sound effects' : 'Adding music'
  send(job, { stage: 'adding-sound', message })
  try {
    const sound = await addSound({
      jobId: job.id,
      jobDir: job.dir,
      videoFile,
      music: job.music,
      vibe: job.vibe,
      duration: job.duration,
      ownSongFile: job.ownSongFile,
      voiceFile,
      song: job.song,
      notSong: job.notSong,
      map: job.map,
      keep: job.keep,
      signal: job.abort.signal
    })
    job.song = sound.song
    job.map = sound.map
    return sound.note
  } catch (error) {
    if (job.abort.signal.aborted) return undefined
    console.error(`Adding sound failed for job ${job.id}, keeping the silent video:`, error)
    return "Wrenn couldn't add the sound this time, so your video is silent."
  }
}

// The voiceover for the mix: the user's own recording, or the AI's script read by ElevenLabs.
// The AI voice never stops the video: if it fails, note says why. Throws only on cancel.
async function jobVoice(job: RunningJob, videoFile: string): Promise<{ file?: string; note?: string }> {
  // The talk is the voice (a video's own sound works too)
  if (job.talk) return { file: job.talk.file }
  if (job.voice === 'own') return { file: job.ownVoiceFile }
  if (job.voice !== 'ai') return {}
  // ElevenLabs already read this script for another version: don't pay for it again
  const read = await keptVoice(job)
  if (read && existsSync(read)) return { file: read }
  send(job, { stage: 'recording-voice', message: 'Recording the voice' })
  const voice = await makeAiVoice({
    jobDir: job.dir,
    apiKey: (await getSettings()).voiceoverKey,
    voiceId: elevenLabsVoiceId(job.aiVoice),
    // The scene can be a little longer or shorter than picked, so trust the file
    duration: (await videoDuration(videoFile)) ?? job.duration,
    signal: job.abort.signal
  })
  if (voice.file && read) {
    try {
      await mkdir(dirname(read), { recursive: true })
      await copyFile(voice.file, read)
    } catch (error) {
      // Never use half a copy. The video goes on: only a later change would read the script again.
      console.warn('Could not keep the AI voice:', error)
      await rm(read, { force: true }).catch(() => undefined)
    }
  }
  return voice
}

// Called every 2 seconds. Once done.json is there: render, add sound, save to the library.
export async function checkForDone(job: RunningJob): Promise<void> {
  const doneFile = join(job.dir, 'done.json')
  if (job.busy || !existsSync(doneFile)) return
  job.busy = true

  let done: DoneFile
  try {
    done = parseAiJson(await readFile(doneFile)) as DoneFile
  } catch {
    // The AI may still be writing it: try again on the next check.
    // But not forever: if it's still unreadable after about 30 seconds, it's broken.
    job.badDoneChecks = (job.badDoneChecks ?? 0) + 1
    // A cancel may have come in while we were reading: then there's nothing to report
    if (job.abort.signal.aborted) return
    if (job.badDoneChecks * POLL_MS >= BAD_DONE_LIMIT_MS) {
      if (job.timer) clearInterval(job.timer)
      // The AI may still be running: stop it so it doesn't keep using the user's plan
      stopAi(job)
      console.error(`done.json can't be read for job ${job.id}`)
      send(job, { stage: 'failed', message: `${job.helper.name} finished, but Wrenn couldn't read the result. Try making it again.` })
      finish(job)
      return
    }
    job.busy = false
    return
  }

  // The user may have pressed Cancel while we were reading
  if (job.abort.signal.aborted) return

  // From here on we don't need the timer
  if (job.timer) clearInterval(job.timer)

  if (done.ok !== true) {
    const reason =
      typeof done.reason === 'string' && done.reason.trim()
        ? done.reason.trim().slice(0, 300)
        : `${job.helper.name} couldn't make this video.`
    // It said it's finished: don't let it keep using the user's plan
    stopAi(job)
    send(job, { stage: 'failed', message: reason })
    finish(job)
    return
  }

  job.idea = cleanIdea(done.idea)
  job.scenes = cleanScenes(done.scenes, job.duration)

  await finishVideo(job, async () => {
    // The AI must be done with the scene before Wrenn takes pictures of it
    await waitForAiToStop(job)
    if (job.lookCheck && !job.lookChecked && !job.abort.signal.aborted) await checkTheLook(job)
  })
}

// Something went wrong, in words the user can read
export class PlainError extends Error {}

// Turns the scene into a video in the library. getReady: what still has to happen to the scene.
// Tells the screen how it went, and forgets the job. Never throws.
export async function finishVideo(job: RunningJob, getReady: () => Promise<void>): Promise<void> {
  // Render inside the job folder first, then move the finished file to Videos\Wrenn.
  // That way the library never sees a half-written video.
  const tempFile = join(job.dir, 'video.mp4')
  stopping.add(job.id)
  try {
    await getReady()
    // Cancel already told the screen and forgot the job
    if (job.abort.signal.aborted) return
    try {
      await renderJob(job, tempFile)
    } catch (error) {
      // The look check's edits can break the scene. Then the first version still makes a video.
      if (job.abort.signal.aborted || !job.firstVersion) throw error
      console.warn(`The checked scene didn't render for job ${job.id}, using the first version:`, error)
      await restoreFirstVersion(job)
      await renderJob(job, tempFile)
    }
    const subtitlesNote = await addTalkSubtitles(job, tempFile)
    if (job.abort.signal.aborted) throw new Error('Cancelled')
    const voice = await jobVoice(job, tempFile)
    const voiceSubtitlesNote = voice.file && job.voiceSubtitles && !job.talk ? await addVoiceSubtitles(job, tempFile, voice.file) : undefined
    if (job.abort.signal.aborted) throw new Error('Cancelled')
    const soundNote =
      [job.modelNote, subtitlesNote, voiceSubtitlesNote, voice.note, await addJobSound(job, tempFile, voice.file)].filter(Boolean).join(' ') || undefined
    // A cancel during the sound stops everything (addJobSound doesn't throw for it)
    if (job.abort.signal.aborted) throw new Error('Cancelled')

    const version = await keepThisVersion(job)
    if (job.abort.signal.aborted) throw new Error('Cancelled')
    const filePath = join(outputDir(), videoFileName(job.brandName))
    await moveFile(tempFile, filePath)
    const video = await addVideo({
      filePath,
      kind: 'template',
      size: job.size,
      title: job.brandName,
      createdAt: new Date(),
      watermark: job.watermark,
      // The post caption the AI wrote, if it wrote a usable one
      caption: await readCaption(job.dir),
      job: version ? { id: job.id, version } : undefined
    })
    if (job.showreel && job.idea && !job.fix) await saveIdea(ideasFile(), job.idea)
    saveTimings(job)
    send(job, { stage: 'done', video, message: soundNote })
  } catch (error) {
    // A cancel already told the screen, so only report real errors
    if (!job.abort.signal.aborted) {
      console.error(`Render failed for job ${job.id}:`, error)
      send(job, {
        stage: 'failed',
        message: isDiskFull(error)
          ? DISK_FULL
          : error instanceof PlainError
            ? error.message
          : `Wrenn couldn't turn ${job.helper.name}'s work into a video. Try making it again.`
      })
    }
  } finally {
    stopping.delete(job.id)
    finish(job)
  }
}
