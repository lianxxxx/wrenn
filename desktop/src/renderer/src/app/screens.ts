import type { NavId } from '../components/Sidebar'
import type { VideoInfo } from '../data'

// Every screen in the app. A plain state value picks which one shows (no router package).
export type Screen =
  | 'setup'
  | 'home'
  | 'quick-start'
  | 'template-pick'
  | 'template-options'
  | 'template-upload'
  | 'template-custom'
  | 'edit-upload'
  | 'edit-editor'
  | 'generating'
  | 'edit-generating'
  | 'done'
  | 'videos'
  | 'settings'

// The video the Done screen shows, and whether it was just made
// note: a short message about the sound, if it didn't go as picked
// before: the original video, right after an edit (Done can switch to it)
export type OpenVideo = { video: VideoInfo; isNew: boolean; note?: string; before?: string }

// Which sidebar item is lit up on each screen
export function navFor(screen: Screen): NavId {
  if (screen === 'settings') return 'settings'
  if (screen.startsWith('template-')) return 'templates'
  if (screen === 'videos' || screen === 'done') return 'videos'
  return 'home'
}
