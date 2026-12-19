// The speech model's own thread (a Node worker_thread, started by transcribe.ts). Whisper runs
// here, not in Wrenn's main process, so the window stays smooth and Cancel can stop it right
// away: transcribe.ts ends the whole thread.
//
// It gets 16 kHz mono samples and answers with the language and every word with its time.

import { parentPort } from 'worker_threads'

// No electron import here (or anything that loads it): a worker thread can't use it

export type WorkerAsk = { id: number; audio: Float32Array; modelsDir: string; modelId: string }
export type WorkerAnswer =
  | { id: number; language: string; chunks: { text: string; timestamp: [number, number | null] }[] }
  | { id: number; error: string }

const RATE = 16000
// Whisper hears 30 seconds at a time. The language is guessed from the first 30.
const WINDOW_S = 30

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
type TensorClass = new (type: string, data: BigInt64Array, dims: number[]) => unknown

let loading: Promise<{ asr: Asr; Tensor: TensorClass }> | undefined

// Loads the model once and keeps it while the thread lives (about 300 MB of memory)
function loadModel(modelsDir: string, modelId: string): NonNullable<typeof loading> {
  loading ??= (async () => {
    const t = await import('@huggingface/transformers')
    // Only the files Wrenn downloaded: Transformers.js never goes online itself
    t.env.allowRemoteModels = false
    t.env.allowLocalModels = true
    t.env.localModelPath = modelsDir
    t.env.useBrowserCache = false
    const asr = (await t.pipeline('automatic-speech-recognition', modelId, { dtype: 'q8' })) as unknown as Asr
    return { asr, Tensor: t.Tensor as unknown as TensorClass }
  })()
  // A failed load can be tried again next time
  loading.catch(() => (loading = undefined))
  return loading
}

// Transformers.js doesn't guess the language (it falls back to English), so Wrenn asks the model
// itself: which language token comes first for the opening 30 seconds
async function guessLanguage(asr: Asr, Tensor: TensorClass, audio: Float32Array): Promise<string> {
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

async function listen(ask: WorkerAsk): Promise<WorkerAnswer> {
  const { asr, Tensor } = await loadModel(ask.modelsDir, ask.modelId)
  const language = await guessLanguage(asr, Tensor, ask.audio)
  const out = await asr(ask.audio, {
    return_timestamps: 'word',
    chunk_length_s: WINDOW_S,
    stride_length_s: 5,
    language,
    task: 'transcribe'
  })
  return { id: ask.id, language, chunks: out.chunks ?? [] }
}

// One file at a time: the model is big, and two at once would only be slower
let queue: Promise<unknown> = Promise.resolve()
parentPort?.on('message', (ask: WorkerAsk) => {
  queue = queue.then(async () => {
    let answer: WorkerAnswer
    try {
      answer = await listen(ask)
    } catch (error) {
      answer = { id: ask.id, error: error instanceof Error ? (error.stack ?? error.message) : String(error) }
    }
    parentPort?.postMessage(answer)
  })
})
