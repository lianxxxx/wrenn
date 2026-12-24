// Edit my video: builds the ffmpeg commands. Plain functions (no Electron, no ffmpeg run),
// so the tests can check every option without making a video.
//
// The edit is one ffmpeg command:
// 1. Picture and sound are cut into the pieces to keep (trim), then joined again (concat).
// 2. Picture: crop and scale to the size, the color look, then BT.709 like render.ts,
//    so colors look the same on phones.
// 3. Sound: the video's own sound (cleaned up if asked), the user's voiceover, and the music,
//    which starts on its beat and dips under the voice (sidechaincompress).

import type { EditLook } from '../../preload'
import type { SizeId } from '../../preload'
import type { AudioKind } from '../../shared/timeline'
import { FADE_SECONDS, MARK_BOTTOM, MARK_HEIGHT, MARK_SECONDS } from '../render/watermark'
import { assFilter, filterPath } from '../subtitles/ass'
import { totalLength, type Hdr, type Segment } from './parse'

export type { EditLook } from '../../preload'

// One-tap color looks, each a short chain of ffmpeg filters. Kept gentle: this is the
// user's own face and room, so nothing that turns skin orange or green.
export const LOOKS: { id: EditLook; name: string; filter: string }[] = [
  { id: 'none', name: 'None', filter: '' },
  // A little more life, still true to the room
  { id: 'natural', name: 'Natural', filter: 'eq=contrast=1.05:saturation=1.12:gamma=1.02' },
  // Golden hour: warmer midtones and highlights
  { id: 'warm', name: 'Warm', filter: 'colorbalance=rm=0.06:bm=-0.06:rh=0.04:bh=-0.04,eq=saturation=1.08' },
  // Clean and crisp: slightly blue
  { id: 'cool', name: 'Cool', filter: 'colorbalance=rs=-0.04:bs=0.06:rm=-0.04:bm=0.05,eq=contrast=1.04' },
  // Bold colors and contrast, for bright product shots
  { id: 'punchy', name: 'Punchy', filter: 'eq=contrast=1.14:saturation=1.35:gamma=0.98' },
  // Soft blacks, warm highlights, cool shadows, a bit less color
  {
    id: 'film',
    name: 'Film',
    filter: "curves=all='0/0.06 0.25/0.23 0.75/0.79 1/0.95',colorbalance=rs=-0.03:bs=0.04:rh=0.05:bh=-0.04,eq=saturation=0.88"
  },
  { id: 'bw', name: 'B&W', filter: 'hue=s=0,eq=contrast=1.12' }
]

export function lookFilter(id: EditLook): string {
  return LOOKS.find((l) => l.id === id)?.filter ?? ''
}

// Pixel size of each size choice (same as the template path)
export const SIZE_PX: Record<SizeId, { width: number; height: number }> = {
  reels: { width: 1080, height: 1920 },
  feed: { width: 1080, height: 1350 },
  square: { width: 1080, height: 1080 },
  youtube: { width: 1920, height: 1080 }
}

/** Crop the middle to the size's shape, then scale. "keep" only makes width and height even (H.264 needs it). */
export function reframeFilter(size: SizeId | 'keep'): string {
  if (size === 'keep') return 'scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1'
  const { width: w, height: h } = SIZE_PX[size]
  return `crop='min(iw,ih*${w}/${h})':'min(ih,iw*${h}/${w})',scale=${w}:${h},setsar=1`
}

// Same as render.ts: convert with BT.709 and label it, so phones show the real colors
const BT709 = 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'

/**
 * HDR to normal color. Without it, HDR clips (many iPhone videos) come out flat and grey.
 * zscale reads the levels (full or limited) from the video itself.
 * 203 is how bright normal white is in HDR video. Mobius keeps everything up to the bright parts
 * as it was filmed and only squeezes the highlights (measured: greys land within 1 of 255).
 */
export function hdrFilter(hdr: Hdr): string {
  return (
    `zscale=tin=${hdr}:pin=bt2020:min=bt2020nc:t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,` +
    'tonemap=tonemap=mobius:param=0.7:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p'
  )
}

