import { useState, type ReactNode } from 'react'
import logo from '../assets/wrenn-logo.png'

export type NavId = 'home' | 'templates' | 'videos' | 'settings'

type Props = {
  active: NavId
  onGo: (id: NavId) => void
  // True for a moment while a video is starting, so a click can't race it
  disabled?: boolean
}

// Simple line icons, drawn inline (no icon package)
const icons: Record<NavId, ReactNode> = {
  home: <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />,
  templates: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="2" />
      <rect x="13" y="4" width="7" height="7" rx="2" />
      <rect x="4" y="13" width="7" height="7" rx="2" />
      <rect x="13" y="13" width="7" height="7" rx="2" />
    </>
  ),
  videos: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M10 9.5v5l4.5-2.5z" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </>
  )
}

const items: { id: NavId; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'templates', label: 'Templates' },
  { id: 'videos', label: 'Your videos' },
  { id: 'settings', label: 'Settings' }
]

// Like YouTube: a top bar with the menu button and the logo, and the sidebar under it.
// Full: icon and label side by side on a soft panel.
// Small: a thin rail with the label under the icon, no panel, so the screens get the room.
// Narrow windows (under 1100px) always get the small rail, and the menu button hides.
// The user's choice is remembered on this computer.
// "wide:" (main.css) means: a wide window, and the user didn't make it small.
const SMALL_KEY = 'wrenn-sidebar-small'

// Small or full, shared by the top bar's button and the sidebar
export function useSidebarSmall(): [boolean, () => void] {
  const [small, setSmall] = useState(() => localStorage.getItem(SMALL_KEY) === '1')
  function toggle() {
    const next = !small
    setSmall(next)
    localStorage.setItem(SMALL_KEY, next ? '1' : '0')
  }
  return [small, toggle]
}

// The strip across the top: menu button, then the logo (always full size, like YouTube).
// It stays put while the screen scrolls.
export function TopBar({ small, onToggle }: { small: boolean; onToggle: () => void }) {
  return (
    <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-sm bg-[var(--color-bg)] px-md">
      <button
        type="button"
        onClick={onToggle}
        aria-label="Full sidebar"
        aria-pressed={!small}
        title={small ? 'Make the sidebar bigger' : 'Make the sidebar smaller'}
        className="press hidden size-10 cursor-pointer items-center justify-center rounded-full text-navy-body hover:bg-navy/5 hover:text-navy min-[1100px]:flex"
      >
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      <img
        src={logo}
        alt="Wrenn"
        className="h-9 w-auto pl-sm min-[1100px]:pl-0 dark:[filter:drop-shadow(0_0_1px_#f3ebdd)_drop-shadow(0_0_1px_#f3ebdd)]"
      />
    </header>
  )
}

export function Sidebar({ active, onGo, disabled, small }: Props & { small: boolean }) {
  return (
    <aside
      data-sidebar
      data-small={small || undefined}
      className="sticky top-16 mb-md ml-sm flex h-[calc(100vh-80px)] w-[80px] shrink-0 flex-col wide:ml-md wide:w-[232px] wide:rounded-lg wide:bg-navy/[0.04] wide:p-md"
    >
      <nav id="main-nav" aria-label="Main">
        <ul className="flex flex-col gap-xs">
          {items.map((item) => {
            const isActive = item.id === active
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onGo(item.id)}
                  disabled={disabled}
                  aria-current={isActive ? 'page' : undefined}
                  className={`press relative isolate flex w-full cursor-pointer flex-col items-center gap-[2px] rounded-md px-xs py-sm text-center text-[0.75rem] font-semibold leading-tight disabled:cursor-not-allowed disabled:opacity-50 wide:flex-row wide:gap-md wide:px-md wide:py-[10px] wide:text-left wide:text-base ${
                    isActive ? 'text-ink' : 'text-navy-body hover:bg-navy/5 hover:text-navy'
                  }`}
                >
                  {/* Sky keeps its color at night, so the active text uses ink (navy that never swaps) */}
                  {isActive && (
                    <span
                      aria-hidden
                      className="nav-pop absolute inset-0 -z-10 bg-sky"
                      style={{ borderRadius: '45% 38% 42% 40% / 50% 46% 54% 50%', filter: 'url(#marker-1)', rotate: '-1deg' }}
                    />
                  )}
                  <svg
                    viewBox="0 0 24 24"
                    className="size-6 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    {icons[item.id]}
                  </svg>
                  <span>{item.label}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
    </aside>
  )
}
