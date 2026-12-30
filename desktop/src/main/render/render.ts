// Renders one scene folder (index.html) to an MP4, one frame at a time.
// Steps: open the scene in a hidden Electron window, seek to each frame's time,
// grab the picture, and pipe the raw pixels straight into ffmpeg.
// The scene contract (WRENN, seek, wrennReady) is described in NOTES.md.

import { BrowserWindow, session, type NativeImage } from 'electron'
import { spawn } from 'child_process'
import { once } from 'events'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import { dirname, join, resolve, sep } from 'path'
import { fileURLToPath } from 'url'
import ffmpegStatic from 'ffmpeg-static'
import { sleep } from '../sleep'
import { BT709_TAGS, TO_BT709 } from './colors'
import { withNudge } from './nudge'
import { watermarkScript } from './watermark'

export type RenderOptions = {
  /** Folder that holds the scene's index.html */
  sceneDir: string
  /** Where the MP4 goes. Replaced if it already exists. */
  outFile: string
  /** Called after each frame is sent to ffmpeg. frame counts from 1. */
  onProgress?: (frame: number, total: number) => void
  /** Gets a few of the frames as pictures, spread over the video (for the waiting screen) */
  onPicture?: (picture: NativeImage, seconds: number) => void
  /** Abort this to stop the render. The half-written MP4 is deleted. */
  signal?: AbortSignal
  /** Adds the Wrenn logo on the last second (watermark.ts) */
  watermark?: boolean
}

// What the scene puts on window.WRENN
type SceneInfo = { width: number; height: number; fps: number; duration: number }

// How long the scene gets to load its fonts and images before we give up
const READY_TIMEOUT_MS = 30_000
// One frame takes a fraction of a second. A scene stuck in a loop would hang the video forever.
const FRAME_TIMEOUT_MS = 60_000
// Far above anything Wrenn asks for (60 seconds, 1920 px, 30 fps). A typo in a scene must not
// render for hours or use up the computer's memory.
const MAX_SECONDS = 180
const MAX_SIDE = 4096
const MAX_FPS = 60
// How many frames of a render go to the waiting screen
const PICTURES = 8

// The capture windows share one private session, so the network block below
// never touches the main app window.
const RENDER_PARTITION = 'wrenn-render'
let sessionReady = false

// The folder each capture window may read (by its webContents id): the video's own job folder
const readableFolders = new Map<number, string>()

// Is this file:// address inside the window's own folder? The AI wrote the scene, so without this
// it could read any file on the computer. An address with a host (file://server/share) would make
// Windows sign in to that server, so that's a no too.
function mayRead(address: URL, folder: string | undefined): boolean {
  if (!folder || address.host !== '') return false
  try {
    return fileURLToPath(address).toLowerCase().startsWith(folder.toLowerCase() + sep)
  } catch {
    return false
  }
}

// Only the scene's own local files may load. Anything else (http, https, ws...) is cancelled,
// so a scene can't phone home or pull in remote fonts and scripts.
function lockDownSession(): Electron.Session {
  const renderSession = session.fromPartition(RENDER_PARTITION)
  if (!sessionReady) {
    renderSession.webRequest.onBeforeRequest((details, callback) => {
      const address = new URL(details.url)
      const allowed =
        address.protocol === 'file:'
          ? mayRead(address, readableFolders.get(details.webContentsId ?? -1))
          : address.protocol === 'data:' || address.protocol === 'blob:'
      callback({ cancel: !allowed })
    })
    // WebRTC and name lookups don't go through the check above. A proxy that isn't there gives
    // them nowhere to go (see also setWebRTCIPHandlingPolicy in createCaptureWindow).
    void renderSession.setProxy({ proxyRules: '127.0.0.1:9', proxyBypassRules: '<-loopback>' })
    // Scenes never need the camera, notifications and so on
    renderSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
    renderSession.setPermissionCheckHandler(() => false)
    sessionReady = true
  }
  return renderSession
}

