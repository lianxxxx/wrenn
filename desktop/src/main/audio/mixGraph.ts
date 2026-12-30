// Builds the ffmpeg command that mixes music, a voiceover and sound effects into a finished
// (silent) MP4. Plain function (no Electron, no ffmpeg run), so the tests can check it.
// mix.ts runs it.
//
// What the ffmpeg command does:
// 1. Music: starts on its first beat and is stretched to 120 BPM (beats.ts), so it sits on
//    the scenes' 0.5 second grid. Looped if it's too short, cut to the video length, made
//    quieter, with a short fade in and out (FADE_IN and FADE_OUT below).
// 2. Voice (optional): evened out (about -16 LUFS), cut to the video length. A voice longer
//    than the video gets a short fade at the cut.
// 3. Each hit gets its effect, delayed so the effect's loud moment lands on the hit's time.
// 4. The music dips under the voice when there is one (like Edit my video, edit/filters.ts),
//    otherwise a little under the effects ("sidechaincompress").
// 5. A limiter stops anything from being too loud, then AAC audio goes into the MP4.
//    The picture is copied as it is (not encoded again), so it stays sharp and it's fast.

import type { Hit, SfxFile, SfxType } from './sounds'

export type MixArgsOptions = {
  videoFile: string
  /** Video length in seconds */
  duration: number
  musicFile?: string
  /** Seconds into the song to start playing (its first beat). Default 0. */
  musicStart?: number
  /** Speed change so the song sits on the 120 BPM grid (1 = as it is). Default 1. */
  musicTempo?: number
  /** Silence in the music, from and to (songMap.ts: one beat right before the big hit) */
  musicPause?: [number, number]
  /** The last note, in seconds: the music rings out after it. Default: a short fade at the very end. */
  musicEnd?: number
  /** The voiceover (the user's own, or Wrenn's AI voice track), played from 0 s */
  voiceFile?: string
  /** How long the voice file is, if known. Longer than the video (or unknown): faded at the cut. */
  voiceLength?: number
  hits: Hit[]
  sfx: Map<SfxType, SfxFile[]>
  /** Where ffmpeg writes */
  outFile: string
}

// How loud things are (1 = as the file is). Without a voiceover the music carries
// the video, so it stays up front and the effects sit just on top of it.
const MUSIC_VOLUME = 0.7
const SFX_VOLUME = 0.6
// Pops and clicks are files as loud as an impact, and there are many of them: they sit under the music
const SMALL_SFX = 0.3
// With a voice, the voice leads: music and effects step back
const MUSIC_UNDER_VOICE = 0.45
const SFX_UNDER_VOICE = 0.4
// Short fades: the song starts on its first beat and ends on its final hit
const FADE_IN = 0.05
const FADE_OUT = 0.6
const RING_OUT = 1.4
// A voice longer than the video fades out over this much at the cut
export const VOICE_CUT_FADE = 0.5
// Shortest piece of an effect worth playing when its start has to be cut off (seconds)
const MIN_SFX_LEFT = 0.1

// Same format for every sound before they're mixed
const FORMAT = 'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo'
// Cut rumble, then even out the loudness (-16 LUFS, about what TikTok and Reels play at)
const VOICE_LEVEL = 'highpass=f=80,loudnorm=I=-16:TP=-1.5:LRA=11'

// Seconds with 3 decimals, the way ffmpeg likes them
const sec = (n: number): string => n.toFixed(3)

// Finds a file for each hit. Variants take turns: the 1st pop uses pop-1, the 2nd pop-2, and so on.
export function placeSfx(hits: Hit[], sfx: Map<SfxType, SfxFile[]>): { file: SfxFile; t: number }[] {
  const used = new Map<SfxType, number>()
  const placed: { file: SfxFile; t: number }[] = []
  for (const hit of hits) {
    const choices = sfx.get(hit.type)
    if (!choices?.length) continue
    const n = used.get(hit.type) ?? 0
    used.set(hit.type, n + 1)
    const file = choices[n % choices.length]
    // An effect that would have to start before 0 s (a riser right at the start) gets its
    // beginning cut off. If we don't know its length, or too little would be left, skip it:
    // an effect cut down to nothing makes ffmpeg wait forever.
    const cut = file.hit - hit.t
    if (cut > 0 && (file.length === undefined || file.length - cut < MIN_SFX_LEFT)) continue
    placed.push({ file, t: hit.t })
  }
  return placed
}

