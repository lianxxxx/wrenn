// "Record a demo": where the page is scrolled and where the cursor is, at any time t.
// Plain math, no Electron, so the tests can check it without a window.
//
// The demo stops at a few points down the page. At each stop the cursor glides to a button or
// link in view and taps it (a small pulse: only a look, Wrenn never really clicks). Then the page
// scrolls on to the next stop with an ease, like a person scrolling. The same t always gives the
// same frame, so the recording is made frame by frame, smooth even on a slow computer.

export const DEMO_SIZE = { width: 1280, height: 800 } as const
export const DEMO_FPS = 30

// A button or link on the page, in page pixels (not moved by scrolling)
export type DemoTarget = { x: number; y: number; width: number; height: number }

// One frame: how far the page is scrolled, where the cursor is (in the visible part), and
// how far into a tap it is (0: not pressing, 1: fully pressed)
export type DemoFrame = { scrollY: number; cursorX: number; cursorY: number; press: number }

export type DemoPath = { duration: number; at: (t: number) => DemoFrame }

// At most this many screens down: longer pages are cut, so the scroll never gets too fast
const MAX_SCREENS = 6
// At most this many scrolls (so at most 7 stops)
const MAX_SCROLLS = 6
// Each scroll moves at most this much of a screen, so the viewer can follow
const STEP = 0.8
// Seconds: resting at a stop, scrolling to the next one, and the hold at the very end
const HOLD = 1.5
const SCROLL = 1.3
const END = 0.5
const MIN_DURATION = 6
// Within a stop: the cursor glides for this long, taps at TAP_AT, and the tap lasts TAP_LENGTH
const GLIDE = 0.6
const TAP_AT = 0.75
const TAP_LENGTH = 0.3
// The cursor stays inside this part of the frame: never in the corners or at the edges
const EDGE = 0.1
// Where the cursor rests when there's nothing to tap
const REST = { x: 0.62, y: 0.58 }

type Point = { x: number; y: number }

type Segment = {
  start: number
  end: number
  scrollFrom: number
  scrollTo: number
  cursorFrom: Point
  cursorTo: Point
  // Seconds after start when the cursor glide ends
  glide: number
  // Seconds after start when a tap starts, if this stop taps
  tapAt?: number
}

const easeInOut = (p: number): number => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2)
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

function keepInside(p: Point): Point {
  const { width, height } = DEMO_SIZE
  return { x: clamp(p.x, width * EDGE, width * (1 - EDGE)), y: clamp(p.y, height * EDGE, height * (1 - EDGE)) }
}

export function demoPath(pageHeight: number, targets: DemoTarget[]): DemoPath {
  const { width, height } = DEMO_SIZE
  const maxScroll = clamp((Number.isFinite(pageHeight) ? pageHeight : height) - height, 0, height * MAX_SCREENS)
  const scrolls = maxScroll === 0 ? 0 : Math.min(MAX_SCROLLS, Math.ceil(maxScroll / (height * STEP)))
  const stops = Array.from({ length: scrolls + 1 }, (_, i) => (scrolls === 0 ? 0 : (i * maxScroll) / scrolls))

  // A short page has only one stop: it rests longer, so the demo is still a few seconds
  const hold = scrolls === 0 ? MIN_DURATION - END : HOLD
  const rest = keepInside({ x: width * REST.x, y: height * REST.y })
  const used = new Set<number>()
  const segments: Segment[] = []
  let t = 0
  let cursor = rest

  stops.forEach((stop, i) => {
    // A button or link well inside the visible part at this stop, not tapped before
    const index = targets.findIndex((target, n) => {
      if (used.has(n)) return false
      const cy = target.y + target.height / 2
      return cy >= stop + height * 0.15 && cy <= stop + height * 0.85
    })
    let goal = rest
    let tapAt: number | undefined
    if (index >= 0) {
      used.add(index)
      const target = targets[index]
      goal = keepInside({ x: target.x + target.width / 2, y: target.y + target.height / 2 - stop })
      tapAt = TAP_AT
    }
    segments.push({ start: t, end: t + hold, scrollFrom: stop, scrollTo: stop, cursorFrom: cursor, cursorTo: goal, glide: GLIDE, tapAt })
    t += hold
    cursor = goal
    const next = stops[i + 1]
    if (next !== undefined) {
      // While scrolling, the cursor drifts back to its resting place
      segments.push({ start: t, end: t + SCROLL, scrollFrom: stop, scrollTo: next, cursorFrom: cursor, cursorTo: rest, glide: SCROLL })
      t += SCROLL
      cursor = rest
    }
  })
  const last = stops[stops.length - 1]
  segments.push({ start: t, end: t + END, scrollFrom: last, scrollTo: last, cursorFrom: cursor, cursorTo: cursor, glide: END })
  const duration = t + END

  const at = (time: number): DemoFrame => {
    const now = clamp(time, 0, duration)
    const seg = segments.find((s) => now < s.end) ?? segments[segments.length - 1]
    const local = now - seg.start
    const scrollP = easeInOut(clamp(local / (seg.end - seg.start), 0, 1))
    const glideP = easeInOut(clamp(local / seg.glide, 0, 1))
    let press = 0
    if (seg.tapAt !== undefined && local >= seg.tapAt && local < seg.tapAt + TAP_LENGTH) {
      press = Math.sin((Math.PI * (local - seg.tapAt)) / TAP_LENGTH)
    }
    return {
      scrollY: seg.scrollFrom + (seg.scrollTo - seg.scrollFrom) * scrollP,
      cursorX: seg.cursorFrom.x + (seg.cursorTo.x - seg.cursorFrom.x) * glideP,
      cursorY: seg.cursorFrom.y + (seg.cursorTo.y - seg.cursorFrom.y) * glideP,
      press: clamp(press, 0, 1)
    }
  }
  return { duration, at }
}