// ffmpeg-static points inside app.asar in the packaged app, but a program can't run
// from inside an asar archive. electron-builder's asarUnpack puts it next to it.
export function getFfmpegPath(): string {
  if (!ffmpegStatic) throw new Error('ffmpeg-static has no ffmpeg for this computer.')
  return ffmpegStatic.replace('app.asar', 'app.asar.unpacked')
}

function startFfmpeg(info: SceneInfo, outFile: string) {
  return pipeToFfmpeg([
    '-y',
    // Input: raw BGRA pixels on stdin, one full frame after another
    // (measured faster than JPEG: no encode and decode step per frame)
    '-f', 'rawvideo',
    '-pix_fmt', 'bgra',
    '-s', `${info.width}x${info.height}`,
    '-framerate', String(info.fps),
    '-i', 'pipe:0',
    // Output: H.264 MP4 that plays everywhere (phones, social apps)
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '18',
    // Film grain can make a 15 second video 100 MB. This limit only touches videos like that.
    '-maxrate', '16M', '-bufsize', '32M',
    // The scene's real colors on every screen (colors.ts)
    '-vf', TO_BT709,
    ...BT709_TAGS,
    '-r', String(info.fps),
    '-movflags', '+faststart',
    outFile
  ])
}

// Starts ffmpeg with pictures coming in on its input. done resolves when the video is finished.
// The site demo (siteDemo.ts) uses it too.
export function pipeToFfmpeg(args: string[]) {
  const ffmpeg = spawn(getFfmpegPath(), args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true })

  // Keep only the end of the log, that's where ffmpeg explains what went wrong
  let log = ''
  ffmpeg.stderr.on('data', (chunk) => (log = (log + chunk.toString()).slice(-4000)))

  const done = new Promise<void>((resolve, reject) => {
    ffmpeg.on('error', reject)
    ffmpeg.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`ffmpeg exited with code ${code}\n${log}`))
    })
  })

  // The real error always arrives through "done", so these just stop crashes:
  // writing to a dead ffmpeg emits "error", and "done" may reject before anyone awaits it.
  ffmpeg.stdin.on('error', () => {})
  done.catch(() => {})

  return { stdin: ffmpeg.stdin, done, process: ffmpeg }
}

// Write one frame to ffmpeg, and wait if its input buffer is full.
// If ffmpeg dies while we wait, "done" rejects, so we never hang forever.
// A broken pipe (EPIPE) makes "once" reject too, but ffmpeg's own log says more,
// so on a pipe error we wait for "done" and report that instead.
function writeFrame(stdin: NodeJS.WritableStream, data: Buffer, done: Promise<void>): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (stdin.write(data)) resolve()
    else
      Promise.race([once(stdin, 'drain').catch((e) => done.then(() => Promise.reject(e))), done]).then(
        () => resolve(),
        reject
      )
  })
}

// Rejects after ms, with a message that says what we were waiting for
function timeout(ms: number, what: string): Promise<never> {
  return new Promise((_, reject) => setTimeout(() => reject(new Error(`Timed out waiting for ${what}`)), ms).unref())
}

function abortError(): Error {
  const error = new Error('Render cancelled')
  error.name = 'AbortError'
  return error
}

// Check what the scene told us, so a typo gives a clear error instead of a broken video
function checkSceneInfo(info: unknown): SceneInfo {
  const i = info as Partial<SceneInfo> | null
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0
  if (!i || !ok(i.width) || !ok(i.height) || !ok(i.fps) || !ok(i.duration)) {
    throw new Error(`The scene's window.WRENN is missing or wrong: ${JSON.stringify(info)}`)
  }
  if (i.width > MAX_SIDE || i.height > MAX_SIDE || i.fps > MAX_FPS || i.duration > MAX_SECONDS) {
    throw new Error(`The scene's window.WRENN is too big: ${JSON.stringify(info)}`)
  }
  // H.264 with yuv420p needs even sizes
  if (i.width % 2 !== 0 || i.height % 2 !== 0) {
    throw new Error(`The scene size must be even numbers, got ${i.width}x${i.height}`)
  }
  return { width: i.width, height: i.height, fps: i.fps, duration: i.duration }
}

