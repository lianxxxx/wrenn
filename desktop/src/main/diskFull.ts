// "The drive is full" looks like any other failure in the code. Telling the user is the only way
// they can fix it, so the video jobs check for it before they show their usual message.

export const DISK_FULL = 'Your drive is full. Free up some space, then try again.'

/** True when an error means there's no room left (from Node, or from ffmpeg's log) */
export function isDiskFull(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return (error as NodeJS.ErrnoException).code === 'ENOSPC' || /No space left on device|ENOSPC/i.test(error.message)
}