// Same format for every sound before they're mixed
const FORMAT = 'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo'

// Clean up a voice: cut hum and rumble under 80 Hz, take out light hiss, then even out the
// loudness (-16 LUFS, about what TikTok and Reels play at)
const CLEAN = 'highpass=f=80,afftdn=nf=-25,loudnorm=I=-16:TP=-1.5:LRA=11'

// How loud things are (1 = as the file is)
const MUSIC_ALONE = 0.7
// Under a voice the music sits lower, and dips more when someone talks
const MUSIC_UNDER_VOICE = 0.45
// The video's own sound when a voiceover plays over it
const ORIGINAL_UNDER_VOICEOVER = 0.5
const FADE_IN = 0.05
const FADE_OUT = 1

const sec = (n: number): string => n.toFixed(3)

export type EditCommand = {
  input: string
  /** Where ffmpeg writes (an .mp4.part file, so it never shows in "Your videos" half made) */
  output: string
  hasAudio: boolean
  /** The pieces to keep, or null for the whole video */
  segments: Segment[] | null
  /** Length after the cuts, in seconds */
  duration: number
  cleanAudio: boolean
  look: EditLook
  size: SizeId | 'keep'
  /** Keep the video's own sound. Off: only the voiceover and music play. */
  keepOriginalSound: boolean
  /** The user's voiceover file, played from the start */
  voiceover?: string
  /** The song, where its first beat is, and the speed change from beats.ts */
  music?: { file: string; start: number; tempo: number }
  /** Set when the video is HDR: it's turned into normal color */
  hdr?: Hdr
}

// Step 1 and 2 of every edit: cut the video into the pieces to keep and join them, then size,
// look and BT.709. Adds to graph, and returns the label of the video's own sound after the
// cuts (undefined when it isn't used).
function cutAndPicture(
  graph: string[],
  o: { segments: Segment[] | null; useOriginal: boolean; look: EditLook; size: SizeId | 'keep'; overlay?: string; mark?: Mark; hdr?: Hdr }
): string | undefined {
  let video = '[0:v]'
  let original: string | undefined = o.useOriginal ? '[0:a]' : undefined
  if (o.segments && o.segments.length > 0) {
    const n = o.segments.length
    graph.push(`[0:v]split=${n}${o.segments.map((_, i) => `[sv${i}]`).join('')}`)
    if (o.useOriginal) graph.push(`[0:a]asplit=${n}${o.segments.map((_, i) => `[sa${i}]`).join('')}`)
    const joined: string[] = []
    o.segments.forEach((s, i) => {
      graph.push(`[sv${i}]trim=start=${sec(s.start)}:end=${sec(s.end)},setpts=PTS-STARTPTS[cv${i}]`)
      joined.push(`[cv${i}]`)
      if (o.useOriginal) {
        graph.push(`[sa${i}]atrim=start=${sec(s.start)}:end=${sec(s.end)},asetpts=PTS-STARTPTS[ca${i}]`)
        joined.push(`[ca${i}]`)
      }
    })
    graph.push(`${joined.join('')}concat=n=${n}:v=1:a=${o.useOriginal ? 1 : 0}[cv]${o.useOriginal ? '[ca]' : ''}`)
    video = '[cv]'
    if (o.useOriginal) original = '[ca]'
  }

  const look = lookFilter(o.look)
  // HDR to normal color after the size (fewer pixels to work on) and before the look
  const size = `${reframeFilter(o.size)}${o.hdr ? `,${hdrFilter(o.hdr)}` : ''}`
  // overlay: the subtitles, drawn after the size and look so they keep their own color
  const overlay = o.overlay ? `${o.overlay},` : ''
  if (!o.mark) {
    graph.push(`${video}${size},${look ? `${look},` : ''}${overlay}${BT709}[vout]`)
    return original
  }
  // The Wrenn logo on top of everything, so the look doesn't tint it
  graph.push(`${video}${size},${look ? `${look},` : ''}${o.overlay ?? 'null'}[pic]`)
  graph.push(...markFilter(o.mark, '[pic]', '[marked]'))
  graph.push(`[marked]${BT709}[vout]`)
  return original
}

