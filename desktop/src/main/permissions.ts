// What Wrenn's own page may ask the computer for. Two things only: the microphone (the editor's
// voiceover) and full screen (the editor's preview). Everything else is a no: the camera, the
// screen, location, reading the clipboard... The Copy buttons go through the main process.

import type { Session } from 'electron'
import { isAppPage } from './ipc'

export function setPermissions(ses: Session): void {
  // Asked when the page starts using something
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    if (!details.isMainFrame || !isAppPage(wc.getURL())) return callback(false)
    if (permission === 'media') {
      const types = 'mediaTypes' in details ? (details.mediaTypes ?? []) : []
      return callback(types.length > 0 && types.every((t) => t === 'audio'))
    }
    callback(permission === 'fullscreen')
  })

  // Asked when the page only wants to know if it may (no window means it's not our page)
  ses.setPermissionCheckHandler((wc, permission, _origin, details) => {
    if (!wc || !isAppPage(wc.getURL())) return false
    if (permission === 'media') return details.mediaType === 'audio'
    return permission === 'fullscreen'
  })
}
