// Edit my video: the sounds the editor can add, and voice recordings from the microphone.
//
// - Wrenn's own songs (by vibe) and sound effects, with a wrenn-media://sound/... address so
//   the editor can play them (media.ts serves them).
// - An AI voice clip: ElevenLabs reads the text the user typed, with their own key. Saved in
//   the same folder as recordings.
// - A recording made in the editor is sent here as bytes and saved in a job folder
//   (cleaned up after a week like the other job folders, see jobs.ts).

import { app } from 'electron'
import { randomBytes } from 'crypto'
import { mkdir, readFile, rm, writeFile } from 'fs/promises'
import { basename, join } from 'path'

import type { EditSounds } from '../../preload'
import { MAX_VOICE_TEXT } from '../../shared/limits'
import { elevenLabsVoiceId } from '../../shared/voices'
import { speakLine } from '../audio/speech'
import { getSettings } from '../settings'
import { listSfx, listSongs, SFX_TYPES } from '../audio/sounds'
import { runFfmpeg } from './probe'

const VIBES = ['playful', 'clean', 'bold', 'calm'] as const
// A long voiceover is a few MB a minute, so this is over an hour
const MAX_RECORDING = 200 * 1024 * 1024

// "city-lights-at-night-ondrosik.mp3" -> "City lights at night ondrosik"
function niceName(file: string): string {
  const words = basename(file).replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** Wrenn's songs for each vibe and its sound effects, with an address the editor can play */
export async function listEditSounds(): Promise<EditSounds> {
  const songs: EditSounds['songs'] = []
  for (const vibe of VIBES) {
    for (const file of await listSongs(vibe)) {
      songs.push({ vibe, name: niceName(file), file, url: `wrenn-media://sound/music/${vibe}/${encodeURIComponent(basename(file))}` })
    }
  }
  const effects: EditSounds['effects'] = []
  const byType = await listSfx()
  for (const type of SFX_TYPES) {
    for (const sfx of byType.get(type) ?? []) {
      effects.push({ type, name: niceName(sfx.path), file: sfx.path, url: `wrenn-media://sound/sfx/${encodeURIComponent(basename(sfx.path))}` })
    }
  }
  return { songs, effects }
}

// One folder for this run of Wrenn, named like a job id so the weekly clean-up finds it
let folder: string | null = null
async function recordingsDir(): Promise<string> {
  if (!folder) folder = join(app.getPath('userData'), 'jobs', `${Date.now()}-${randomBytes(3).toString('hex')}`)
  await mkdir(folder, { recursive: true })
  return folder
}

/**
 * The AI voice reads a text the user typed. Resolves to the MP3's path (for the save) and its
 * bytes (so the editor can play it). Rejects with a plain message.
 */
export async function speakText(text: unknown, voice: unknown): Promise<{ path: string; data: Uint8Array }> {
  const words = typeof text === 'string' ? text.trim() : ''
  if (!words) throw new Error('Type what the voice should say.')
  if (words.length > MAX_VOICE_TEXT) throw new Error(`Keep it under ${MAX_VOICE_TEXT} letters.`)
  const apiKey = (await getSettings()).voiceoverKey
  if (!apiKey) throw new Error('Add your ElevenLabs key in Settings first.')
  const path = join(await recordingsDir(), `ai-voice-${randomBytes(4).toString('hex')}.mp3`)
  try {
    await speakLine({ apiKey, voiceId: elevenLabsVoiceId(voice), text: words, outFile: path })
  } catch (error) {
    const reason = (error as Error).message
    console.warn(`AI voice in the editor failed (${reason})`)
    // The short reason only (ElevenLabs' own words stay in the log)
    throw new Error(`ElevenLabs didn't read it: ${reason.split(': ')[0]}.`)
  }
  return { path, data: await readFile(path) }
}

/** Saves a microphone recording (WebM sound from the editor or the voiceover step). Resolves to its path on disk. */
export async function saveRecording(data: unknown): Promise<string> {
  if (!(data instanceof Uint8Array) || data.length < 4 || data.length > MAX_RECORDING) {
    throw new Error("Wrenn couldn't save that recording. Try again.")
  }
  // Every WebM file starts with these 4 bytes
  if (data[0] !== 0x1a || data[1] !== 0x45 || data[2] !== 0xdf || data[3] !== 0xa3) {
    throw new Error("Wrenn couldn't save that recording. Try again.")
  }
  const file = join(await recordingsDir(), `voice-${randomBytes(4).toString('hex')}.webm`)
  await writeFile(file, data)
  return addLength(file)
}

// The browser doesn't write a recording's length into the file. ffmpeg does when it copies the
// sound over (no quality lost). Returns the file to use: the copy, or the recording as it was
// if the copy didn't work.
async function addLength(file: string): Promise<string> {
  const copy = file.replace(/\.webm$/, '-copy.webm')
  try {
    await runFfmpeg(['-hide_banner', '-nostats', '-v', 'error', '-y', '-i', file, '-map', '0:a:0', '-c', 'copy', copy])
    await rm(file, { force: true }).catch(() => {})
    return copy
  } catch (error) {
    console.warn("Couldn't add the length to a recording:", (error as Error).message)
    await rm(copy, { force: true }).catch(() => {})
    return file
  }
}
