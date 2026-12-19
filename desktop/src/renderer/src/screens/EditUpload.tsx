import { useEffect, useRef, useState } from 'react'
import { Button } from '../components/Button'
import { StoppedNote } from '../components/CancelButton'
import { FileDrop } from '../components/FileDrop'
import { ScreenTitle } from '../components/ScreenTitle'
import { cleanError, editVideoTypes, newTimeline, type EditDraft, type EditProbe } from '../data'

type Props = {
  draft: EditDraft
  onChange: (changes: Partial<EditDraft>) => void
  onBack: () => void
  // Opens the editor with this video
  onNext: () => void
  // True right after the user stopped a video
  stopped?: boolean
}

// "1:05, 1920 x 1080" for the line under the video
function describe(probe: EditProbe): string {
  const total = Math.round(probe.duration)
  const time = total >= 60 ? `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}` : `${total} s`
  return `${time}, ${probe.width} x ${probe.height}${probe.hasAudio ? '' : ', no sound'}`
}

// The edit path, step 1: one video in. Then the editor opens.
export function EditUpload({ draft, onChange, onBack, onNext, stopped = false }: Props) {
  const [reading, setReading] = useState(false)
  const [readError, setReadError] = useState('')
  // The video being read right now, so an older read that finishes late is ignored
  const readingFile = useRef<File | null>(null)

  const ready = draft.video.length > 0 && !!draft.probe && !!draft.timeline

  // A new video: read its length and size, and make the look stills. A new video also
  // starts a new timeline (the old cuts and sounds were for the old video).
  async function pickVideo(video: File[]) {
    const file = video[0] ?? null
    readingFile.current = file
    setReadError('')
    onChange({ video, probe: undefined, timeline: null })
    if (!file) {
      setReading(false)
      return
    }
    setReading(true)
    try {
      const probe = await window.api.probeEdit(window.api.getPathForFile(file))
      if (readingFile.current === file) onChange({ probe, timeline: newTimeline(probe.duration) })
    } catch (e) {
      if (readingFile.current === file) setReadError(cleanError(e))
    } finally {
      if (readingFile.current === file) setReading(false)
    }
  }

  // Back on this screen with a video that was never read (they left while it was reading): read it again
  useEffect(() => {
    if (draft.video.length > 0 && !draft.probe) void pickVideo(draft.video)
    // Only when the screen opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="mx-auto w-full max-w-[768px]">
      <ScreenTitle
        title="Upload your video"
        sub="Then cut it, add your voice and music in the editor."
        onBack={onBack}
      />

      {stopped && <StoppedNote />}

      <FileDrop
        big
        label="Your video"
        hint="One MP4, MOV or WebM video."
        accept={editVideoTypes}
        typeHint="an MP4, MOV or WebM video"
        files={draft.video}
        onFiles={pickVideo}
      />
      {readError ? (
        <p role="alert" className="mt-sm min-h-6 text-[0.9375rem] font-semibold text-error">
          {readError}
        </p>
      ) : (
        <p aria-live="polite" className="mt-sm min-h-9">
          {reading ? (
            <span className="text-[0.9375rem] text-navy-body">Reading your video...</span>
          ) : draft.probe ? (
            <span className="inline-flex items-center gap-xs rounded-pill border-2 border-navy/20 bg-sky-soft px-md py-xs text-base font-semibold text-navy tabular-nums dark:bg-teal/25">
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="3" y="5" width="13" height="14" rx="2" />
                <path d="M16 10l5-3v10l-5-3" />
              </svg>
              {describe(draft.probe)}
            </span>
          ) : null}
        </p>
      )}

      <div className="mt-xl flex items-center justify-end gap-md">
        <p aria-live="polite" className="text-[0.9375rem] text-navy-body">
          {draft.video.length === 0 ? 'Add a video to start.' : ''}
        </p>
        <Button onClick={onNext} disabled={!ready}>
          Open the editor
        </Button>
      </div>
    </div>
  )
}
