// Chromium's GPU sometimes can't take one exact frame ("UnknownVizError"), and asking for the
// same moment again fails the same way. A few thousandths of a second to the side the picture
// looks the same to anyone watching, but the GPU draws it fresh. So: try the exact time, then
// a little after, then a little before (after first, so a frame right on a cut shows the new scene).

/** Seconds to move, in the order they're tried. All far less than a frame (33 ms at 30 fps). */
export const NUDGES = [0, 0.002, 0.005, -0.002, -0.005]

/** Is this the GPU error a nudge can help with? A crash, a cancel or a broken scene is not. */
export function isFrameGlitch(error: unknown): boolean {
  return error instanceof Error && /UnknownVizError|GPU state invalid/i.test(error.message)
}

/** Runs take(seconds), moving the time a tiny bit each time the GPU fails. Gives up with the last error. */
export async function withNudge<T>(seconds: number, take: (seconds: number) => Promise<T>): Promise<T> {
  let last: unknown
  for (const nudge of NUDGES) {
    try {
      return await take(Math.max(0, seconds + nudge))
    } catch (error) {
      if (!isFrameGlitch(error)) throw error
      last = error
      console.warn(`The GPU failed on the frame at ${(seconds + nudge).toFixed(3)}s, trying a tiny bit to the side`)
    }
  }
  throw last
}