function createCaptureWindow(folder: string): BrowserWindow {
  const win = new BrowserWindow({
    show: false,
    // Real size is set once we know the scene's WRENN size
    width: 800,
    height: 600,
    useContentSize: true,
    frame: false,
    // Without this, Windows display scaling (for example 125%) adds an invisible border
    // and the page ends up 1081x1922 instead of 1080x1920
    thickFrame: false,
    webPreferences: {
      // Draw into memory instead of onto a screen. deviceScaleFactor 1 means one
      // CSS pixel is one video pixel, even with Windows display scaling at 125% or 150%.
      offscreen: { deviceScaleFactor: 1 },
      session: lockDownSession(),
      // Same safety settings as the app window: no Node, no preload, own world
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      // A hidden window would otherwise be slowed down by Chromium
      backgroundThrottling: false,
      spellcheck: false
    }
  })

  const id = win.webContents.id
  readableFolders.set(id, folder)
  win.on('closed', () => readableFolders.delete(id))
  win.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')

  // The scene stays on its own page: no links, no redirects, no popups
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.on('will-redirect', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  return win
}

// Seek the scene, then wait two animation frames so the new picture is painted.
// One frame lets the browser apply the change, the second makes sure it was drawn.
// Tested against Playwright: every frame matched. Two faster tricks did NOT:
// raising setFrameRate to 240 and grabbing the 'paint' event both gave stale frames.
const SEEK_AND_PAINT = `(async (t) => {
  await window.seek(t);
  if (window.__wrennMark) window.__wrennMark(t);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
})`

// A few frames more, for when the picture may still be the old one
const SETTLE = `(async () => {
  for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r));
})()`

// A seek further than this (seconds) is a jump: everything on screen can change at once
const JUMP_SECONDS = 0.1

// The page gets its new size a moment after the window does. Wait (up to 2 seconds)
// until the page really is width x height, so frame 0 isn't drawn at the old size.
// If it never matches, carry on: toPixels below still makes the frames the right size.
async function waitForViewport(run: <T>(code: string) => Promise<T>, info: SceneInfo): Promise<void> {
  for (let tries = 0; tries < 40; tries++) {
    const [w, h] = await run<[number, number]>('[window.innerWidth, window.innerHeight]')
    if (w === info.width && h === info.height) return
    await sleep(50)
  }
}

// Make a captured image exactly the video size.
// With deviceScaleFactor 1 it already is, the resize is only a safety net.
function toVideoSize(image: NativeImage, info: SceneInfo): NativeImage {
  const size = image.getSize()
  return size.width === info.width && size.height === info.height
    ? image
    : image.resize({ width: info.width, height: info.height, quality: 'best' })
}

// Raw BGRA pixels of exactly the video size, for ffmpeg
function toPixels(image: NativeImage, info: SceneInfo): Buffer {
  return toVideoSize(image, info).toBitmap()
}

// Chromium's GPU sometimes fails for no reason we control ("UnknownVizError",
// "GPU state invalid"). Each frame first gets a few tries of its own (nudge.ts). If that isn't
// enough, or something else broke, we try the whole render once more with a fresh window.
// A cancel never retries.
export async function renderScene(options: RenderOptions): Promise<void> {
  try {
    await renderOnce(options)
  } catch (error) {
    if (options.signal?.aborted || (error as Error).name === 'AbortError') throw error
    console.warn('Render failed, trying once more:', (error as Error).message)
    await renderOnce(options)
  }
}

// A scene loaded in a hidden window, sized to the video and ready to seek
type OpenScene = {
  win: BrowserWindow
  info: SceneInfo
  // Run code in the scene, but stop if the page crashes, the user cancels, or an extra promise rejects
  run: <T>(code: string, ...extra: Promise<never>[]) => Promise<T>
  // Seek to a time (seconds) and grab the picture
  frameAt: (seconds: number, ...extra: Promise<never>[]) => Promise<NativeImage>
}

// Opens sceneDir/index.html in a hidden capture window and waits until it's ready.
// Used by both the video render and the look check stills, so a frame is always drawn the same way.
// The caller destroys win when done. On an error the window is already gone.
// onError gets each error the scene's page prints.
async function openScene(
  sceneDir: string,
  signal?: AbortSignal,
  watermark = false,
  onError?: (message: string) => void
): Promise<OpenScene> {
  const indexFile = join(resolve(sceneDir), 'index.html')
  if (!existsSync(indexFile)) throw new Error(`No index.html in ${sceneDir}`)
  if (signal?.aborted) throw abortError()

  // The scene may use its own folder and the ones next to it (../assets)
  const win = createCaptureWindow(dirname(resolve(sceneDir)))
  const contents = win.webContents

  if (onError) {
    contents.on('console-message', (event) => {
      if (event.level === 'error') onError(event.lineNumber ? `${event.message} (line ${event.lineNumber})` : event.message)
    })
  }

  // If the scene's page crashes, executeJavaScript would wait forever. This rejects instead.
  const crashed = new Promise<never>((_, reject) => {
    contents.once('render-process-gone', (_e, details) =>
      reject(new Error(`The scene's page crashed (${details.reason})`))
    )
  })
  crashed.catch(() => {})

  const cancelled = new Promise<never>((_, reject) => {
    signal?.addEventListener('abort', () => reject(abortError()), { once: true })
  })
  cancelled.catch(() => {})
  const run = <T>(code: string, ...extra: Promise<never>[]): Promise<T> =>
    Promise.race([contents.executeJavaScript(code) as Promise<T>, crashed, cancelled, ...extra])

  try {
    await Promise.race([win.loadFile(indexFile), crashed, cancelled, timeout(READY_TIMEOUT_MS, 'the scene to load')])

    // Wait for fonts and images, then read the size, fps and length
    await run('Promise.resolve(window.wrennReady).then(() => true)', timeout(READY_TIMEOUT_MS, 'window.wrennReady'))
    const info = checkSceneInfo(await run('window.WRENN'))
    const hasSeek = await run<boolean>('typeof window.seek === "function"')
    if (!hasSeek) throw new Error("The scene has no window.seek(t) function")

    // Now size the window to the video. Offscreen windows aren't limited by the screen size.
    win.setContentSize(info.width, info.height)
    contents.setZoomFactor(1)
    await waitForViewport(run, info)
    if (watermark) await run(watermarkScript(info.duration))

    // When a lot changes at once (a color fills the screen, a big logo comes in), Chromium can
    // need longer than two frames and hands out the last picture again (measured 2026-12-27:
    // the same 2 of 450 frames, every time). So after a jump we wait a little more, and a
    // picture that is exactly the last one is taken again.
    let lastTime = -Infinity
    let lastPixels: Buffer | undefined
    const capture = (stuck: Promise<never>): Promise<NativeImage> => Promise.race([contents.capturePage(), crashed, cancelled, stuck])
    const frameAt = (seconds: number, ...extra: Promise<never>[]): Promise<NativeImage> =>
      withNudge(seconds, async (t) => {
        const stuck = timeout(FRAME_TIMEOUT_MS, `the frame at ${t.toFixed(2)}s`)
        await run(`${SEEK_AND_PAINT}(${t})`, stuck, ...extra)
        if (Math.abs(t - lastTime) > JUMP_SECONDS) await run(SETTLE, stuck, ...extra)
        let image = await capture(stuck)
        if (lastPixels?.equals(image.toBitmap())) {
          await run(SETTLE, stuck, ...extra)
          image = await capture(stuck)
        }
        lastTime = t
        lastPixels = image.toBitmap()
        return image
      })
    return { win, info, run, frameAt }
  } catch (error) {
    if (!win.isDestroyed()) win.destroy()
    throw error
  }
}

export type StillsOptions = {
  /** Folder that holds the scene's index.html */
  sceneDir: string
  /** Seconds into the video, one PNG each */
  times: number[]
  /** Where the PNGs go, named like "12.3s.png". Made if it doesn't exist. */
  outDir: string
  /** Abort this to stop. */
  signal?: AbortSignal
  /** Draw the Wrenn logo too (only the render CLI uses this, to test it) */
  watermark?: boolean
}

// Saves still pictures of a scene as PNGs (for the look check: the AI looks at them).
// Same window, seek and screenshot as the video, so the stills look exactly like the frames.
// Returns the files it wrote. Like the video, a random GPU error gets one more try.
export async function renderStills(options: StillsOptions): Promise<string[]> {
  try {
    return await stillsOnce(options)
  } catch (error) {
    if (options.signal?.aborted || (error as Error).name === 'AbortError') throw error
    console.warn('Stills failed, trying once more:', (error as Error).message)
    return stillsOnce(options)
  }
}

async function stillsOnce({ sceneDir, times, outDir, signal, watermark }: StillsOptions): Promise<string[]> {
  const out = resolve(outDir)
  mkdirSync(out, { recursive: true })
  const scene = await openScene(sceneDir, signal, watermark)
  try {
    const files: string[] = []
    for (const seconds of times) {
      if (signal?.aborted) throw abortError()
      // Never past the end: the last frame starts one frame before the duration
      const t = Math.min(Math.max(0, seconds), scene.info.duration - 1 / scene.info.fps)
      const image = await scene.frameAt(t)
      const file = join(out, `${seconds.toFixed(1)}s.png`)
      writeFileSync(file, toVideoSize(image, scene.info).toPNG())
      files.push(file)
    }
    return files
  } finally {
    if (!scene.win.isDestroyed()) scene.win.destroy()
  }
}

const PEEK_LIMIT_MS = 15_000

/**
 * One picture of a scene the AI is still working on. Undefined when it doesn't open yet, or when
 * there's nothing on it. No second try: the next peek is soon.
 */
export async function peekScene(sceneDir: string, seconds: number, signal: AbortSignal): Promise<NativeImage | undefined> {
  let scene: OpenScene | undefined
  try {
    scene = await openScene(sceneDir, AbortSignal.any([signal, AbortSignal.timeout(PEEK_LIMIT_MS)]))
    const picture = await scene.frameAt(Math.min(seconds, scene.info.duration - 1 / scene.info.fps))
    return isOneColor(picture) ? undefined : toVideoSize(picture, scene.info)
  } catch {
    return undefined
  } finally {
    if (scene && !scene.win.isDestroyed()) scene.win.destroy()
  }
}

// What checkScene found. broken: the scene can't become a video as it is.
// wrong: it renders, but not at the size or length the user picked.
// weak: it renders, but these look wrong (an empty frame, text in a corner).
export type SceneProblems = { broken: string[]; wrong: string[]; weak: string[] }

export type SceneCheckOptions = {
  sceneDir: string
  /** What the user picked */
  expected?: { width: number; height: number; duration: number }
  /** Seconds to look at */
  times: number[]
  signal?: AbortSignal
}

// Opens a scene like the render does and says what's wrong with it, in words an AI can act on.
// The free AI uses it before it may call its video done. Throws only on a cancel.
export async function checkScene({ sceneDir, expected, times, signal }: SceneCheckOptions): Promise<SceneProblems> {
  const errors: string[] = []
  // A script that doesn't even start never gets ready: stop at its error instead of waiting 30 s
  let scriptFailed = (_error: Error): void => {}
  const failedEarly = new Promise<never>((_, reject) => (scriptFailed = reject))
  failedEarly.catch(() => {})
  const stop = new AbortController()
  const both = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal
  const opening = openScene(sceneDir, both, false, (message) => {
    if (errors.length < 5) errors.push(message.slice(0, 400))
    if (/Uncaught|\[wrenn\]/.test(message)) scriptFailed(new Error(message))
  })

  let scene: OpenScene
  try {
    scene = await Promise.race([opening, failedEarly])
  } catch (error) {
    // Closes the window if it's still loading
    stop.abort()
    await opening.then(({ win }) => win.destroy(), () => {})
    if (signal?.aborted) throw abortError()
    return { broken: errors.length ? errors : [(error as Error).message], wrong: [], weak: [] }
  }

  const { info, win, run, frameAt } = scene
  try {
    const wrong: string[] = []
    const weak: string[] = []
    if (expected && (info.width !== expected.width || info.height !== expected.height)) {
      wrong.push(`The size is ${info.width}x${info.height}, but brief.json asks for ${expected.width}x${expected.height}.`)
    }
    if (expected && Math.abs(info.duration - expected.duration) > 0.05) {
      wrong.push(`The duration is ${info.duration} seconds, but brief.json asks for ${expected.duration}.`)
    }
    for (const t of times.filter((time) => time < info.duration)) {
      if (isOneColor(await frameAt(t))) weak.push(`The frame at ${t.toFixed(1)}s is empty: only one plain color.`)
    }
    // wrenn.js knows the safe area. A scene that doesn't use it is fine too.
    const corners = await run<{ at: number; what: string; problem: string }[]>(
      "typeof Wrenn === 'object' && Wrenn.checkSafeArea ? Wrenn.checkSafeArea({ step: 0.5 }).catch(() => []) : []",
      timeout(20_000, 'the safe area check')
    ).catch((error) => {
      if (signal?.aborted) throw error
      return []
    })
    for (const { at, what, problem } of corners.slice(0, 5)) weak.push(`At ${at}s, ${what}: ${problem}.`)
    return { broken: errors, wrong, weak }
  } catch (error) {
    if (signal?.aborted) throw abortError()
    return { broken: [...errors, (error as Error).message], wrong: [], weak: [] }
  } finally {
    if (!win.isDestroyed()) win.destroy()
  }
}

// Is a frame one flat color? Looks at every 8th pixel each way. A few odd pixels don't count.
function isOneColor(image: NativeImage): boolean {
  const { width, height } = image.getSize()
  const pixels = image.toBitmap()
  let different = 0
  let looked = 0
  for (let y = 0; y < height; y += 8) {
    for (let x = 0; x < width; x += 8) {
      const at = (y * width + x) * 4
      looked++
      if ([0, 1, 2].some((c) => Math.abs(pixels[at + c] - pixels[c]) > 12)) different++
    }
  }
  return different / looked < 0.001
}

async function renderOnce({ sceneDir, outFile, onProgress, onPicture, signal, watermark }: RenderOptions): Promise<void> {
  const out = resolve(outFile)
  mkdirSync(dirname(out), { recursive: true })

  const { win, info, frameAt } = await openScene(sceneDir, signal, watermark)
  let ffmpeg: ReturnType<typeof startFfmpeg> | undefined

  try {
    const total = Math.round(info.duration * info.fps)
    ffmpeg = startFfmpeg(info, out)
    // ffmpeg dying should also stop a wait inside the scene
    const ffmpegFailed = ffmpeg.done.then(() => new Promise<never>(() => {}))
    ffmpegFailed.catch(() => {})
    // A cancel should also stop the wait for ffmpeg at the end
    const cancelled = new Promise<never>((_, reject) => {
      signal?.addEventListener('abort', () => reject(abortError()), { once: true })
    })
    cancelled.catch(() => {})

    for (let frame = 0; frame < total; frame++) {
      if (signal?.aborted) throw abortError()

      const image = await frameAt(frame / info.fps, ffmpegFailed)
      await writeFrame(ffmpeg.stdin, toPixels(image, info), ffmpeg.done)

      onProgress?.(frame + 1, total)
      // Not the first frame: a video often starts from an empty one
      if (frame % Math.ceil(total / PICTURES) === Math.floor(total / PICTURES / 2)) onPicture?.(image, frame / info.fps)
    }

    ffmpeg.stdin.end()
    await Promise.race([ffmpeg.done, cancelled])
  } catch (error) {
    // Something broke or the user cancelled: stop ffmpeg and delete the half-written video
    if (ffmpeg) {
      ffmpeg.stdin.destroy()
      ffmpeg.process.kill('SIGKILL')
      // Windows won't delete a file that ffmpeg still has open, so wait for it to exit
      await ffmpeg.done.catch(() => {})
    }
    rmSync(out, { force: true })
    throw error
  } finally {
    if (!win.isDestroyed()) win.destroy()
  }
}