/** The Wrenn logo (render/watermark.ts): its picture, the video's size and its length after the cuts */
export type Mark = { file: string; frame: { width: number; height: number }; duration: number }

/**
 * Lays the logo pill over a video: centered, low in the frame, fading in for the last second.
 * Same size and place as on template videos (MARK_HEIGHT, MARK_BOTTOM in render/watermark.ts).
 */
export function markFilter(mark: Mark, input: string, output: string): string[] {
  const start = Math.max(0, mark.duration - MARK_SECONDS)
  const height = Math.max(2, Math.round((Math.min(mark.frame.width, mark.frame.height) * MARK_HEIGHT) / 2) * 2)
  return [
    // The picture is one frame: loop it, size it from the video's shorter side (keeping the
    // pill's shape), then fade it in from see-through
    `movie=${filterPath(mark.file)},loop=-1:1:0,setpts=N/FRAME_RATE/TB,scale=-2:${height},format=rgba,` +
      `fade=t=in:st=${sec(start)}:d=${FADE_SECONDS}:alpha=1[wm]`,
    `${input}[wm]overlay=x=(W-w)/2:y=H*${1 - MARK_BOTTOM}-h:shortest=1:enable='gte(t,${sec(start)})'${output}`
  ]
}

// Several sounds into one (amix needs at least two)
function mixAll(graph: string[], labels: string[], out: string): string | undefined {
  if (labels.length === 0) return undefined
  if (labels.length === 1) return labels[0]
  graph.push(`${labels.join('')}amix=inputs=${labels.length}:duration=longest:normalize=0[${out}]`)
  return `[${out}]`
}

// The music dips while the voice talks. One copy of the voice goes in the mix, the other
// tells the music when to dip. Slower than the effects ducking in mix.ts: talking is long, so
// the music should stay down through a sentence and come back up gently.
function duckUnder(graph: string[], voice: string, music: string): string {
  graph.push(`${voice}asplit=2[vmix][vkey0]`)
  graph.push('[vkey0]apad[vkey]')
  graph.push(`${music}[vkey]sidechaincompress=threshold=0.02:ratio=6:attack=20:release=500[ducked]`)
  graph.push('[ducked][vmix]amix=inputs=2:duration=longest:normalize=0[mixed]')
  return '[mixed]'
}

// Everything after the filter graph: H.264 + AAC with the BT.709 tags, exactly "duration" long
function outputArgs(inputs: string[], graph: string[], sound: string | undefined, duration: number, output: string): string[] {
  // Exactly as long as the picture, then a limiter (about -1 dB) so nothing clips
  if (sound) graph.push(`${sound}apad,atrim=0:${sec(duration)},alimiter=limit=0.89:level=disabled[aout]`)
  return [
    '-y',
    '-hide_banner',
    '-nostats',
    // Progress lines on stdout ("out_time_us=..."), read by run.ts for the bar
    '-progress', 'pipe:1',
    ...inputs,
    '-filter_complex', graph.join(';'),
    '-map', '[vout]',
    ...(sound ? ['-map', '[aout]'] : []),
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '20',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-color_range', 'tv',
    ...(sound ? ['-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2'] : []),
    '-t', sec(duration),
    '-movflags', '+faststart',
    // The file name ends in .part, so ffmpeg is told the format
    '-f', 'mp4',
    output
  ]
}

