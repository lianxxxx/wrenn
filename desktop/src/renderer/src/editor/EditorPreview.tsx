import { useEffect, useRef, useState } from 'react'
import type { TextClip } from '../../../shared/timeline'
import { zoneShapeFor } from '../../../shared/safeZones'
import { PhoneOverlay } from '../components/PhoneOverlay'
import { TextOnVideo } from '../components/TextOnVideo'
import type { Selection } from '../components/TimelineTracks'
import type { EditorTimeline, EditProbe } from '../data'
import { clock, textShows } from '../editorMedia'
import type { Playback } from './usePlayback'

// id: a new one each time, so saying the same thing twice ("Undone.") is read out twice
export type EditorNote = { text: string; id: number }

type Props = {
  playback: Playback
  timeline: EditorTimeline
  probe: EditProbe
  selected: Selection | null
  setSelected: (selection: Selection | null) => void
  // The text being typed in right on the video
  editingText: string | null
  setEditingText: (id: string | null) => void
  deselect: () => void
  changeText: (clip: TextClip) => void
  deleteText: (id: string) => void
  // The short note on the picture ("Split at 0:03.2"), if there is one
  note: EditorNote | null
}

// The editor's preview: the video, the text on it, and its own round buttons (Play, Phone view, Full screen).
export function EditorPreview({ playback, timeline, probe, selected, setSelected, editingText, setEditingText, deselect, changeText, deleteText, note }: Props) {
  const { videoRef, videoUrl, time, total, playing, togglePlay, onLoaded, onError } = playback
  // Phone view: an outline of a phone app's buttons and caption, for tall videos only
  const zoneShape = zoneShapeFor(probe.width, probe.height)
  const [phoneView, setPhoneView] = useState(false)
  // The preview's box, so it can go full screen with its button
  const previewRef = useRef<HTMLDivElement>(null)
  const [fullScreen, setFullScreen] = useState(false)
  // The Full screen button is another one in full screen. Used from the keyboard: the focus moves along.
  // (Not after a mouse click: then Space should keep playing the video.)
  const fullButton = useRef<HTMLButtonElement>(null)
  const moveFocus = useRef(false)
  useEffect(() => {
    if (moveFocus.current) fullButton.current?.focus()
    moveFocus.current = false
  }, [fullScreen])
  useEffect(() => {
    const update = (): void => {
      moveFocus.current = !!fullButton.current?.matches(':focus-visible')
      setFullScreen(document.fullscreenElement === previewRef.current && !!previewRef.current)
    }
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  function toggleFullScreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void previewRef.current?.requestFullscreen()
  }
  // The text on screen at the playhead (the preview shows it)
  const shownText = (timeline.text ?? []).filter((c) => textShows(c, time, total) && c.text.trim())

  return (
    <div
      ref={previewRef}
      className={`relative flex min-h-[140px] flex-1 items-center justify-center overflow-hidden bg-ink ${fullScreen ? '' : 'rounded-lg border-2 border-line'}`}
    >
      <video
        ref={videoRef}
        // No address yet (the file is still being opened): no src, rather than an empty one
        src={videoUrl || undefined}
        preload="auto"
        playsInline
        // Not a Tab stop. It takes the focus when the focused text is deleted or let go of.
        tabIndex={-1}
        aria-label="Preview of your video"
        onLoadedMetadata={onLoaded}
        onError={onError}
        className="h-full w-full object-contain"
        // A click on the picture lets go of a picked text, or else plays and pauses
        onClick={() => (selected?.track === 'text' ? deselect() : togglePlay())}
      />
      {phoneView && zoneShape && <PhoneOverlay shape={zoneShape} width={probe.width} height={probe.height} />}
      {/* The text on screen, right where the saved video shows it: pick, type and drag it here */}
      <TextOnVideo
        clips={timeline.text ?? []}
        time={time}
        total={total}
        width={probe.width}
        height={probe.height}
        selectedId={selected?.track === 'text' ? selected.id : null}
        editingId={editingText}
        onSelect={(id) => {
          setSelected(id ? { track: 'text', id } : null)
          if (id !== editingText) setEditingText(null)
        }}
        onEdit={(id) => {
          if (id) setSelected({ track: 'text', id })
          setEditingText(id)
        }}
        onChange={changeText}
        onDelete={deleteText}
        focusHome={videoRef}
      />
      {/* At the top, unless text is showing there: then at the bottom, so it never covers it */}
      <p aria-live="polite" className={`pointer-events-none absolute inset-x-0 flex justify-center ${shownText.some((c) => c.y < 0.3) ? 'bottom-sm' : 'top-sm'}`}>
        {note && (
          <span key={note.id} className="rounded-pill bg-[#023047]/75 px-md py-xs text-[0.8125rem] font-semibold text-white">
            {note.text}
          </span>
        )}
      </p>
      {/* Paused: a big play sign in the middle, so it's clear (and clickable). Not over text in the middle. */}
      {!playing && !editingText && !shownText.some((c) => Math.abs(c.y - 0.5) < 0.18 && Math.abs(c.x - 0.5) < 0.25) && (
        <button
          type="button"
          onClick={togglePlay}
          aria-hidden
          tabIndex={-1}
          className="press absolute top-1/2 left-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-[#023047]/70 text-white hover:bg-[#023047]/90"
        >
          <svg viewBox="0 0 24 24" className="size-8" fill="currentColor" aria-hidden>
            <path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z" />
          </svg>
        </button>
      )}
      {fullScreen ? (
        // Full screen: its own small bar, since the editor's tools are hidden
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-md bg-[#023047]/70 px-lg py-sm text-white">
          <button type="button" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} className="press flex size-10 cursor-pointer items-center justify-center rounded-full hover:bg-white/15">
            <svg viewBox="0 0 24 24" className="size-6" fill="currentColor" aria-hidden>
              {playing ? (<><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></>) : (<path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z" />)}
            </svg>
          </button>
          <span className="text-[0.9375rem] font-semibold tabular-nums">
            {clock(time)} / {clock(total)}
          </span>
          <button ref={fullButton} type="button" onClick={toggleFullScreen} aria-label="Exit full screen" title="Exit full screen (Esc)" className="press ml-auto flex size-10 cursor-pointer items-center justify-center rounded-full hover:bg-white/15">
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {fullScreen ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
        </svg>
          </button>
        </div>
      ) : (
        // The player's own round buttons, bottom right: Phone view (tall videos) and Full screen
        <div className="absolute right-sm bottom-sm flex items-center gap-xs">
          {zoneShape && (
            <button
              type="button"
              role="switch"
              aria-checked={phoneView}
              aria-label="Phone view"
              title="Phone view: see what a phone app's buttons and caption cover"
              onClick={() => setPhoneView(!phoneView)}
              className={`press flex size-10 cursor-pointer items-center justify-center rounded-full text-white ${phoneView ? 'bg-teal hover:bg-teal/90' : 'bg-[#023047]/70 hover:bg-[#023047]/90'}`}
            >
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="6" y="2" width="12" height="20" rx="3" />
                <path d="M11 18h2" />
              </svg>
            </button>
          )}
          <button
            ref={fullButton}
            type="button"
            onClick={toggleFullScreen}
            aria-label="Full screen"
            title="Full screen"
            className="press flex size-10 cursor-pointer items-center justify-center rounded-full bg-[#023047]/70 text-white hover:bg-[#023047]/90"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            </svg>
          </button>
        </div>
      )}
    </div>
  )
}
