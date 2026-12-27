// When something breaks that nothing else caught: write it down on this computer, and keep Wrenn
// usable instead of showing a white window or a page of code. Nothing is sent anywhere.
// The log: <userData>\errors.log (on Windows: %APPDATA%\wrenn\errors.log).

import { app, dialog, type BrowserWindow } from 'electron'
import { appendFileSync, renameSync, statSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'

// Past this size the log starts over (the last one is kept as errors.old.log)
const MAX_LOG_BYTES = 500_000
// A page that breaks again this soon after a reload would only keep breaking
const RELOAD_AGAIN_MS = 60_000

/** An error as text for the log: no API keys, and no user name in the paths */
export function errorText(error: unknown, home = homedir()): string {
  const text = error instanceof Error ? (error.stack ?? error.message) : String(error)
  return text
    .split(home)
    .join('~')
    .replace(/\b(?:sk[-_]|AIza)[\w-]{8,}/g, '(key)')
    .slice(0, 8000)
}

function writeDown(what: string, error: unknown): void {
  const text = errorText(error)
  console.error(`${what}:`, text)
  const file = join(app.getPath('userData'), 'errors.log')
  try {
    if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX_LOG_BYTES) renameSync(file, file.replace(/\.log$/, '.old.log'))
    appendFileSync(file, `${new Date().toISOString()} Wrenn ${app.getVersion()} ${what}: ${text}\n`)
  } catch {
    // The log is only a help: never a new error because of it
  }
}

/** Call once when the app starts */
export function watchForErrors(): void {
  // One message is enough, even if the same thing keeps going wrong
  let told = false
  process.on('uncaughtException', (error) => {
    writeDown('Unexpected error', error)
    if (told || !app.isReady()) return
    told = true
    void dialog.showMessageBox({
      type: 'error',
      title: 'Wrenn',
      message: 'Something went wrong in Wrenn.',
      detail: 'Your finished videos are safe. If Wrenn acts strange, close it and open it again.'
    })
  })
  process.on('unhandledRejection', (error) => writeDown('Unhandled rejection', error))
}

/** The page crashed (often out of memory): load it again, so the user never sees a white window */
export function reloadAfterCrash(window: BrowserWindow): void {
  let lastReload = 0
  window.webContents.on('render-process-gone', (_event, details) => {
    // clean-exit: the window is closing
    if (details.reason === 'clean-exit' || window.isDestroyed()) return
    writeDown('The page crashed', new Error(`${details.reason} (exit code ${details.exitCode})`))
    const again = Date.now() - lastReload < RELOAD_AGAIN_MS
    lastReload = Date.now()
    if (!again) return window.webContents.reload()
    void dialog
      .showMessageBox(window, {
        type: 'error',
        title: 'Wrenn',
        message: 'Wrenn keeps running into a problem.',
        detail: 'Your finished videos are safe. Closing other big apps can help.',
        buttons: ['Try again', 'Close Wrenn'],
        cancelId: 1
      })
      .then(({ response }) => {
        if (window.isDestroyed()) return
        if (response === 0) window.webContents.reload()
        else app.quit()
      })
  })
}