/** The whole ffmpeg command line (without the ffmpeg program itself). */
export function buildEditArgs(o: EditCommand): string[] {
  const inputs = ['-i', o.input]
  const graph: string[] = []
  const useOriginal = o.hasAudio && o.keepOriginalSound

  // 1 and 2. Cut, then picture: size, look, then BT.709
  const original = cutAndPicture(graph, { segments: o.segments, useOriginal, look: o.look, size: o.size, hdr: o.hdr })

  // 3. Sound
  const clean = o.cleanAudio ? `${CLEAN},` : ''
  let next = 1
  const voices: string[] = []
  if (original) {
    const quieter = o.voiceover ? `,volume=${ORIGINAL_UNDER_VOICEOVER}` : ''
    graph.push(`${original}${clean}${FORMAT}${quieter}[orig]`)
    voices.push('[orig]')
  }
  if (o.voiceover) {
    inputs.push('-i', o.voiceover)
    graph.push(`[${next}:a]${clean}${FORMAT}[vo]`)
    voices.push('[vo]')
    next++
  }
  const voice = mixAll(graph, voices, 'voice')

  let sound = voice
  if (o.music) {
    // -stream_loop -1 repeats the song forever, atrim cuts it to the video length
    inputs.push('-stream_loop', '-1', '-i', o.music.file)
    const start = o.music.start > 0 ? `atrim=start=${sec(o.music.start)},asetpts=PTS-STARTPTS,` : ''
    const tempo = o.music.tempo !== 1 ? `atempo=${o.music.tempo.toFixed(5)},` : ''
    const volume = voice ? MUSIC_UNDER_VOICE : MUSIC_ALONE
    const fadeOut = Math.max(0, o.duration - FADE_OUT)
    graph.push(
      `[${next}:a]${FORMAT},${start}${tempo}atrim=0:${sec(o.duration)},asetpts=PTS-STARTPTS,volume=${volume},` +
        `afade=t=in:st=0:d=${FADE_IN},afade=t=out:st=${sec(fadeOut)}:d=${FADE_OUT}[music]`
    )
    next++
    sound = voice ? duckUnder(graph, voice, '[music]') : '[music]'
  }

  return outputArgs(inputs, graph, sound, o.duration, o.output)
}

/** A sound placed on the editor timeline (see shared/timeline.ts) */
export type PlacedSound = { file: string; kind: AudioKind; at: number; start: number; end: number }

export type TimelineCommand = {
  input: string
  output: string
  hasAudio: boolean
  /** The pieces of the video, in the order they play */
  clips: Segment[]
  cleanAudio: boolean
  look: EditLook
  size: SizeId | 'keep'
  /** 0 to 2 for each track (1 = as the file is) */
  volume: { video: number; voice: number; sound: number }
  /** Music and effects dip under the voice */
  duck: boolean
  voice: PlacedSound[]
  /** Music and sound effects */
  sound: PlacedSound[]
  /** Subtitles to burn in: the .ass file (subtitles/ass.ts) and the folder with its font */
  subtitles?: { assFile: string; fontsDir: string }
  /** The editor's text on screen: its .ass file (edit/textAss.ts) and the folder with its font */
  text?: { assFile: string; fontsDir: string }
  /** The Wrenn logo on the last second, when the watermark is on: its picture and the video's final size */
  mark?: { file: string; frame: { width: number; height: number } }
  /** Set when the video is HDR: it's turned into normal color */
  hdr?: Hdr
}

// Music fades in and out over this much (or a third of the clip, if it's short)
const CLIP_FADE = 0.6

// Pieces of a split sound that still touch become one again, so there's no dip at the split and
// the song fades out like it was never split.
function joinSplits(list: PlacedSound[]): PlacedSound[] {
  const near = (x: number, y: number): boolean => Math.abs(x - y) < 0.002
  const joined: PlacedSound[] = []
  for (const c of [...list].sort((a, b) => a.at - b.at)) {
    // The piece this one carries on from: it ends where this one starts, on the timeline and in the file
    const before = joined.find((p) => p.kind === c.kind && p.file === c.file && near(p.end, c.start) && near(p.at + p.end - p.start, c.at))
    if (before) before.end = c.end
    else joined.push({ ...c })
  }
  return joined
}

