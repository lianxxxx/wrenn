// Reads voiceover lines out loud with ElevenLabs text to speech, using the user's own key.
// API: POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}, header xi-api-key,
// body { text, model_id, previous_text, next_text }, the answer is the MP3 itself.
// No Electron in here, so the tests can run it against a fake server on this computer.
// Never log or show the key.

import { writeFile } from 'fs/promises'
import { join } from 'path'

import { detailFrom, reasonFor } from './elevenlabs'
import type { VoiceLine } from './voice'

// Multilingual v2: ElevenLabs' most natural voice model, and it follows the brief's language
export const SPEECH_MODEL = 'eleven_multilingual_v2'
// One short line takes a few seconds. A minute means something is wrong.
const LINE_TIME_LIMIT_MS = 60 * 1000

// Where ElevenLabs is. Tests point Wrenn at a fake server on this computer with
// WRENN_TEST_ELEVENLABS_URL, and only an address on this computer is accepted.
export function elevenLabsBase(): string {
  const test = process.env.WRENN_TEST_ELEVENLABS_URL
  if (test && /^http:\/\/127\.0\.0\.1:\d+$/.test(test)) return test
  return 'https://api.elevenlabs.io'
}

// Plain reason for one failed line (never includes the key)
function speechReason(status: number): string {
  if (status === 402) return 'ElevenLabs asked for payment (no credits left)'
  return reasonFor(status)
}

// Reads one line and saves the MP3 to outFile. Throws an Error with a plain reason.
export async function speakLine(opts: {
  apiKey: string
  voiceId: string
  text: string
  previousText?: string
  nextText?: string
  outFile: string
  signal?: AbortSignal
  baseUrl?: string
}): Promise<void> {
  if (!opts.apiKey) throw new Error('no ElevenLabs key in Settings')
  const base = opts.baseUrl ?? elevenLabsBase()
  const url = `${base}/v1/text-to-speech/${encodeURIComponent(opts.voiceId)}?output_format=mp3_44100_128`

  const signals = [AbortSignal.timeout(LINE_TIME_LIMIT_MS)]
  if (opts.signal) signals.push(opts.signal)

  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'xi-api-key': opts.apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({
        text: opts.text,
        model_id: SPEECH_MODEL,
        // The lines around this one keep the tone smooth from line to line
        ...(opts.previousText ? { previous_text: opts.previousText } : {}),
        ...(opts.nextText ? { next_text: opts.nextText } : {})
      }),
      signal: AbortSignal.any(signals)
    })
  } catch (error) {
    if (opts.signal?.aborted) throw error
    const name = (error as Error).name
    throw new Error(name === 'TimeoutError' ? 'it took too long' : 'no connection to ElevenLabs')
  }

  if (!response.ok) {
    const detail = await detailFrom(response)
    throw new Error(detail ? `${speechReason(response.status)}: ${detail}` : speechReason(response.status))
  }
  const audio = Buffer.from(await response.arrayBuffer())
  if (audio.length < 500) throw new Error('ElevenLabs sent back an empty clip')
  await writeFile(opts.outFile, audio)
}

// Reads every line, one after another, into outDir/line-1.mp3, line-2.mp3, ...
// Stops at the first line that fails (the same reason would most likely hit the rest).
export async function speakLines(opts: {
  apiKey: string
  voiceId: string
  lines: VoiceLine[]
  outDir: string
  signal?: AbortSignal
  baseUrl?: string
}): Promise<{ file: string; t: number }[]> {
  const clips: { file: string; t: number }[] = []
  for (let i = 0; i < opts.lines.length; i++) {
    const file = join(opts.outDir, `line-${i + 1}.mp3`)
    await speakLine({
      apiKey: opts.apiKey,
      voiceId: opts.voiceId,
      text: opts.lines[i].text,
      previousText: opts.lines[i - 1]?.text,
      nextText: opts.lines[i + 1]?.text,
      outFile: file,
      signal: opts.signal,
      baseUrl: opts.baseUrl
    })
    clips.push({ file, t: opts.lines[i].t })
  }
  return clips
}
