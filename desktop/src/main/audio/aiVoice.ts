// The AI voice: reads scene/voice.json (written by the AI with the scenes), has ElevenLabs read
// each line (speech.ts), then puts every clip at its time on one track, voice/ai.wav, exactly as
// long as the video. addSound mixes that track in like the user's own voiceover.
// The voice is a bonus: if anything goes wrong the video still finishes, with a short note.

import { mkdir, readFile } from 'fs/promises'
import { join } from 'path'

import { parseAiJson } from '../aiJson'
import { runFfmpeg, videoDuration } from './mix'
import { speakLines } from './speech'
import { parseVoiceLines, placeClips, voiceTrackArgs } from './voice'

export type AiVoiceResult = {
  /** The finished voice track, or undefined when there's no voice */
  file?: string
  /** A short, plain note for the Done screen when the voice didn't go as picked */
  note?: string
}

export async function makeAiVoice(o: {
  jobDir: string
  apiKey: string
  /** The ElevenLabs voice id */
  voiceId: string
  /** Video length in seconds */
  duration: number
  signal?: AbortSignal
}): Promise<AiVoiceResult> {
  let raw: unknown
  try {
    raw = parseAiJson(await readFile(join(o.jobDir, 'scene', 'voice.json')))
  } catch {
    console.warn('scene/voice.json is missing or broken, the video gets no voice.')
    return { note: "The AI didn't write a voiceover script, so your video has no voice." }
  }
  const lines = parseVoiceLines(raw, o.duration)
  if (lines.length === 0) {
    console.warn('scene/voice.json has no usable lines, the video gets no voice.')
    return { note: "The AI didn't write a voiceover script, so your video has no voice." }
  }

  const outDir = join(o.jobDir, 'voice')
  let spoken: { file: string; t: number }[]
  try {
    await mkdir(outDir, { recursive: true })
    spoken = await speakLines({ apiKey: o.apiKey, voiceId: o.voiceId, lines, outDir, signal: o.signal })
  } catch (error) {
    // A cancel should stop everything, not fall back
    if (o.signal?.aborted) throw error
    const reason = (error as Error).message
    console.warn(`ElevenLabs voice failed (${reason}), the video gets no voice.`)
    // The Done screen gets the short reason only (ElevenLabs' own words stay in the log)
    const short = reason.split(': ')[0]
    return { note: `ElevenLabs didn't read the voiceover (${short}), so your video has no voice.` }
  }

  try {
    // How long each clip really is, then where it goes
    const clips: { file: string; t: number; length: number }[] = []
    for (const clip of spoken) clips.push({ ...clip, length: (await videoDuration(clip.file)) ?? 0 })
    const { placed, dropped } = placeClips(clips, o.duration)
    if (dropped > 0) console.warn(`AI voice: ${dropped} line(s) didn't fit and were left out.`)
    if (placed.length === 0) {
      return { note: "The voiceover lines didn't fit in the video, so your video has no voice." }
    }
    const file = join(outDir, 'ai.wav')
    await runFfmpeg(voiceTrackArgs(placed, o.duration, file), o.signal)
    return { file }
  } catch (error) {
    if (o.signal?.aborted) throw error
    console.warn('Putting the AI voice together failed, the video gets no voice:', error)
    return { note: "Wrenn couldn't put the voiceover together, so your video has no voice." }
  }
}
