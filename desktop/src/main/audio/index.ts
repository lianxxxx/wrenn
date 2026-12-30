// Adds music, a voiceover and sound effects to a rendered video. jobs/ calls addSound() once the
// silent MP4 is ready. Sound is a bonus: if something is missing, we do less (sfx only,
// or no sound at all), and the video always still finishes.

import { mkdir } from 'fs/promises'
import { existsSync } from 'fs'
import { basename, join } from 'path'

import type { MusicChoice } from '../../preload'
import { getSettings } from '../settings'
import { beatPlan } from './beats'
import { makeElevenLabsSong } from './elevenlabs'
import { mixSound, videoDuration } from './mix'
import { hashText, listSfx, listSongs, readHits } from './sounds'

export type AddSoundOptions = {
  jobId: string
  /** The job folder (has scene/ and maybe music/own.<ext>) */
  jobDir: string
  /** The silent MP4, replaced in place */
  videoFile: string
  music: MusicChoice
  vibe: string
  /** Length the user picked, used if the video's real length can't be read */
  duration: number
  /** Only for music "own": the song already copied into the job folder */
  ownSongFile?: string
  /** The voiceover to mix in (the user's own, or the AI voice track), played from 0 s */
  voiceFile?: string
  /** The exact Wrenn song (file name) the last version had, or the one to stay away from */
  song?: string
  notSong?: string
  signal?: AbortSignal
}

// One of Wrenn's own songs for this vibe. The job id picks which, so the same job
// always gets the same song. Songs that fit the 120 BPM grid come first (beats.ts), so the
// cuts land on the music; a vibe with none that fit still gets a song.
export async function wrennSong(vibe: string, jobId: string, signal?: AbortSignal, want: { song?: string; notSong?: string } = {}): Promise<string | undefined> {
  const all = await listSongs(vibe)
  const same = all.find((song) => basename(song) === want.song)
  if (same) return same
  const others = all.filter((song) => basename(song) !== want.notSong)
  const songs = others.length > 0 ? others : all
  if (songs.length === 0) {
    console.warn(`No Wrenn songs found for the "${vibe}" vibe, using sound effects only.`)
    return undefined
  }
  const fits: string[] = []
  for (const song of songs) if ((await beatPlan(song, signal)).onGrid) fits.push(song)
  const pool = fits.length > 0 ? fits : songs
  return pool[hashText(jobId) % pool.length]
}

// The song to use, plus a short note for the user when we had to use something else
type Picked = { file?: string; note?: string }

async function pickMusic(o: AddSoundOptions, duration: number): Promise<Picked> {
  if (o.music === 'none') return {}

  if (o.music === 'own') {
    if (o.ownSongFile && (await isUsableSong(o.ownSongFile))) return { file: o.ownSongFile }
    console.warn('The own song is missing or has no sound, using a Wrenn song instead.')
    return { file: await wrennSong(o.vibe, o.jobId, o.signal), note: "Wrenn couldn't play your song, so it used one of its own." }
  }

  if (o.music === 'elevenlabs') {
    const outFile = join(o.jobDir, 'music', 'elevenlabs.mp3')
    try {
      await mkdir(join(o.jobDir, 'music'), { recursive: true })
      const { voiceoverKey } = await getSettings()
      await makeElevenLabsSong({ apiKey: voiceoverKey, vibe: o.vibe, duration, outFile, signal: o.signal })
      if (await isUsableSong(outFile)) return { file: outFile }
      throw new Error('the song came back empty')
    } catch (error) {
      // A cancel should stop everything, not fall back
      if (o.signal?.aborted) throw error
      const reason = (error as Error).message
      console.warn(`ElevenLabs song failed (${reason}), using a Wrenn song instead.`)
      return {
        file: await wrennSong(o.vibe, o.jobId, o.signal),
        note: `ElevenLabs didn't make a song (${reason}), so Wrenn used one of its own.`
      }
    }
  }

  return { file: await wrennSong(o.vibe, o.jobId, o.signal, o) }
}

// A file with almost no sound (or none) could make the looping mix run for minutes, so skip it
export async function isUsableSong(file: string): Promise<boolean> {
  if (!existsSync(file)) return false
  const length = await videoDuration(file)
  return length !== undefined && length >= 0.5
}

export type SoundResult = {
  // True if the video now has sound
  added: boolean
  // The file name of the song, when it's one of Wrenn's own
  song?: string
  // A short, plain note for the Done screen when something didn't go as picked
  note?: string
}

// Throws only if the mix itself failed or was cancelled, and then the silent video is left untouched.
export async function addSound(o: AddSoundOptions): Promise<SoundResult> {
  // The scene may be a bit longer or shorter than the length the user picked, so trust the file
  const duration = (await videoDuration(o.videoFile)) ?? o.duration

  const music = await pickMusic(o, duration)
  const hits = await readHits(join(o.jobDir, 'scene'), duration)
  const sfx = await listSfx()

  // Any song (Wrenn's, the user's own, ElevenLabs) starts on its beat and is stretched to the grid when it fits
  const beat = music.file ? await beatPlan(music.file, o.signal) : undefined

  // A voice file with no sound is skipped, the rest still gets mixed
  let voiceFile: string | undefined
  let voiceLength: number | undefined
  let voiceNote: string | undefined
  if (o.voiceFile) {
    if (await isUsableSong(o.voiceFile)) {
      voiceFile = o.voiceFile
      voiceLength = await videoDuration(o.voiceFile)
    } else {
      console.warn('The voiceover is missing or has no sound, mixing without it.')
      voiceNote = "Wrenn couldn't play your voiceover, so your video has no voice."
    }
  }

  const added = await mixSound({
    videoFile: o.videoFile,
    duration,
    musicFile: music.file,
    musicStart: beat?.start,
    musicTempo: beat?.tempo,
    voiceFile,
    voiceLength,
    hits,
    sfx,
    signal: o.signal
  })
  const note = [voiceNote, music.note].filter(Boolean).join(' ')
  const song = music.file && !music.file.startsWith(o.jobDir) ? basename(music.file) : undefined
  return { added, song, note: note || undefined }
}
