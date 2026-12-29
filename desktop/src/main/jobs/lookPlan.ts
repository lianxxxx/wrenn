// Which moments of a video the AI gets to see in a looking round: the whole video, and more
// pictures around the big changes. A plain function (no Electron), so the tests can check it.

const MAX_CUTS = 8

export type LookPlan = {
  // Seconds across the whole video
  whole: number[]
  // 4 moments around each big change: just before, on it, and twice after
  cuts: number[][]
  // Every second above once, sorted
  all: number[]
}

// hits comes from scene/sound.json, which the AI wrote: a whoosh or an impact is a big change
export function lookPlan(duration: number, hits: unknown): LookPlan {
  // Rounded to a tenth, which is also how the pictures are named ("12.3s.png")
  const at = (t: number): number => Math.round(Math.min(duration - 0.1, Math.max(0, t)) * 10) / 10
  const count = duration > 40 ? 18 : duration > 20 ? 14 : 11
  const step = (duration - 0.8 - 1.2) / (count - 1)
  const middle = Array.from({ length: count }, (_, i) => at(1.2 + i * step))
  const whole = unique([at(0.1), at(0.5), ...(duration > 3 ? middle : []), at(duration - 0.1)])

  const big = unique(
    (Array.isArray(hits) ? hits : [])
      .filter((h) => (h?.type === 'whoosh' || h?.type === 'impact') && Number.isFinite(h.t) && h.t > 0.4 && h.t < duration - 0.6)
      .map((h) => at(h.t))
  )
  // Too many: keep some from the whole video, not only its start
  const picked = big.length <= MAX_CUTS ? big : Array.from({ length: MAX_CUTS }, (_, i) => big[Math.floor((i * big.length) / MAX_CUTS)])
  const cuts = picked.map((t) => [at(t - 0.2), t, at(t + 0.2), at(t + 0.5)])
  return { whole, cuts, all: unique([...whole, ...cuts.flat()]) }
}

function unique(times: number[]): number[] {
  return [...new Set(times)].sort((a, b) => a - b)
}
