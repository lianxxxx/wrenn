// Kept apart from crashes.ts so the tests can run it without an app window. No Electron in here.

import { homedir } from 'os'

/** An error as text for the log: no API keys, and no user name in the paths */
export function errorText(error: unknown, home = homedir()): string {
  const text = error instanceof Error ? (error.stack ?? error.message) : String(error)
  return text
    .split(home)
    .join('~')
    .replace(/\b(?:sk[-_]|AIza)[\w-]{8,}/g, '(key)')
    .slice(0, 8000)
}
