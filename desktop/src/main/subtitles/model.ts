// The speech model (Whisper base, multilingual, 8-bit): downloaded once into the app's own
// folder, then it works offline. Wrenn downloads the files itself (not Transformers.js), so a
// slow or broken connection can pick up where it stopped, and the screen gets a real progress bar.
//
// Why whisper-base and not whisper-small: base is about 80 MB and writes down a minute of talk
// in about 15 to 20 seconds on a normal laptop. Small is about 250 MB and 3 to 4 times slower,
// for a small gain on clear speech (what talking videos are).

import { app } from 'electron'
import { createWriteStream, existsSync } from 'fs'
import { mkdir, rename, rm, stat } from 'fs/promises'
import { dirname, join } from 'path'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'

/** The model on Hugging Face: Whisper base with word timings (cross attentions) in ONNX */
export const MODEL_ID = 'onnx-community/whisper-base_timestamped'
// A fixed version, so every Wrenn gets exactly the same files
const REVISION = '608c49e61301901684bc36cac8f74b95ff6b5a8e'

// Every file Transformers.js reads for this model with dtype "q8", and its size in bytes
const FILES: { name: string; bytes: number }[] = [
  { name: 'config.json', bytes: 2243 },
  { name: 'generation_config.json', bytes: 3832 },
  { name: 'preprocessor_config.json', bytes: 339 },
  { name: 'tokenizer.json', bytes: 2480466 },
  { name: 'tokenizer_config.json', bytes: 282682 },
  { name: 'onnx/encoder_model_quantized.onnx', bytes: 23159167 },
  { name: 'onnx/decoder_model_merged_quantized.onnx', bytes: 53712708 }
]

export const MODEL_BYTES = FILES.reduce((sum, f) => sum + f.bytes, 0)
/** "about 80 MB", for the screens */
export const MODEL_MB = Math.round(MODEL_BYTES / 1_000_000 / 10) * 10

const TRIES = 4

/** Where models live: <userData>/models (Transformers.js reads <this>/<MODEL_ID>/...) */
export function modelsDir(): string {
  // Test-only: tests/subtitles.spec.ts points at a model already on disk
  if (process.env.WRENN_TEST_MODELS_DIR) return process.env.WRENN_TEST_MODELS_DIR
  return join(app.getPath('userData'), 'models')
}

function fileOnDisk(name: string): string {
  return join(modelsDir(), MODEL_ID, ...name.split('/'))
}

/** True when every file is there with the right size */
export async function modelReady(): Promise<boolean> {
  for (const f of FILES) {
    const info = await stat(fileOnDisk(f.name)).catch(() => null)
    if (!info || info.size !== f.bytes) return false
  }
  return true
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

// One file, into name.part first. A second try asks only for the bytes still missing.
async function downloadFile(
  f: { name: string; bytes: number },
  onBytes: (n: number) => void,
  signal?: AbortSignal
): Promise<void> {
  const target = fileOnDisk(f.name)
  const part = `${target}.part`
  await mkdir(dirname(target), { recursive: true })
  const url = `https://huggingface.co/${MODEL_ID}/resolve/${REVISION}/${f.name}`

  for (let attempt = 1; ; attempt++) {
    const have = existsSync(part) ? (await stat(part)).size : 0
    if (have > f.bytes) await rm(part, { force: true })
    const from = have > f.bytes ? 0 : have
    onBytes(from)
    try {
      if (from < f.bytes) {
        const response = await fetch(url, { headers: from > 0 ? { Range: `bytes=${from}-` } : {}, signal })
        const resumed = response.status === 206
        if (!response.ok || !response.body) throw new Error(`Download failed (${response.status})`)
        let got = resumed ? from : 0
        const body = Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0])
        body.on('data', (chunk: Buffer) => {
          got += chunk.length
          onBytes(got)
        })
        await pipeline(body, createWriteStream(part, { flags: resumed ? 'a' : 'w' }), { signal })
      }
      const size = (await stat(part)).size
      if (size !== f.bytes) throw new Error(`${f.name} is ${size} bytes, expected ${f.bytes}`)
      await rename(part, target)
      return
    } catch (error) {
      if (signal?.aborted || attempt >= TRIES) throw error
      console.warn(`Speech model download stopped (${f.name}, try ${attempt}), trying again:`, error)
      await sleep(1000 * attempt)
    }
  }
}

/**
 * Downloads whatever is missing. onProgress gets 0 to 1 for the whole model.
 * Throws a plain message the screen can show when it can't.
 */
export async function ensureModel(onProgress: (part: number) => void, signal?: AbortSignal): Promise<void> {
  if (await modelReady()) return
  const done = new Map<string, number>()
  const report = (): void => onProgress([...done.values()].reduce((a, b) => a + b, 0) / MODEL_BYTES)
  for (const f of FILES) {
    const info = await stat(fileOnDisk(f.name)).catch(() => null)
    if (info?.size === f.bytes) {
      done.set(f.name, f.bytes)
      continue
    }
    try {
      await downloadFile(
        f,
        (n) => {
          done.set(f.name, n)
          report()
        },
        signal
      )
    } catch (error) {
      if (signal?.aborted) throw error
      console.error('Speech model download failed:', error)
      throw new Error("Wrenn couldn't get the speech model. Check your internet and try again.")
    }
    done.set(f.name, f.bytes)
    report()
  }
}
