// Speech to text: Whisper (model.ts) runs on the user's own computer with Transformers.js and
// ONNX Runtime. Nothing is sent anywhere. The audio comes from ffmpeg as 16 kHz mono.
//
// The model runs in its own thread (worker.ts), so Wrenn's window stays smooth while it works
// and Cancel stops it right away: the thread is ended, and a new one starts next time.

import { spawn } from 'child_process'
import { stat } from 'fs/promises'
import { join } from 'path'
import { Worker } from 'worker_threads'

import { getFfmpegPath } from '../render/render'
import { cleanWords, type Word } from './lines'
import { MODEL_ID, modelsDir } from './model'
import type { WorkerAnswer, WorkerAsk } from './worker'

const RATE = 16000
/** Talk longer than this is cut (an hour of 16 kHz audio is 230 MB in memory) */
export const MAX_SECONDS = 30 * 60

export type Transcript = {
  /** Language code Whisper heard, like "en" or "tl" */
  language: string
  /** Seconds of audio (at most MAX_SECONDS) */
  duration: number
  words: Word[]
  /** True when the file is longer than MAX_SECONDS, so the words stop there */
  cut?: boolean
}

/** The sound of any video or audio file as 16 kHz mono samples (what Whisper hears), at most
 *  MAX_SECONDS of it. cut is true when the file is longer. */
export function readAudio(file: string, signal?: AbortSignal): Promise<{ samples: Float32Array; cut: boolean }> {
  return new Promise((resolve, reject) => {
    // One second more than the limit, to know if there's more
    const args = ['-hide_banner', '-nostats', '-v', 'error', '-i', file, '-t', String(MAX_SECONDS + 1), '-vn', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', 'pipe:1']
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
      const count = Math.floor(all.length / 4)
      const keep = Math.min(count, MAX_SECONDS * RATE)
      // Copy into a fresh buffer so the samples line up on 4 bytes
      const samples = new Float32Array(keep)
      new Uint8Array(samples.buffer).set(all.subarray(0, keep * 4))
      // Half a second of slack, so a file of exactly 30 minutes isn't called long
      resolve({ samples, cut: count > (MAX_SECONDS + 0.5) * RATE })
    })
  })
}

// ---------------------------------------------------------------------------
// The speech thread
// ---------------------------------------------------------------------------

// Built by electron-vite next to the app's main file (electron.vite.config.ts). The tests run
// this file from source, so they point at the built one (test-only WRENN_TEST_TRANSCRIBE_WORKER).
function workerFile(): string {
  return process.env.WRENN_TEST_TRANSCRIBE_WORKER ?? join(__dirname, 'transcribe-worker.js')
}

/** Thrown to the other files waiting when the thread is ended for someone else's Cancel */
class ThreadStopped extends Error {}

type Waiting = { resolve: (a: Extract<WorkerAnswer, { language: string }>) => void; reject: (e: Error) => void }
let thread: { worker: Worker; waiting: Map<number, Waiting> } | undefined
let nextId = 1

function startThread(): NonNullable<typeof thread> {
  const worker = new Worker(workerFile())
  const t = { worker, waiting: new Map<number, Waiting>() }
  // An idle thread never keeps Wrenn (or a test) from closing
  worker.unref()
  worker.on('message', (answer: WorkerAnswer) => {
    const w = t.waiting.get(answer.id)
    if (!w) return
    t.waiting.delete(answer.id)
    if ('error' in answer) w.reject(new Error(answer.error))
    else w.resolve(answer)
  })
  const fail = (error: Error): void => {
    if (thread === t) thread = undefined
    for (const w of t.waiting.values()) w.reject(error)
    t.waiting.clear()
  }
  worker.on('error', fail)
  worker.on('exit', () => fail(new ThreadStopped('The speech thread stopped')))
  return t
}

// Sends the samples to the thread. A cancel ends the thread at once (the model is dropped and
// loads again next time, about a second).
function askThread(audio: Float32Array, signal?: AbortSignal): Promise<Extract<WorkerAnswer, { language: string }>> {
  if (signal?.aborted) return Promise.reject(new Error('Cancelled'))
  thread ??= startThread()
  const t = thread
  const id = nextId++
  return new Promise((resolve, reject) => {
    const onAbort = (): void => {
      t.waiting.delete(id)
      reject(new Error('Cancelled'))
      if (thread === t) thread = undefined
      void t.worker.terminate()
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    const done = (): void => signal?.removeEventListener('abort', onAbort)
    t.waiting.set(id, {
      resolve: (a) => (done(), resolve(a)),
      reject: (e) => (done(), reject(e))
    })
    // The samples are copied, not moved: if another file's Cancel ends the thread, they can be sent again
    t.worker.postMessage({ id, audio, modelsDir: modelsDir(), modelId: MODEL_ID } satisfies WorkerAsk)
    t.worker.ref()
  }).finally(() => {
    if (thread === t && t.waiting.size === 0) t.worker.unref()
  }) as Promise<Extract<WorkerAnswer, { language: string }>>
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
 * (ensureModel in model.ts). A cancel stops it right away and throws "Cancelled".
 */
export async function transcribe(file: string, signal?: AbortSignal): Promise<Transcript> {
  const info = await stat(file)
  const key = `${file}|${info.size}|${info.mtimeMs}`
  const known = cache.get(key)
  if (known) return known

  const { samples: audio, cut } = await readAudio(file, signal)
  const duration = audio.length / RATE
  let result: Transcript = { language: 'en', duration, words: [], ...(cut ? { cut } : {}) }
  if (!isSilent(audio)) {
    let out: Awaited<ReturnType<typeof askThread>>
    for (let tries = 1; ; tries++) {
      try {
        out = await askThread(audio, signal)
        break
      } catch (error) {
        // Another file's Cancel ended the thread under this one: send it again
        if (error instanceof ThreadStopped && !signal?.aborted && tries < 3) continue
        throw error
      }
    }
    if (signal?.aborted) throw new Error('Cancelled')
    const words = out.chunks.map((c) => {
      const start = c.timestamp[0] ?? 0
      // The last word sometimes has no end: give it a moment, inside the audio
      const end = c.timestamp[1] ?? Math.min(duration, start + 0.4)
      return { text: c.text, start, end }
    })
    result = { language: out.language, duration, words: cleanWords(words), ...(cut ? { cut } : {}) }
  }

  cache.set(key, result)
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string)
  return result
}