/** The ffmpeg command for the editor: the user's own cuts, voice clips and sounds, each at its time. */
export function buildTimelineArgs(o: TimelineCommand): string[] {
  const inputs = ['-i', o.input]
  const graph: string[] = []
  const duration = totalLength(o.clips)
  const useOriginal = o.hasAudio && o.volume.video > 0

  // 1 and 2. The user's pieces, then size, look and BT.709
  // Subtitles, then the text on screen (drawn over them if they meet)
  const burns = [o.subtitles, o.text].filter((b) => b !== undefined).map((b) => assFilter(b.assFile, b.fontsDir))
  const overlay = burns.length ? burns.join(',') : undefined
  const mark = o.mark ? { ...o.mark, duration } : undefined
  const original = cutAndPicture(graph, { segments: o.clips, useOriginal, look: o.look, size: o.size, overlay, mark, hdr: o.hdr })

  // Only what plays before the end, cut short if it runs past it
  const placed = (list: PlacedSound[]): PlacedSound[] =>
    list
      .filter((c) => c.at < duration - 0.01 && c.end > c.start)
      .map((c) => ({ ...c, end: Math.min(c.end, c.start + (duration - c.at)) }))

  const clean = o.cleanAudio ? `${CLEAN},` : ''
  let next = 1
  // all=1: the same wait on both stereo sides
  const delay = (at: number): string => `adelay=${Math.round(at * 1000)}:all=1`

  // 3. The video's own sound, then each voice clip at its time
  const orig: string[] = []
  if (original) {
    graph.push(`${original}${clean}${FORMAT},volume=${o.volume.video.toFixed(3)}[orig]`)
    orig.push('[orig]')
  }
  const voices: string[] = []
  joinSplits(placed(o.voice)).forEach((c, i) => {
    inputs.push('-i', c.file)
    graph.push(
      `[${next}:a]atrim=start=${sec(c.start)}:end=${sec(c.end)},asetpts=PTS-STARTPTS,${clean}${FORMAT},` +
        `volume=${o.volume.voice.toFixed(3)},${delay(c.at)}[vo${i}]`
    )
    voices.push(`[vo${i}]`)
    next++
  })
  const voice = mixAll(graph, voices, 'voice')

  // 4. Music and sound effects. Music fades in and out, effects play as they are.
  const sounds: string[] = []
  joinSplits(placed(o.sound)).forEach((c, i) => {
    inputs.push('-i', c.file)
    const len = c.end - c.start
    let fades = ''
    if (c.kind === 'music') {
      const fade = Math.min(CLIP_FADE, len / 3)
      fades = `afade=t=in:st=0:d=${FADE_IN},afade=t=out:st=${sec(len - fade)}:d=${sec(fade)},`
    }
    graph.push(
      `[${next}:a]${FORMAT},atrim=start=${sec(c.start)}:end=${sec(c.end)},asetpts=PTS-STARTPTS,` +
        `volume=${o.volume.sound.toFixed(3)},${fades}${delay(c.at)}[sx${i}]`
    )
    sounds.push(`[sx${i}]`)
    next++
  })
  const music = mixAll(graph, sounds, 'snd')

  // The music dips only under the Voice track (like the preview), not under the video's own sound
  const rest: string[] = []
  if (voice && music && o.duck) rest.push(duckUnder(graph, voice, music))
  else rest.push(...(voice ? [voice] : []), ...(music ? [music] : []))
  const sound = mixAll(graph, [...orig, ...rest], 'all')

  return outputArgs(inputs, graph, sound, duration, o.output)
}

/** One small still per look, all from the same frame (one decode, one output per look). */
export function stillArgs(input: string, at: number, outputs: { id: EditLook; file: string }[], hdr?: Hdr): string[] {
  const n = outputs.length
  const graph = [`[0:v]scale=-2:320,${hdr ? `${hdrFilter(hdr)},` : ''}split=${n}${outputs.map((_, i) => `[p${i}]`).join('')}`]
  outputs.forEach((o, i) => graph.push(`[p${i}]${lookFilter(o.id) || 'null'}[o${i}]`))
  const outs = outputs.flatMap((o, i) => ['-map', `[o${i}]`, '-frames:v', '1', '-q:v', '4', o.file])
  return ['-y', '-hide_banner', '-ss', sec(at), '-i', input, '-filter_complex', graph.join(';'), ...outs]
}
