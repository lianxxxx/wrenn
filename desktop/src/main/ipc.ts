// The door between the screens and the main process. Every action goes through handle(), which
// only answers Wrenn's own page in the main window. Any other page or frame is turned down, so a
// page that isn't ours can never use the user's keys, files or AI.

import { is } from '@electron-toolkit/utils'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { join } from 'path'
import { fileURLToPath } from 'url'

/** The Vite server's address in npm run dev, undefined in the built app */
export const devServer = (is.dev && process.env['ELECTRON_RENDERER_URL']) || undefined
/** The built page */
export const PAGE_FILE = join(__dirname, '../renderer/index.html')

/** Is this address Wrenn's own page? */
export function isAppPage(address: string): boolean {
  try {
    const url = new URL(address)
    if (devServer) return url.origin === new URL(devServer).origin
    // As paths, not addresses: there's more than one way to write a space or an é in an address
    return url.protocol === 'file:' && fileURLToPath(url).toLowerCase() === PAGE_FILE.toLowerCase()
  } catch {
    return false
  }
}

function isFromApp(event: IpcMainInvokeEvent): boolean {
  const frame = event.senderFrame
  // null: the page is already gone. parent: a page inside the page (an iframe).
  return !!frame && frame.parent === null && isAppPage(frame.url)
}

/** Like ipcMain.handle, but only for Wrenn's own page */
export function handle(channel: string, action: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown): void {
  ipcMain.handle(channel, (event, ...args: unknown[]) => {
    if (!isFromApp(event)) {
      console.warn(`Turned down "${channel}" from a page that isn't Wrenn's`)
      throw new Error("Wrenn can't do that from here.")
    }
    return action(event, ...args)
  })
}