/** The whole ffmpeg command line (without ffmpeg itself), or null when there's nothing to add. */
export function buildMixArgs(o: MixArgsOptions): string[] | null {
  const { duration } = o
  const placed = placeSfx(o.hits, o.sfx)
  if (!o.musicFile && !o.voiceFile && placed.length === 0) return null

  const inputs: string[] = ['-i', o.videoFile]
  const filters: string[] = []
  let next = 1 // input 0 is the video
  const hasVoice = Boolean(o.voiceFile)

  // Music
  let musicLabel: string | undefined
  if (o.musicFile) {
    // -stream_loop -1 repeats the song forever, atrim below cuts it to the video length
    inputs.push('-stream_loop', '-1', '-i', o.musicFile)
    // The last note gets a moment to sound, then fades with the logo
    const fadeOutStart = o.musicEnd === undefined ? Math.max(0, duration - FADE_OUT) : o.musicEnd + 0.15
    const fadeOut = o.musicEnd === undefined ? FADE_OUT : Math.min(RING_OUT, Math.max(0.1, duration - fadeOutStart))
    // Ends a hair early, so the hit itself is never softened. The volume changes once per block of
    // sound, and some files (FLAC) have long ones: make them short.
    const pause = o.musicPause ? `asetnsamples=n=256,volume='if(between(t,${sec(o.musicPause[0])},${sec(o.musicPause[1] - 0.02)}),0.06,1)':eval=frame,` : ''
    const musicStart = o.musicStart ?? 0
    const musicTempo = o.musicTempo ?? 1
    // Start on the first beat, then stretch to the grid (atempo keeps the pitch the same)
    const start = musicStart > 0 ? `atrim=start=${sec(musicStart)},asetpts=PTS-STARTPTS,` : ''
    const tempo = musicTempo !== 1 ? `atempo=${musicTempo.toFixed(5)},` : ''
    const volume = hasVoice ? MUSIC_UNDER_VOICE : MUSIC_VOLUME
    filters.push(
      `[${next}:a]${FORMAT},${start}${tempo}atrim=0:${sec(duration)},asetpts=PTS-STARTPTS,volume=${volume},${pause}` +
        `afade=t=in:st=0:d=${FADE_IN},afade=t=out:st=${sec(fadeOutStart)}:d=${sec(fadeOut)}[music]`
    )
    musicLabel = '[music]'
    next++
  }

  // Voice: from 0 s, cut to the video. A voice that runs past the end fades out at the cut.
  let voiceLabel: string | undefined
  if (o.voiceFile) {
    inputs.push('-i', o.voiceFile)
    // Unknown length: fade anyway, a hard cut mid-word sounds broken
    const cut = o.voiceLength === undefined || o.voiceLength > duration
    const fade = cut ? `,afade=t=out:st=${sec(Math.max(0, duration - VOICE_CUT_FADE))}:d=${VOICE_CUT_FADE}` : ''
    filters.push(`[${next}:a]${VOICE_LEVEL},${FORMAT},atrim=0:${sec(duration)},asetpts=PTS-STARTPTS${fade}[voice]`)
    voiceLabel = '[voice]'
    next++
  }

  // Effects: each one delayed so its loud moment ("hit") lands on t
  const sfxVolume = hasVoice ? SFX_UNDER_VOICE : SFX_VOLUME
  const sfxLabels: string[] = []
  placed.forEach(({ file, t }, i) => {
    inputs.push('-i', file.path)
    const delay = t - file.hit
    // Cut the beginning off if it would start before 0 s (checked above that enough is left)
    const trim = delay < 0 ? `atrim=start=${sec(-delay)},asetpts=PTS-STARTPTS,` : ''
    const delayMs = Math.round(Math.max(0, delay) * 1000)
    filters.push(`[${next}:a]${FORMAT},${trim}volume=${sec(file.type === 'pop' || file.type === 'click' ? sfxVolume * SMALL_SFX : sfxVolume)},adelay=${delayMs}:all=1[s${i}]`)
    sfxLabels.push(`[s${i}]`)
    next++
  })

  // All effects on one track. normalize=0 keeps each effect at its own volume.
  let sfxLabel: string | undefined
  if (sfxLabels.length === 1) {
    sfxLabel = sfxLabels[0]
  } else if (sfxLabels.length > 1) {
    filters.push(`${sfxLabels.join('')}amix=inputs=${sfxLabels.length}:duration=longest:normalize=0[sfx]`)
    sfxLabel = '[sfx]'
  }

  // Put it all together
  let mixLabel: string
  if (musicLabel && voiceLabel) {
    // One copy of the voice goes in the mix, the other tells the music when to dip.
    // Same as Edit my video: talking is long, so the music stays down through a sentence
    // and comes back up gently. The key copy is padded with silence: if it ended, the
    // compressor would stop the music too.
    filters.push(`${voiceLabel}asplit=2[vmix][vkey0]`)
    filters.push('[vkey0]apad[vkey]')
    filters.push(`${musicLabel}[vkey]sidechaincompress=threshold=0.02:ratio=6:attack=20:release=500[ducked]`)
    const parts = ['[ducked]', '[vmix]', ...(sfxLabel ? [sfxLabel] : [])]
    filters.push(`${parts.join('')}amix=inputs=${parts.length}:duration=longest:normalize=0[mixed]`)
    mixLabel = '[mixed]'
  } else if (musicLabel && sfxLabel) {
    // One copy of the effects goes into the mix, the other tells the compressor when to dip the music.
    // Light: about 2:1 and only on the louder effects, quick to dip, quick to come back.
    // Effects land every half second, so a heavy or slow dip would bury the music.
    filters.push(`${sfxLabel}asplit=2[sfxmix][key0]`)
    filters.push(`[key0]apad[sfxkey]`)
    filters.push(`${musicLabel}[sfxkey]sidechaincompress=threshold=0.1:ratio=2:attack=5:release=150[ducked]`)
    filters.push(`[ducked][sfxmix]amix=inputs=2:duration=longest:normalize=0[mixed]`)
    mixLabel = '[mixed]'
  } else if (voiceLabel && sfxLabel) {
    filters.push(`${voiceLabel}${sfxLabel}amix=inputs=2:duration=longest:normalize=0[mixed]`)
    mixLabel = '[mixed]'
  } else {
    mixLabel = (musicLabel ?? voiceLabel ?? sfxLabel) as string
  }

  // Pad with silence, then cut, so the sound is exactly as long as the video (never shorter,
  // never longer, so the picture is never cut). Then the limiter (about -1 dB, no auto gain).
  filters.push(`${mixLabel}apad,atrim=0:${sec(duration)},alimiter=limit=0.89:level=disabled[aout]`)

  return [
    '-y',
    '-hide_banner',
    ...inputs,
    '-filter_complex', filters.join(';'),
    '-map', '0:v',
    '-map', '[aout]',
    // Copy the picture as it is
    '-c:v', 'copy',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-ac', '2',
    // Moves the file index to the start so the video plays before it's fully loaded
    '-movflags', '+faststart',
    o.outFile
  ]
}
