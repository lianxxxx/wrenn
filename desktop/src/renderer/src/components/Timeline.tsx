import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import {
  audioEnd,
  clipLength,
  clipStarts,
  moveAudio,
  moveTextClip,
  timelineLength,
  trimAudio,
  trimTextClip,
  type TextClip,
  trimVideo
} from '../../../shared/timeline'
import type { EditorClip, EditorTimeline } from '../data'
import { clock, spoken } from '../editorMedia'
import { MusicIcon, TextIcon, VideoIcon, VoiceIcon } from './EditorIcons'

export type Track = 'video' | 'voice' | 'sound' | 'text'
export type Selection = { track: Track; id: string }

type Props = {
  timeline: EditorTimeline
  // Length of the video file (trims can't go past it)
  fileLength: number
  // The playhead, in seconds on the timeline
  time: number
  selected: Selection | null
  onSelect: (selection: Selection | null) => void
  onSeek: (time: number) => void
  onChange: (timeline: EditorTimeline) => void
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

// Zoom: 1 shows the whole video. Each step doubles it, up to about 200px a second.
const ZOOMS = [1, 2, 4, 8, 16, 32, 64]
const MAX_PPS = 200

// The small - and + buttons above the track names
const ZOOM_BUTTON =
  'press flex size-7 cursor-pointer items-center justify-center rounded-full border-2 border-navy text-navy disabled:cursor-not-allowed disabled:opacity-40'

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

// The tracks under the preview: Video, Voice, Music and sound, Text.
// Click a clip to pick it, drag its ends to trim, drag a sound to move it, click the empty
// part of a track (or the ruler) to move the playhead.
export function Timeline({ timeline, fileLength, time, selected, onSelect, onSeek, onChange }: Props) {
  // laneRef: the part you see (it scrolls sideways when zoomed in). contentRef: the whole timeline.
  const laneRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  const [zoom, setZoom] = useState(1)
  // While dragging, the scale stays put (or the clips would slide under the pointer)
  const [frozenView, setFrozenView] = useState<number | null>(null)
  // The newest timeline, for drags: a sound that lands mid-drag must not be wiped by the next move
  const latest = useRef(timeline)
  latest.current = timeline

  useEffect(() => {
    const el = laneRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setWidth(el.clientWidth || 600))
    observer.observe(el)
    setWidth(el.clientWidth || 600)
    return () => observer.disconnect()
  }, [])

  const total = timelineLength(timeline.video)
  const lastSound = Math.max(0, ...[...timeline.voice, ...timeline.sound].map(audioEnd))
  const view = frozenView ?? Math.max(1, total, lastSound)
  const pps = (width / view) * zoom
  const canZoomIn = zoom < ZOOMS[ZOOMS.length - 1] && pps < MAX_PPS
  const canZoomOut = zoom > 1
  const starts = clipStarts(timeline.video)
  const step = rulerStep(pps)
  const ticks: number[] = []
  for (let t = 0; t <= view + 0.001; t += step) ticks.push(t)

  // The timeline a drag started from, so each move is measured from the start (no drift)
  const startDrag = (): EditorTimeline => {
    setFrozenView(view)
    return timeline
  }
  const endDrag = (): void => {
    setFrozenView(null)
  }

  // Zooming keeps the playhead where it was on screen (or in the middle if it was out of view)
  const before = useRef({ pps, scroll: 0 })
  function changeZoom(next: number) {
    before.current = { pps, scroll: laneRef.current?.scrollLeft ?? 0 }
    setZoom(next)
  }
  useLayoutEffect(() => {
    const lane = laneRef.current
    if (!lane) return
    const { pps: oldPps, scroll } = before.current
    const onScreen = time * oldPps - scroll
    const keep = onScreen >= 0 && onScreen <= lane.clientWidth ? onScreen : lane.clientWidth / 2
    lane.scrollLeft = Math.max(0, time * pps - keep)
    // Only after a zoom, not on every playhead move (so time and pps are left out on purpose)
  }, [zoom])

  // Zoomed in and playing: when the playhead runs off the edge, turn the page
  useEffect(() => {
    const lane = laneRef.current
    if (!lane || zoom === 1 || frozenView !== null) return
    const x = time * pps
    if (x < lane.scrollLeft || x > lane.scrollLeft + lane.clientWidth - 16) lane.scrollLeft = Math.max(0, x - lane.clientWidth * 0.1)
  }, [time, pps, zoom, frozenView])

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
    <div className="rounded-lg border-2 border-line bg-card p-md">
      <div className="flex">
        {/* Track names */}
        <div className="w-[128px] shrink-0 pr-md text-[0.9375rem] font-semibold text-navy">
          {/* Zoom, so short pieces don't turn into slivers on a long video */}
          <div className="flex h-7 items-start gap-xs">
            <button type="button" className={ZOOM_BUTTON} onClick={() => changeZoom(ZOOMS[ZOOMS.indexOf(zoom) - 1])} disabled={!canZoomOut} aria-label="Zoom out" title="Zoom out">
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
                <path d="M6 12h12" />
              </svg>
            </button>
            <button type="button" className={ZOOM_BUTTON} onClick={() => changeZoom(ZOOMS[ZOOMS.indexOf(zoom) + 1])} disabled={!canZoomIn} aria-label="Zoom in" title="Zoom in">
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
                <path d="M6 12h12M12 6v12" />
              </svg>
            </button>
          </div>
          {/* Icon and name on one line */}
          <div aria-hidden className="text-[0.8125rem] leading-tight">
            <div className="flex h-14 items-center gap-2 whitespace-nowrap"><VideoIcon className="size-4 shrink-0" />Video</div>
            <div className="flex h-10 items-center gap-2 whitespace-nowrap"><VoiceIcon className="size-4 shrink-0" />Voice</div>
            <div className="flex h-10 items-center gap-2 whitespace-nowrap"><MusicIcon className="size-4 shrink-0" />Music &amp; sound</div>
            <div className="flex h-10 items-center gap-2 whitespace-nowrap"><TextIcon className="size-4 shrink-0" />Text</div>
          </div>
        </div>

        <div ref={laneRef} className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden select-none" role="group" aria-label="Timeline">
          <div ref={contentRef} className="relative overflow-hidden" style={{ width: Math.max(width, view * pps) }}>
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
                        onSeek(Math.min(total, Math.max(0, time + d)))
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

            {/* Past the end of the video: sounds there are cut off when saving */}
            {total < view && (
              <div
                aria-hidden
                className="pointer-events-none absolute top-7 bottom-0 bg-navy/[0.06]"
                style={{ left: total * pps, right: 0 }}
              />
            )}

            {/* The playhead */}
            <div aria-hidden className="pointer-events-none absolute top-0 bottom-0 z-20 w-0.5 bg-red" style={{ left: Math.min(time, view) * pps }}>
              <span className="absolute -top-0.5 -left-[5px] size-3 rounded-full bg-red" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
