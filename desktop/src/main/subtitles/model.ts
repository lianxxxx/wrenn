// The speech model (Whisper base, multilingual, 8-bit): downloaded once into the app's own
// folder, then it works offline. Wrenn downloads the files itself (not Transformers.js), so a
// slow or broken connection can pick up where it stopped, and the screen gets a real progress bar.
//
// Why whisper-base and not whisper-small: base is about 80 MB and writes down a minute of talk
// in about 15 to 20 seconds on a normal laptop. Small is about 250 MB and 3 to 4 times slower,
// for a small gain on clear speech (what talking videos are).
//
// Every file is checked against its SHA-256 before it's used, so a broken download or a
// changed file on the server never reaches the speech engine.

import { app } from 'electron'
import { createHash } from 'crypto'
import { createReadStream, createWriteStream, existsSync } from 'fs'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'

/** The model on Hugging Face: Whisper base with word timings (cross attentions) in ONNX */
export const MODEL_ID = 'onnx-community/whisper-base_timestamped'
// A fixed version, so every Wrenn gets exactly the same files
const REVISION = '608c49e61301901684bc36cac8f74b95ff6b5a8e'

export type ModelFile = { name: string; bytes: number; sha256: string }

// Every file Transformers.js reads for this model with dtype "q8", its size in bytes and its
// SHA-256 at REVISION (the .onnx ones from Hugging Face's LFS info, the rest hashed by hand)
export const MODEL_FILES: ModelFile[] = [
  { name: 'config.json', bytes: 2243, sha256: 'f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b' },
  { name: 'generation_config.json', bytes: 3832, sha256: '61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0' },
  { name: 'preprocessor_config.json', bytes: 339, sha256: 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d' },
  { name: 'tokenizer.json', bytes: 2480466, sha256: '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566' },
  { name: 'tokenizer_config.json', bytes: 282682, sha256: '2e036e4dbacfdeb7242c7d4ec4149f4a16e86026048f94d1637e3a8ee9c6a573' },
  { name: 'onnx/encoder_model_quantized.onnx', bytes: 23159167, sha256: '2714484ebe1bae7c1646e8eadb768bb9d415cf11763466d21f23039a29c62e6f' },
  { name: 'onnx/decoder_model_merged_quantized.onnx', bytes: 53712708, sha256: 'cf9a8d5bcddc0917a0078135b484cedcaf44f28909cd91910abd29dced9171db' }
]

const FILES = MODEL_FILES

export const MODEL_BYTES = FILES.reduce((sum, f) => sum + f.bytes, 0)
/** "about 80 MB", for the screens */
export const MODEL_MB = Math.round(MODEL_BYTES / 1_000_000 / 10) * 10

const TRIES = 4
// Written next to the files once all of them passed the check
const CHECKED_FILE = 'wrenn-checked.json'

/** Where models live: <userData>/models (Transformers.js reads <this>/<MODEL_ID>/...) */
export function modelsDir(): string {
  // Test-only: tests/subtitles.spec.ts points at a model already on disk
  if (process.env.WRENN_TEST_MODELS_DIR) return process.env.WRENN_TEST_MODELS_DIR
  return join(app.getPath('userData'), 'models')
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** The SHA-256 of a file on disk, as hex */
export async function sha256Of(file: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(createReadStream(file), hash)
  return hash.digest('hex')
}

type Downloader = {
  /** True when every file is there with the right size and all of them passed the check */
  ready: () => Promise<boolean>
  /**
   * Downloads whatever is missing. onProgress gets 0 to 1 for the whole model. Callers at the
   * same time share one download. Throws a plain message the screen can show when it can't.
   */
  ensure: (onProgress: (part: number) => void, signal?: AbortSignal) => Promise<void>
}

/**
 * A downloader for a set of files from baseUrl into dir(). Exported for the tests, which use
 * their own small files on a server on 127.0.0.1. The app uses ensureModel and modelReady below.
 */
export function makeDownloader(o: { files: ModelFile[]; baseUrl: string; dir: () => string; label: string; retryMs?: number }): Downloader {
  const total = o.files.reduce((sum, f) => sum + f.bytes, 0)
  const onDisk = (name: string): string => join(o.dir(), ...name.split('/'))
  const checkedFile = (): string => join(o.dir(), CHECKED_FILE)
  const retryMs = o.retryMs ?? 1000

  async function ready(): Promise<boolean> {
    for (const f of o.files) {
      const info = await stat(onDisk(f.name)).catch(() => null)
      if (!info || info.size !== f.bytes) return false
    }
    const checked = await readFile(checkedFile(), 'utf8').catch(() => '')
    return checked.trim() === o.label
  }

  // One file, into name.part first. A second try asks only for the bytes still missing.
  // The whole file must match its SHA-256 before it gets its real name: a file that doesn't
  // is deleted and downloaded again from the start.
  async function downloadFile(f: ModelFile, onBytes: (n: number) => void, signal: AbortSignal): Promise<void> {
    const target = onDisk(f.name)
    const part = `${target}.part`
    await mkdir(dirname(target), { recursive: true })
    const url = `${o.baseUrl}/${f.name}`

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
        const sum = await sha256Of(part)
        if (sum !== f.sha256) {
          await rm(part, { force: true })
          throw new Error(`${f.name} didn't pass the check (SHA-256 ${sum})`)
        }
        await rename(part, target)
        return
      } catch (error) {
        if (signal.aborted || attempt >= TRIES) throw error
        console.warn(`${o.label} download stopped (${f.name}, try ${attempt}), trying again:`, error)
        await sleep(retryMs * attempt)
      }
    }
  }

  async function download(onProgress: (part: number) => void, signal: AbortSignal): Promise<void> {
    const done = new Map<string, number>()
    const report = (): void => onProgress([...done.values()].reduce((a, b) => a + b, 0) / total)
    await rm(checkedFile(), { force: true })
    for (const f of o.files) {
      // A file already there (an older Wrenn, or a download that stopped after it) is checked too
      const info = await stat(onDisk(f.name)).catch(() => null)
      if (info?.size === f.bytes && (await sha256Of(onDisk(f.name))) === f.sha256) {
        done.set(f.name, f.bytes)
        report()
        continue
      }
      if (info) await rm(onDisk(f.name), { force: true })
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
        if (signal.aborted) throw error
        console.error(`${o.label} download failed:`, error)
        throw new Error("Wrenn couldn't get the speech model. Check your internet and try again.")
      }
      done.set(f.name, f.bytes)
      report()
    }
    await writeFile(checkedFile(), o.label + '\n', 'utf8')
  }

  // The download running now, shared by everyone who asks while it runs. It stops only when
  // every caller cancelled.
  let running: { promise: Promise<void>; listeners: Set<(part: number) => void>; controller: AbortController } | undefined

  async function ensure(onProgress: (part: number) => void, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) throw new Error('Cancelled')
    if (!running && (await ready())) return
    if (!running) {
      const controller = new AbortController()
      const listeners = new Set<(part: number) => void>()
      const promise = download((part) => listeners.forEach((l) => l(part)), controller.signal).finally(() => {
        if (running?.promise === promise) running = undefined
      })
      // Nobody may be listening by the time it fails (all cancelled): don't let that go unhandled
      promise.catch(() => undefined)
      running = { promise, listeners, controller }
    }
    const shared = running
    shared.listeners.add(onProgress)
    try {
      await new Promise<void>((resolve, reject) => {
        const onAbort = (): void => reject(new Error('Cancelled'))
        signal?.addEventListener('abort', onAbort, { once: true })
        shared.promise.then(resolve, reject).finally(() => signal?.removeEventListener('abort', onAbort))
      })
    } finally {
      shared.listeners.delete(onProgress)
      // The last one waiting cancelled: stop the download
      if (signal?.aborted && shared.listeners.size === 0) shared.controller.abort()
    }
  }

  return { ready, ensure }
}

/** What wrenn-checked.json says once every file passed (tests use it to fake a ready model) */
export const MODEL_LABEL = `Speech model ${REVISION}`
export const CHECKED_FILE_NAME = CHECKED_FILE

const model = makeDownloader({
  files: FILES,
  baseUrl: `https://huggingface.co/${MODEL_ID}/resolve/${REVISION}`,
  dir: () => join(modelsDir(), MODEL_ID),
  label: MODEL_LABEL
})

/** True when the speech model is on disk and checked */
export const modelReady = model.ready

/**
 * Downloads whatever is missing of the speech model. onProgress gets 0 to 1 for the whole
 * model. Throws a plain message the screen can show when it can't.
 */
export const ensureModel = model.ensure
