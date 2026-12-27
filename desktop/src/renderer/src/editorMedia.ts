// Small helpers for the editor: sound lengths, the microphone, and time labels.

import type { TextClip } from '../../shared/timeline'

/** "0:03.4" (minutes, seconds and tenths) for the editor's time labels */
export function clock(seconds: number): string {
  const tenths = Math.max(0, Math.round(seconds * 10))
  const m = Math.floor(tenths / 600)
  const s = Math.floor((tenths % 600) / 10)
  return `${m}:${String(s).padStart(2, '0')}.${tenths % 10}`
}

/** "3 seconds" / "1 minute 5 seconds", for screen readers */
export function spoken(seconds: number): string {
  const total = Math.round(seconds)
  const m = Math.floor(total / 60)
  const s = total % 60
  const sec = `${s} ${s === 1 ? 'second' : 'seconds'}`
  return m > 0 ? `${m} ${m === 1 ? 'minute' : 'minutes'} ${sec}` : sec
}

/** Is this text on screen now? At the very end of the video, text that runs to the end still is. */
export function textShows(clip: TextClip, time: number, total: number): boolean {
  return time >= clip.at && (time < clip.end || (time >= total && clip.end >= total))
}

/** How long a sound is, read by the browser. Rejects when it can't be played. */
export function readLength(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = new Audio()
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) resolve(audio.duration)
      else reject(new Error("Wrenn can't play this sound."))
    }
    audio.onerror = () => reject(new Error("Wrenn can't play this sound. Try an MP3, WAV or M4A file."))
    audio.src = url
  })
}

export type Recording = { blob: Blob; seconds: number }

export type Recorder = {
  /** Stops and gives the recording */
  stop: () => Promise<Recording>
  /** Stops and throws the recording away */
  cancel: () => void
}

/** Starts recording the microphone. Asks for it first (Mac shows its own question). */
export async function startRecording(): Promise<Recorder> {
  if (!(await window.api.askMicrophone())) throw micDenied()
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })
  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data)
  }
  const started = performance.now()
  const release = (): void => stream.getTracks().forEach((t) => t.stop())
  // Listening from the start: if the microphone is unplugged, the recorder stops on its own,
  // and what was recorded until then is still there when the user presses Stop
  const finished = new Promise<Recording>((resolve) => {
    recorder.onstop = () => {
      release()
      // The browser doesn't write the length into a WebM recording, so we time it ourselves
      resolve({ blob: new Blob(chunks, { type: 'audio/webm' }), seconds: (performance.now() - started) / 1000 })
    }
  })
  recorder.start()

  return {
    stop: () => {
      if (recorder.state !== 'inactive') recorder.stop()
      return finished
    },
    cancel: () => {
      if (recorder.state !== 'inactive') recorder.stop()
      else release()
    }
  }
}

function micDenied(): Error {
  const error = new Error('denied')
  error.name = 'NotAllowedError'
  return error
}

/** Plain words for why the microphone didn't start */
export function micError(error: unknown): string {
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return "Wrenn can't use your microphone. Allow it in your computer's privacy settings, then try again."
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone found. Plug one in and try again.'
  if (name === 'NotReadableError') return 'Another app is using your microphone. Close it and try again.'
  return "Wrenn couldn't record. Try again."
}
