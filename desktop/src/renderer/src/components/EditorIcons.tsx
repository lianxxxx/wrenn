// The editor's line icons: the side panel tabs and the timeline's track names use the same ones.
// 24 by 24, 2px round strokes, the color of the text around them.

import type { ReactNode } from 'react'

function Icon({ className = 'size-6', children }: { className?: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  )
}

type P = { className?: string }

export const VideoIcon = ({ className }: P) => (
  <Icon className={className}>
    <rect x="3" y="6" width="13" height="12" rx="2" />
    <path d="M16 10l5-3v10l-5-3" />
  </Icon>
)

export const VoiceIcon = ({ className }: P) => (
  <Icon className={className}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </Icon>
)

export const MusicIcon = ({ className }: P) => (
  <Icon className={className}>
    <path d="M9 18V5l11-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="17" cy="16" r="3" />
  </Icon>
)

export const TextIcon = ({ className }: P) => (
  <Icon className={className}>
    <path d="M5 6V4h14v2M12 4v16M9 20h6" />
  </Icon>
)

export const SubtitlesIcon = ({ className }: P) => (
  <Icon className={className}>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="M7 15h4M14 15h3M7 11h10" />
  </Icon>
)

export const MoreIcon = ({ className }: P) => (
  <Icon className={className}>
    <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="10" cy="17" r="2" />
  </Icon>
)
