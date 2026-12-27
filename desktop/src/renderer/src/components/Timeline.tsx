import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { audioEnd, timelineLength } from '../../../shared/timeline'
import type { EditorTimeline } from '../data'
import { useKeepFocus } from '../editor/useKeepFocus'
import { MusicIcon, TextIcon, VideoIcon, VoiceIcon } from './EditorIcons'
import { TimelineTracks, type Selection } from './TimelineTracks'

type Props = {
  timeline: EditorTimeline
  // Length of the video file (trims can't go past it)
  fileLength: number
  // The playhead, in seconds on the timeline
  time: number
  selected: Selection | null
  // These must stay the same functions between renders (see TimelineTracks)
  onSelect: (selection: Selection | null) => void
  onSeek: (time: number) => void
  onChange: (timeline: EditorTimeline) => void
}

// Zoom: 1 shows the whole video. Each step doubles it, up to about 200px a second.
const ZOOMS = [1, 2, 4, 8, 16, 32, 64]
const MAX_PPS = 200

// The small - and + buttons above the track names. aria-disabled, so the last zoom step keeps the focus
// (Tab still skips a switched off one).
const ZOOM_BUTTON =
  'press flex size-7 cursor-pointer items-center justify-center rounded-full border-2 border-navy text-navy aria-disabled:cursor-not-allowed aria-disabled:opacity-40'

// The tracks under the preview: Video, Voice, Music and sound, Text.
// Click a clip to pick it, drag its ends to trim, drag a sound to move it, click the empty
// part of a track (or the ruler) to move the playhead. This part has the zoom, the scrolling
// and the playhead. The clips are in TimelineTracks.
export function Timeline({ timeline, fileLength, time, selected, onSelect, onSeek, onChange }: Props) {
  // laneRef: the part you see (it scrolls sideways when zoomed in). contentRef: the whole timeline.
  const laneRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  // The focused clip was deleted: the timeline itself gets the focus
  const keepFocus = useKeepFocus(laneRef)
  const timeRef = useRef(time)
  timeRef.current = time
  const [width, setWidth] = useState(600)
  const [zoom, setZoom] = useState(1)
  // While dragging, the scale stays put (or the clips would slide under the pointer)
  const [frozenView, setFrozenView] = useState<number | null>(null)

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom])

  // Zoomed in and playing: when the playhead runs off the edge, turn the page
  useEffect(() => {
    const lane = laneRef.current
    if (!lane || zoom === 1 || frozenView !== null) return
    const x = time * pps
    if (x < lane.scrollLeft || x > lane.scrollLeft + lane.clientWidth - 16) lane.scrollLeft = Math.max(0, x - lane.clientWidth * 0.1)
  }, [time, pps, zoom, frozenView])

  return (
    <div className="rounded-lg border-2 border-line bg-card p-md">
      <div className="flex">
        {/* Track names */}
        <div className="w-[128px] shrink-0 pr-md text-[0.9375rem] font-semibold text-navy">
          {/* Zoom, so short pieces don't turn into slivers on a long video */}
          <div className="flex h-7 items-start gap-xs">
            <button type="button" className={ZOOM_BUTTON} onClick={() => canZoomOut && changeZoom(ZOOMS[ZOOMS.indexOf(zoom) - 1])} aria-disabled={!canZoomOut || undefined} tabIndex={canZoomOut ? 0 : -1} aria-label="Zoom out" title="Zoom out">
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
                <path d="M6 12h12" />
              </svg>
            </button>
            <button type="button" className={ZOOM_BUTTON} onClick={() => canZoomIn && changeZoom(ZOOMS[ZOOMS.indexOf(zoom) + 1])} aria-disabled={!canZoomIn || undefined} tabIndex={canZoomIn ? 0 : -1} aria-label="Zoom in" title="Zoom in">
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

        <div ref={laneRef} className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden select-none" role="group" aria-label="Timeline" tabIndex={-1} {...keepFocus}>
          <div ref={contentRef} className="relative overflow-hidden" style={{ width: Math.max(width, view * pps) }}>
            <TimelineTracks
              timeline={timeline}
              fileLength={fileLength}
              total={total}
              view={view}
              pps={pps}
              contentRef={contentRef}
              timeRef={timeRef}
              selected={selected}
              onSelect={onSelect}
              onSeek={onSeek}
              onChange={onChange}
              onFreeze={setFrozenView}
            />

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
