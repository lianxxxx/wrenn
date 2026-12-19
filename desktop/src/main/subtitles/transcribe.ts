// Speech to text: Whisper (model.ts) runs on the user's own computer with Transformers.js and
// ONNX Runtime. Nothing is sent anywhere. The audio comes from ffmpeg as 16 kHz mono.
//
// It runs in the main process. The heavy part (the model) runs in ONNX Runtime's own threads,
// so Wrenn's window stays smooth while it works.

import { spawn } from 'child_process'
import { stat } from 'fs/promises'

import { getFfmpegPath } from '../render/render'
import { cleanWords, type Word } from './lines'
import { MODEL_ID, modelsDir } from './model'

const RATE = 16000
// Whisper hears 30 seconds at a time. The language is guessed from the first 30.
const WINDOW_S = 30
// Talk longer than this is cut (an hour of 16 kHz audio is 230 MB in memory)
const MAX_SECONDS = 30 * 60

export type Transcript = {
  /** Language code Whisper heard, like "en" or "tl" */
  language: string
  /** Seconds of audio */
  duration: number
  words: Word[]
}

// The few bits of Transformers.js Wrenn uses, typed loosely on purpose: its own types are huge
type TensorLike = { data: ArrayLike<number>; dims: number[] }
type Asr = {
  (audio: Float32Array, options: Record<string, unknown>): Promise<{ text: string; chunks?: { text: string; timestamp: [number, number | null] }[] }>
  processor: (audio: Float32Array) => Promise<{ input_features: unknown }>
  model: {
    (inputs: Record<string, unknown>): Promise<{ logits: TensorLike }>
    generation_config: { decoder_start_token_id: number; lang_to_id: Record<string, number> }
  }
}

let loading: Promise<{ asr: Asr; Tensor: new (type: string, data: BigInt64Array, dims: number[]) => unknown }> | undefined

// Loads the model once and keeps it (about 300 MB of memory while Wrenn is open)
function loadModel(): NonNullable<typeof loading> {
  loading ??= (async () => {
    const t = await import('@huggingface/transformers')
    // Only the files Wrenn downloaded: Transformers.js never goes online itself
    t.env.allowRemoteModels = false
    t.env.allowLocalModels = true
    t.env.localModelPath = modelsDir()
    t.env.useBrowserCache = false
    const asr = (await t.pipeline('automatic-speech-recognition', MODEL_ID, { dtype: 'q8' })) as unknown as Asr
    return { asr, Tensor: t.Tensor as unknown as new (type: string, data: BigInt64Array, dims: number[]) => unknown }
  })()
  // A failed load can be tried again next time
  loading.catch(() => (loading = undefined))
  return loading
}

/** The sound of any video or audio file as 16 kHz mono samples (what Whisper hears) */
export function readAudio(file: string, signal?: AbortSignal): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    const args = ['-hide_banner', '-nostats', '-v', 'error', '-i', file, '-t', String(MAX_SECONDS), '-vn', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', 'pipe:1']
    const ffmpeg = spawn(getFfmpegPath(), args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    const chunks: Buffer[] = []
    let log = ''
    ffmpeg.stdout.on('data', (c: Buffer) => chunks.push(c))
    ffmpeg.stderr.on('data', (c) => (log = (log + String(c)).slice(-4000)))
    const onAbort = (): void => void ffmpeg.kill('SIGKILL')
    signal?.addEventListener('abort', onAbort, { once: true })
    ffmpeg.on('error', reject)
    ffmpeg.on('close', (code) => {
      signal?.removeEventListener('abort', onAbort)
      if (signal?.aborted) return reject(new Error('Cancelled'))
      if (code !== 0) return reject(new Error(`ffmpeg couldn't read the sound (code ${code})\n${log}`))
      const all = Buffer.concat(chunks)
      // Copy into a fresh buffer so the samples line up on 4 bytes
      const samples = new Float32Array(Math.floor(all.length / 4))
      new Uint8Array(samples.buffer).set(all.subarray(0, samples.length * 4))
      resolve(samples)
    })
  })
}

// Transformers.js doesn't guess the language (it falls back to English), so Wrenn asks the model
// itself: which language token comes first for the opening 30 seconds
async function guessLanguage(asr: Asr, Tensor: NonNullable<Awaited<typeof loading>>['Tensor'], audio: Float32Array): Promise<string> {
  const { input_features } = await asr.processor(audio.subarray(0, RATE * WINDOW_S))
  const config = asr.model.generation_config
  const start = new Tensor('int64', BigInt64Array.from([BigInt(config.decoder_start_token_id)]), [1, 1])
  const { logits } = await asr.model({ input_features, decoder_input_ids: start })
  const vocab = logits.dims[logits.dims.length - 1]
  const offset = logits.data.length - vocab
  let best = { code: 'en', score: -Infinity }
  for (const [token, id] of Object.entries(config.lang_to_id)) {
    const score = logits.data[offset + id]
    if (score > best.score) best = { code: token.replace(/[<|>]/g, ''), score }
  }
  return best.code
}

// Quieter than this all the way through: there's no talk to write down (Whisper would make
// something up on silence)
const SILENT_RMS = 0.003

function isSilent(audio: Float32Array): boolean {
  if (audio.length === 0) return true
  let sum = 0
  for (let i = 0; i < audio.length; i++) sum += audio[i] * audio[i]
  return Math.sqrt(sum / audio.length) < SILENT_RMS
}

// The same file is often transcribed twice (the editor saves again): keep the last few
const cache = new Map<string, Transcript>()
const CACHE_SIZE = 8

/**
 * Every word said in a video or audio file, with its time. The model must be downloaded first
 * (ensureModel in model.ts). A cancel throws once the current step ends.
 */
export async function transcribe(file: string, signal?: AbortSignal): Promise<Transcript> {
  const info = await stat(file)
  const key = `${file}|${info.size}|${info.mtimeMs}`
  const known = cache.get(key)
  if (known) return known

  const audio = await readAudio(file, signal)
  const duration = audio.length / RATE
  let result: Transcript = { language: 'en', duration, words: [] }
  if (!isSilent(audio)) {
    const { asr, Tensor } = await loadModel()
    if (signal?.aborted) throw new Error('Cancelled')
    const language = await guessLanguage(asr, Tensor, audio)
    if (signal?.aborted) throw new Error('Cancelled')
    const out = await asr(audio, {
      return_timestamps: 'word',
      chunk_length_s: WINDOW_S,
      stride_length_s: 5,
      language,
      task: 'transcribe'
    })
    if (signal?.aborted) throw new Error('Cancelled')
    const words = (out.chunks ?? []).map((c) => {
      const start = c.timestamp[0] ?? 0
      // The last word sometimes has no end: give it a moment, inside the audio
      const end = c.timestamp[1] ?? Math.min(duration, start + 0.4)
      return { text: c.text, start, end }
    })
    result = { language, duration, words: cleanWords(words) }
  }

  cache.set(key, result)
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string)
  return result
}
