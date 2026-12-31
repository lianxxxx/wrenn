// File names for the videos Wrenn saves. No Electron in here.

import { cutText } from '../shared/text'

/** Text as part of a file name. fallback is used when nothing is left of it. */
export function fileNamePart(text: string, fallback: string): string {
  // Windows doesn't allow \ / : * ? " < > | in names, or a name ending in a dot or space
  const clean = cutText(
    text
      // eslint-disable-next-line no-control-regex
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
    60
  ).replace(/[. ]+$/, '')
  return clean || fallback
}

/** Now, for a file name: "2026-12-19 14-03-22" (local time) */
export function fileStamp(): string {
  const d = new Date()
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}`
}
