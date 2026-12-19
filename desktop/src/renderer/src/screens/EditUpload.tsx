import { useEffect, useRef, useState } from 'react'
import { Button } from '../components/Button'
import { ChoiceGroup } from '../components/ChoiceGroup'
import { StoppedNote } from '../components/CancelButton'
import { FileDrop } from '../components/FileDrop'
import { ScreenTitle } from '../components/ScreenTitle'
import { Toggle } from '../components/Toggle'
import {
  cleanError,
  editLooks,
  editMusicChoices,
  editVideoTypes,
  sizes,
  songTypes,
  vibes,
  type EditDraft,
  type EditProbe
} from '../data'

type Props = {
  draft: EditDraft
  onChange: (changes: Partial<EditDraft>) => void
  onBack: () => void
  onMake: () => void
  // True while the edit is starting (the video is checked first)
  starting?: boolean
  // Why the edit couldn't start, in plain words
  error?: string
  // True right after the user stopped a video
  stopped?: boolean
}

// "1:05, 1920 x 1080" for the line under the video
function describe(probe: EditProbe): string {
  const total = Math.round(probe.duration)
  const time = total >= 60 ? `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}` : `${total} s`
  return `${time}, ${probe.width} x ${probe.height}${probe.hasAudio ? '' : ', no sound'}`
}

// The edit path: one video in. Wrenn's picks are on by default, Customize changes them.
export function EditUpload({ draft, onChange, onBack, onMake, starting = false, error = '', stopped = false }: Props) {
  const [open, setOpen] = useState(false)
  const [reading, setReading] = useState(false)
  const [readError, setReadError] = useState('')
  // The video being read right now, so an older read that finishes late is ignored
  const readingFile = useRef<File | null>(null)

  const needsSong = draft.music === 'own' && draft.musicFile.length === 0
  const ready = draft.video.length > 0 && !!draft.probe && !needsSong && !starting

  // A new video: read its length and size, and make the look stills
  async function pickVideo(video: File[]) {
    const file = video[0] ?? null
    readingFile.current = file
    setReadError('')
    onChange({ video, probe: undefined })
    if (!file) {
      setReading(false)
      return
    }
    setReading(true)
    try {
      const probe = await window.api.probeEdit(window.api.getPathForFile(file))
      if (readingFile.current === file) onChange({ probe })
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

  const stills = new Map(draft.probe?.looks.map((l) => [l.id, l.still]))
  const sizeOptions = [
    { id: 'keep' as const, name: 'As it is', hint: draft.probe ? `${draft.probe.width} x ${draft.probe.height}` : 'No crop' },
    ...sizes.map((s) => ({ id: s.id, name: `${s.name} ${s.ratio}`, hint: s.hint }))
  ]

  return (
    <div className="mx-auto w-full max-w-[768px]">
      <ScreenTitle
        title="Upload your video"
        sub="Wrenn cuts the long pauses, cleans up the sound and adds music. Change any of it under Customize."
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
        <p aria-live="polite" className="mt-sm min-h-6 text-[0.9375rem] text-navy-body">
          {reading ? 'Reading your video...' : draft.probe ? describe(draft.probe) : ''}
        </p>
      )}

      <div className="mt-lg rounded-lg border-2 border-line bg-card">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="customize-panel"
          onClick={() => setOpen(!open)}
          className="flex w-full cursor-pointer items-center justify-between gap-md rounded-lg p-lg text-left"
        >
          <span>
            <span className="block font-display text-2xl leading-tight text-navy">Customize</span>
            <span className="block text-base text-navy-body">
              {open ? 'Change how Wrenn edits your video.' : 'Optional. Wrenn picks for you if you skip this.'}
            </span>
          </span>
          <svg
            viewBox="0 0 24 24"
            className={`size-6 shrink-0 text-navy motion-safe:transition-transform motion-safe:duration-200 ${open ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>

        {open && (
          <div id="customize-panel" className="flex flex-col gap-xl border-t-2 border-line p-lg">
            <div className="divide-y-2 divide-line">
              <Toggle
                label="Cut long pauses"
                hint="Takes out the quiet bits so it moves faster."
                checked={draft.cutPauses}
                onChange={(cutPauses) => onChange({ cutPauses })}
              />
              <Toggle
                label="Clean up the sound"
                hint="Less hum and hiss, and the same loudness all the way."
                checked={draft.cleanAudio}
                onChange={(cleanAudio) => onChange({ cleanAudio })}
              />
            </div>

            <div className="flex flex-col gap-md">
              <ChoiceGroup
                legend="Music"
                name="edit-music"
                value={draft.music}
                onChange={(music) => onChange({ music })}
                options={editMusicChoices}
              />
              {draft.music === 'wrenn' && (
                <ChoiceGroup
                  legend="Vibe"
                  name="edit-vibe"
                  columns="grid-cols-4"
                  value={draft.vibe}
                  onChange={(vibe) => onChange({ vibe })}
                  options={vibes}
                />
              )}
              {draft.music === 'own' && (
                <FileDrop
                  label="Your song"
                  hint="One song. Wrenn starts it on the beat and keeps it under your voice."
                  accept={songTypes}
                  typeHint="an MP3, WAV or M4A song"
                  files={draft.musicFile}
                  onFiles={(musicFile) => onChange({ musicFile })}
                />
              )}
            </div>

            <div className="flex flex-col gap-md">
              <FileDrop
                label="Voiceover (optional)"
                hint="Your own recording. It plays from the start, and the music goes quieter under it."
                accept={songTypes}
                typeHint="an MP3, WAV or M4A recording"
                files={draft.voiceover}
                onFiles={(voiceover) => onChange({ voiceover })}
              />
              {draft.voiceover.length > 0 && (
                <Toggle
                  label="Keep the video's own sound"
                  hint="Off: only your voiceover and the music play."
                  checked={draft.keepOriginalSound}
                  onChange={(keepOriginalSound) => onChange({ keepOriginalSound })}
                />
              )}
            </div>

            <ChoiceGroup
              legend="Color"
              name="edit-look"
              columns="grid-cols-4"
              value={draft.look}
              onChange={(look) => onChange({ look })}
              options={editLooks.map((look) => {
                const still = stills.get(look.id)
                return {
                  ...look,
                  // The look on a frame from the user's own video, once it's read
                  // Same height before and after the still loads, so the cards don't jump
                  visual: still ? (
                    <img src={still} alt="" className="h-20 w-auto max-w-full rounded-sm border-2 border-line object-contain" />
                  ) : (
                    <span aria-hidden className="block h-20 w-full rounded-sm border-2 border-line" />
                  )
                }
              })}
            />

            <ChoiceGroup
              legend="Size"
              name="edit-size"
              columns="grid-cols-5"
              value={draft.size}
              onChange={(size) => onChange({ size })}
              options={sizeOptions}
            />
          </div>
        )}
      </div>

      <div className="mt-xl flex items-center justify-end gap-md">
        {error ? (
          <p role="alert" className="text-[0.9375rem] font-semibold text-error">
            {error}
          </p>
        ) : (
          <p aria-live="polite" className="text-[0.9375rem] text-navy-body">
            {draft.video.length === 0 ? 'Add a video to start.' : needsSong ? 'Add your song, or pick other music.' : ''}
          </p>
        )}
        <Button onClick={onMake} disabled={!ready}>
          {starting ? 'Starting...' : 'Make my video'}
        </Button>
      </div>
    </div>
  )
}
