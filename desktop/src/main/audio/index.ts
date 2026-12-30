// Adds music, a voiceover and sound effects to a rendered video. jobs/ calls addSound() once the
// silent MP4 is ready. Sound is a bonus: if something is missing, we do less (sfx only,
// or no sound at all), and the video always still finishes.

import { mkdir } from 'fs/promises'
import { existsSync } from 'fs'
import { basename, join } from 'path'

import type { MusicChoice } from '../../preload'
import { getSettings } from '../settings'
import { BEAT_RATE, beatPlan, readSamples } from './beats'
import { makeElevenLabsSong } from './elevenlabs'
import { mixSound, videoDuration } from './mix'
import { type KeepTiming, songMap, type SongMap } from './songMap'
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
  /** The map of that song the video was built on (planSong) */
  map?: SongMap
  /** Another song for a finished video: it has to land on these moments */
  keep?: KeepTiming
  signal?: AbortSignal
}

// How much of a song is read for its map
const MAP_SECONDS = 180

export type PlannedSong = { song?: string; map: SongMap }

/**
 * Picks the song and reads its map, before the video is made. The user's own song, or one of
 * Wrenn's for this vibe: the job id picks, and a song with a real hit goes first.
 * Undefined when there's none with a clear beat. Then the old way still works (beatPlan, 120 BPM).
 */
export async function planSong(o: { jobId: string; vibe: string; duration: number; ownSongFile?: string; notSong?: string; keep?: KeepTiming; signal?: AbortSignal }): Promise<PlannedSong | undefined> {
  const read = async (file: string): Promise<SongMap | undefined> => {
    try {
      return songMap(await readSamples(file, o.signal, MAP_SECONDS), BEAT_RATE, o.duration, o.keep)
    } catch (error) {
      console.warn(`Could not read the map of ${basename(file)}:`, error)
      return undefined
    }
  }
  if (o.ownSongFile) {
    const map = await read(o.ownSongFile)
    return map && { map }
  }
  const songs = (await listSongs(o.vibe)).filter((file) => basename(file) !== o.notSong)
  let flat: PlannedSong | undefined
  for (let i = 0; i < songs.length && !o.signal?.aborted; i++) {
    const file = songs[(hashText(o.jobId) + i) % songs.length]
    const map = await read(file)
    if (!map) continue
    if (map.strong) return { song: basename(file), map }
    flat ??= { song: basename(file), map }
  }
  return flat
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
  // The file name of the song, when it's one of Wrenn's own, and its map if the video follows it
  song?: string
  map?: SongMap
  // A short, plain note for the Done screen when something didn't go as picked
  note?: string
}

// Throws only if the mix itself failed or was cancelled, and then the silent video is left untouched.
export async function addSound(o: AddSoundOptions): Promise<SoundResult> {
  // The scene may be a bit longer or shorter than the length the user picked, so trust the file
  const duration = (await videoDuration(o.videoFile)) ?? o.duration

  let { song: want, map } = o
  let beatNote: string | undefined
  if (o.keep && !want && o.music === 'wrenn') {
    const planned = await planSong({ ...o, ownSongFile: undefined })
    want = planned?.song
    map = planned?.map
    if (!planned) beatNote = "No other song with this vibe has the same beat, so the cuts may not land on the music. Another vibe can fit better."
  }
  const music = await pickMusic({ ...o, song: want }, duration)
  // Another song than planned (the file broke, or ElevenLabs failed): the map isn't about this one
  if (!music.file || (o.music === 'own' ? music.file !== o.ownSongFile : basename(music.file) !== want)) map = undefined
  const hits = await readHits(join(o.jobDir, 'scene'), duration)
  const sfx = await listSfx()

  // Without a map, the song starts on its beat and is stretched to the 120 BPM grid when it fits
  const beat = map ?? (music.file ? await beatPlan(music.file, o.signal) : undefined)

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
    // Under a voice the music is low already: a hole in it would sound like a mistake
    musicPause: map && !voiceFile ? [map.bigHit - map.beat, map.bigHit] : undefined,
    musicEnd: map?.lastNote,
    voiceFile,
    voiceLength,
    hits,
    sfx,
    signal: o.signal
  })
  const note = [voiceNote, music.note, beatNote].filter(Boolean).join(' ')
  const song = music.file && !music.file.startsWith(o.jobDir) ? basename(music.file) : undefined
  return { added, song, map, note: note || undefined }
}
