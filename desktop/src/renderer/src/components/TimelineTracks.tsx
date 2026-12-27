import { Fragment, memo, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import {
  clipLength,
  clipStarts,
  moveAudio,
  moveTextClip,
  trimAudio,
  trimTextClip,
  trimVideo,
  type TextClip
} from '../../../shared/timeline'
import type { EditorClip, EditorTimeline } from '../data'
import { clock, spoken } from '../editorMedia'

export type Track = 'video' | 'voice' | 'sound' | 'text'
export type Selection = { track: Track; id: string }

type Props = {
  timeline: EditorTimeline
  // Length of the video file (trims can't go past it)
  fileLength: number
  // Length of the edited video, and how much time the timeline shows (longer when a sound runs past the end)
  total: number
  view: number
  // Pixels per second
  pps: number
  // The whole timeline's box, to turn a pointer position into a time
  contentRef: RefObject<HTMLDivElement | null>
  // The playhead. A ref, not a value: it moves 60 times a second and the clips don't care.
  timeRef: RefObject<number>
  selected: Selection | null
  // These must stay the same functions between renders (or the memo below does nothing)
  onSelect: (selection: Selection | null) => void
  onSeek: (time: number) => void
  onChange: (timeline: EditorTimeline) => void
  // While dragging, the scale stays put: holds the view (or lets go with null)
  onFreeze: (view: number | null) => void
}

// Arrow keys nudge by a tenth of a second, a whole second with Shift
const NUDGE = 0.1
const BIG_NUDGE = 1

// Clip colors: light blob colors, navy text on them (DESIGN.md)
const COLORS: Record<EditorClip['kind'] | 'video' | 'text', string> = {
  video: 'bg-sky',
  voice: 'bg-lime',
  music: 'bg-orange',
  sfx: 'bg-lemon',
  text: 'bg-teal'
}

// A ruler step that leaves at least 64px between labels
function rulerStep(pxPerSecond: number): number {
  for (const step of [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600]) if (step * pxPerSecond >= 64) return step
  return 1200
}

// Drag with the pointer: calls onMove with how many pixels it moved, then onEnd.
// moved: false means it was a plain click.
function drag(e: PointerEvent<HTMLElement>, onMove: (dx: number) => void, onEnd?: (moved: boolean) => void): void {
  const el = e.currentTarget
  const startX = e.clientX
  let moved = false
  el.setPointerCapture(e.pointerId)
  const move = (ev: globalThis.PointerEvent): void => {
    const dx = ev.clientX - startX
    if (Math.abs(dx) > 2) moved = true
    if (moved) onMove(dx)
  }
  const up = (): void => {
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
    el.removeEventListener('pointercancel', up)
    onEnd?.(moved)
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
}

// The arrow key step, or 0 for other keys
function arrowStep(e: KeyboardEvent): number {
  const size = e.shiftKey ? BIG_NUDGE : NUDGE
  if (e.key === 'ArrowLeft') return -size
  if (e.key === 'ArrowRight') return size
  return 0
}

// The ruler and the clips. Kept apart from the playhead (Timeline.tsx) and memoized, so a video cut
// into hundreds of pieces isn't drawn again for every frame that plays.
export const TimelineTracks = memo(function TimelineTracks({ timeline, fileLength, total, view, pps, contentRef, timeRef, selected, onSelect, onSeek, onChange, onFreeze }: Props) {
  // The newest timeline, for drags: a sound that lands mid-drag must not be wiped by the next move
  const latest = useRef(timeline)
  latest.current = timeline
  const starts = clipStarts(timeline.video)
  const step = rulerStep(pps)
  const ticks: number[] = []
  for (let t = 0; t <= view + 0.001; t += step) ticks.push(t)

  // The timeline a drag started from, so each move is measured from the start (no drift)
  const startDrag = (): EditorTimeline => {
    onFreeze(view)
    return timeline
  }
  const endDrag = (): void => {
    onFreeze(null)
  }

  // Time under the pointer
  function timeAt(clientX: number): number {
    const rect = contentRef.current?.getBoundingClientRect()
    if (!rect) return 0
    return Math.min(total, Math.max(0, (clientX - rect.left) / pps))
  }

  // Click (and drag) on the ruler or an empty part of a track: move the playhead
  function scrub(e: PointerEvent<HTMLElement>) {
    if (e.target !== e.currentTarget) return
    onSelect(null)
    onSeek(timeAt(e.clientX))
    const x0 = e.clientX
    drag(e, (dx) => onSeek(timeAt(x0 + dx)))
  }

  function trimVideoDrag(e: PointerEvent<HTMLElement>, id: string, edge: 'start' | 'end') {
    e.stopPropagation()
    onSelect({ track: 'video', id })
    const from = startDrag()
    drag(
      e,
      (dx) => onChange({ ...latest.current, video: trimVideo(from.video, id, edge, dx / pps, fileLength) }),
      endDrag
    )
  }

  function audioDrag(e: PointerEvent<HTMLElement>, track: 'voice' | 'sound', clip: EditorClip, edge?: 'start' | 'end') {
    e.stopPropagation()
    onSelect({ track, id: clip.id })
    startDrag()
    const x0 = e.clientX
    const update = (c: EditorClip): EditorTimeline => ({ ...latest.current, [track]: latest.current[track].map((o) => (o.id === c.id ? c : o)) })
    drag(
      e,
      (dx) => onChange(update(edge ? trimAudio(clip, edge, dx / pps) : moveAudio(clip, clip.at + dx / pps))),
      (moved) => {
        endDrag()
        // A plain click on a sound also moves the playhead there
        if (!moved && !edge) onSeek(timeAt(x0))
      }
    )
  }

  function nudgeAudio(e: KeyboardEvent, track: 'voice' | 'sound', clip: EditorClip, edge?: 'start' | 'end') {
    const d = arrowStep(e)
    if (!d) return
    e.preventDefault()
    e.stopPropagation()
    const next = edge ? trimAudio(clip, edge, d) : moveAudio(clip, clip.at + d)
    onChange({ ...timeline, [track]: timeline[track].map((o) => (o.id === clip.id ? next : o)) })
  }

  // The two trim handles of a clip. Next to the clip (not inside it), so screen readers find
  // them as sliders. Short clips that aren't picked have none, so they can still be dragged.
  function handles(o: {
    left: number
    width: number
    on: boolean
    name: string
    max: number
    start: number
    end: number
    onDown: (e: PointerEvent<HTMLElement>, edge: 'start' | 'end') => void
    onKey: (e: KeyboardEvent, edge: 'start' | 'end') => void
  }) {
    if (!o.on && o.width < 36) return null
    return (['start', 'end'] as const).map((edge) => (
      <span
        key={edge}
        role="slider"
        tabIndex={o.on ? 0 : -1}
        data-timeline-key
        aria-label={`${edge === 'start' ? 'Start' : 'End'} of ${o.name}`}
        aria-valuemin={0}
        aria-valuemax={Math.round(o.max * 10) / 10}
        aria-valuenow={Math.round((edge === 'start' ? o.start : o.end) * 10) / 10}
        aria-valuetext={clock(edge === 'start' ? o.start : o.end)}
        onPointerDown={(e) => o.onDown(e, edge)}
        onKeyDown={(e) => o.onKey(e, edge)}
        className={`absolute top-1 bottom-1 z-10 w-3 cursor-ew-resize touch-none rounded-sm outline-none focus-visible:bg-teal ${o.on ? 'bg-navy' : 'bg-transparent hover:bg-navy/40'}`}
        style={{ left: edge === 'start' ? o.left : o.left + o.width - 12 }}
      />
    ))
  }

  function audioTrack(track: 'voice' | 'sound', empty: string) {
    const clips = timeline[track]
    return (
      <div className="relative h-10 border-t-2 border-line" onPointerDown={scrub} data-track={track}>
        {clips.length === 0 && (
          <span className="pointer-events-none absolute top-1/2 left-sm -translate-y-1/2 text-[0.8125rem] font-medium text-navy-body">
            {empty}
          </span>
        )}
        {clips.map((clip) => {
          const on = selected?.track === track && selected.id === clip.id
          const len = clipLength(clip)
          const left = clip.at * pps
          const width = Math.max(6, len * pps)
          return (
            <Fragment key={clip.id}>
              <div
                role="button"
                tabIndex={0}
                data-timeline-key
                aria-pressed={on}
                aria-label={`${clip.name}, starts at ${spoken(clip.at)}, ${spoken(len)} long. Arrow keys move it.`}
                onPointerDown={(e) => audioDrag(e, track, clip)}
                onFocus={() => onSelect({ track, id: clip.id })}
                onKeyDown={(e) => nudgeAudio(e, track, clip)}
                className={`absolute top-1 bottom-1 flex cursor-grab touch-none items-center overflow-hidden rounded-sm border-2 focus-visible:z-[5] focus-visible:outline-offset-0 ${COLORS[clip.kind]} ${on ? 'border-navy' : 'border-transparent'}`}
                style={{ left, width }}
              >
                <span className="pointer-events-none truncate px-md text-[0.8125rem] font-semibold text-ink">{clip.name}</span>
              </div>
              {handles({
                left,
                width,
                on,
                name: clip.name,
                max: clip.length,
                start: clip.start,
                end: clip.end,
                onDown: (e, edge) => audioDrag(e, track, clip, edge),
                onKey: (e, edge) => nudgeAudio(e, track, clip, edge)
              })}
            </Fragment>
          )
        })}
      </div>
    )
  }

  // Text on screen: drag a block to change when it shows, drag its ends to change how long.
  // Picking a block picks the same text on the video.
  function textDrag(e: PointerEvent<HTMLElement>, clip: TextClip, edge?: 'start' | 'end') {
    e.stopPropagation()
    onSelect({ track: 'text', id: clip.id })
    startDrag()
    const x0 = e.clientX
    const update = (c: TextClip): EditorTimeline => ({ ...latest.current, text: (latest.current.text ?? []).map((o) => (o.id === c.id ? c : o)) })
    drag(
      e,
      (dx) => onChange(update(edge ? trimTextClip(clip, edge, dx / pps, total) : moveTextClip(clip, clip.at + dx / pps, total))),
      (moved) => {
        endDrag()
        // A plain click also moves the playhead there, so the text shows on the video
        if (!moved && !edge) onSeek(Math.min(clip.end - 0.05, Math.max(clip.at, timeAt(x0))))
      }
    )
  }

  function nudgeText(e: KeyboardEvent, clip: TextClip, edge?: 'start' | 'end') {
    const d = arrowStep(e)
    if (!d) return
    e.preventDefault()
    e.stopPropagation()
    const next = edge ? trimTextClip(clip, edge, d, total) : moveTextClip(clip, clip.at + d, total)
    onChange({ ...timeline, text: (timeline.text ?? []).map((o) => (o.id === clip.id ? next : o)) })
  }

  function textTrack() {
    const clips = timeline.text ?? []
    return (
      <div className="relative h-10 border-t-2 border-line" onPointerDown={scrub} data-track="text">
        {clips.length === 0 && (
          <span className="pointer-events-none absolute top-1/2 left-sm -translate-y-1/2 text-[0.8125rem] font-medium text-navy-body">
            No text yet
          </span>
        )}
        {clips.map((clip) => {
          const on = selected?.track === 'text' && selected.id === clip.id
          const len = clip.end - clip.at
          const left = clip.at * pps
          const width = Math.max(6, len * pps)
          return (
            <Fragment key={clip.id}>
              <div
                role="button"
                tabIndex={0}
                data-timeline-key
                aria-pressed={on}
                aria-label={`Text ${clip.text}, starts at ${spoken(clip.at)}, ${spoken(len)} long. Arrow keys move it.`}
                onPointerDown={(e) => textDrag(e, clip)}
                onFocus={() => onSelect({ track: 'text', id: clip.id })}
                onKeyDown={(e) => nudgeText(e, clip)}
                className={`absolute top-1 bottom-1 flex cursor-grab touch-none items-center overflow-hidden rounded-sm border-2 focus-visible:z-[5] focus-visible:outline-offset-0 ${COLORS.text} ${on ? 'border-navy' : 'border-transparent'}`}
                style={{ left, width }}
              >
                <span className="pointer-events-none truncate px-md text-[0.8125rem] font-semibold text-ink">{clip.text}</span>
              </div>
              {handles({
                left,
                width,
                on,
                name: `text ${clip.text}`,
                max: total,
                start: clip.at,
                end: clip.end,
                onDown: (e, edge) => textDrag(e, clip, edge),
                onKey: (e, edge) => nudgeText(e, clip, edge)
              })}
            </Fragment>
          )
        })}
      </div>
    )
  }

  return (
    <>
      {/* Ruler: click or drag to move the playhead */}
      <div className="relative h-7 cursor-pointer touch-none" onPointerDown={scrub} data-testid="ruler">
        {ticks.map((t) => (
          <span
            key={t}
            className="pointer-events-none absolute top-0 border-l-2 border-line pl-xs text-[0.8125rem] font-medium whitespace-nowrap text-navy-body tabular-nums"
            style={{ left: t * pps }}
          >
            {clock(t).replace(/\.0$/, '')}
          </span>
        ))}
      </div>

      {/* Video: the pieces, one after the other */}
      <div className="relative h-14" onPointerDown={scrub} data-track="video">
        {timeline.video.map((clip, i) => {
          const on = selected?.track === 'video' && selected.id === clip.id
          const len = clipLength(clip)
          const left = starts[i] * pps
          const width = Math.max(6, len * pps)
          return (
            <Fragment key={clip.id}>
              <div
                role="button"
                tabIndex={0}
                data-timeline-key
                aria-pressed={on}
                aria-label={`Video piece ${i + 1} of ${timeline.video.length}, ${spoken(len)} long. Arrow keys move the playhead.`}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  onSelect({ track: 'video', id: clip.id })
                  onSeek(timeAt(e.clientX))
                }}
                onFocus={() => onSelect({ track: 'video', id: clip.id })}
                onKeyDown={(e) => {
                  // Move the playhead from the keyboard, so S can split at an exact spot
                  const d = arrowStep(e)
                  if (!d) return
                  e.preventDefault()
                  onSeek(Math.min(total, Math.max(0, timeRef.current + d)))
                }}
                className={`absolute top-1 bottom-1 flex cursor-pointer items-center overflow-hidden rounded-sm border-2 focus-visible:z-[5] focus-visible:outline-offset-0 ${COLORS.video} ${on ? 'border-navy' : 'border-card'}`}
                style={{ left, width }}
              >
                <span className="pointer-events-none truncate px-md text-[0.8125rem] font-semibold text-ink tabular-nums">
                  {clock(len)}
                </span>
              </div>
              {handles({
                left,
                width,
                on,
                name: `video piece ${i + 1}`,
                max: fileLength,
                start: clip.start,
                end: clip.end,
                onDown: (e, edge) => trimVideoDrag(e, clip.id, edge),
                onKey: (e, edge) => {
                  const d = arrowStep(e)
                  if (!d) return
                  e.preventDefault()
                  e.stopPropagation()
                  onChange({ ...timeline, video: trimVideo(timeline.video, clip.id, edge, d, fileLength) })
                }
              })}
            </Fragment>
          )
        })}
      </div>

      {audioTrack('voice', 'No voice yet')}
      {audioTrack('sound', 'No music or sound yet')}
      {textTrack()}
    </>
  )
})
