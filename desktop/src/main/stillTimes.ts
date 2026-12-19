// Which moments of a video the look check takes pictures of.
// A plain function (no Electron), so the tests can check it directly.

// The first still waits a moment, so the first motion has started.
// The last one is the same moment before the end.
const EDGE_SECONDS = 0.3

// Times in seconds, sorted: the start, the end, and the rest evenly spread in between.
// Rounded to a tenth of a second, which is also how the PNG files are named ("12.3s.png").
export function stillTimes(duration: number, count = 6): number[] {
  if (!Number.isFinite(duration) || duration <= 2 * EDGE_SECONDS || count < 1) return []
  if (count === 1) return [round(duration / 2)]
  const first = EDGE_SECONDS
  const last = duration - EDGE_SECONDS
  const step = (last - first) / (count - 1)
  return Array.from({ length: count }, (_, i) => round(first + i * step))
}

function round(seconds: number): number {
  return Math.round(seconds * 10) / 10
}
