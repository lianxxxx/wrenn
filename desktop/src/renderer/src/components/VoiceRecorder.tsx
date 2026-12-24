import { useEffect, useRef, useState } from 'react'
import { cleanError, keepRecording } from '../data'
import { clock, micError, startRecording, type Recorder } from '../editorMedia'

type Props = {
  // The voiceover picked or recorded so far, so it can be listened to
  file?: File
  // The new recording, or null when a new one starts (it replaces the old one)
  onFile: (file: File | null) => void
}

// Record a voiceover with the microphone, right under the upload box. Listen to it, and
// record again if it isn't right.
export function VoiceRecorder({ file, onFile }: Props) {
  const [recording, setRecording] = useState<{ recorder: Recorder; started: number } | null>(null)
  const [seconds, setSeconds] = useState(0)
  // Asking for the microphone, or saving: the button waits
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [url, setUrl] = useState('')

  // The timer
  useEffect(() => {
    if (!recording) return
    const timer = setInterval(() => setSeconds((performance.now() - recording.started) / 1000), 200)
    return () => clearInterval(timer)
  }, [recording])

  // Leaving the screen mid-recording turns the microphone off, even if it was still being asked for
  const active = useRef<Recorder | null>(null)
  const open = useRef(true)
  useEffect(() => {
    open.current = true
    return () => {
      open.current = false
      active.current?.cancel()
    }
  }, [])

  // A short-lived link to listen to the voiceover
  useEffect(() => {
    if (!file) {
      setUrl('')
      return
    }
    const link = URL.createObjectURL(file)
    setUrl(link)
    return () => URL.revokeObjectURL(link)
  }, [file])

  async function start() {
    setProblem('')
    setBusy(true)
    try {
      const recorder = await startRecording()
      if (!open.current) {
        recorder.cancel()
        return
      }
      active.current = recorder
      onFile(null)
      setSeconds(0)
      setRecording({ recorder, started: performance.now() })
    } catch (e) {
      setProblem(micError(e))
    } finally {
      setBusy(false)
    }
  }

  async function stop(recorder: Recorder) {
    active.current = null
    setRecording(null)
    setBusy(true)
    try {
      const { blob } = await recorder.stop()
      const saved = await keepRecording(blob, 'My recording.webm')
      if (open.current) onFile(saved)
    } catch (e) {
      setProblem(cleanError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-start gap-sm">
      <button
        type="button"
        onClick={() => (recording ? stop(recording.recorder) : start())}
        disabled={busy}
        className={`press inline-flex cursor-pointer items-center rounded-pill border-2 px-md py-xs text-[0.9375rem] font-semibold tabular-nums disabled:cursor-not-allowed disabled:opacity-40 ${recording ? 'border-red bg-red text-white' : 'border-navy text-navy'}`}
      >
        {recording ? `Stop ${clock(seconds)}` : file ? 'Record a new one' : 'Record it now'}
      </button>
      {url && <audio controls src={url} aria-label="Listen to your voiceover" className="w-full max-w-[448px]" />}
      {/* Always on the page so screen readers hear it */}
      <p aria-live="polite" className="text-[0.9375rem] font-semibold text-error">
        {problem}
      </p>
    </div>
  )
}
