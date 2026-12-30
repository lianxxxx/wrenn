// The pieces of a template card, in the same hand-made style as the landing page:
// - TemplateAccent: the template's icon on a marker blob (like the landing page FAQ icons)
// - CardFrame: a crayon line around the card (like "Made for every feed")
// - CardEdge: a line down the left side in the template's color
// All decoration only (aria-hidden). The filters (#marker-*, #crayon) live in MarkerFilters.

import type { ReactElement } from 'react'

type Props = {
  // A template id from data.ts, "home-template" / "home-edit" for Home, or "custom"
  id: string
  // Blob color class, like "bg-sky"
  color: string
  // For a card that isn't ready yet: a faint grey blob
  quiet?: boolean
  // Picks one of the blob shapes, so cards next to each other differ
  index?: number
  // Where it sits. Saved prompt cards move it left of their delete button.
  place?: string
}

// Blob corners like the marker highlights, a different one per card
const BLOB_RADII = [
  '45% 38% 42% 40% / 50% 46% 54% 50%',
  '38% 45% 40% 42% / 46% 54% 48% 52%',
  '42% 40% 46% 38% / 54% 48% 50% 46%'
]

// Light blobs (sky, lemon, lime, orange) get ink, the navy that never swaps at night (DESIGN.md)
export function TemplateAccent({ id, color, quiet = false, index = 0, place = 'top-[20px] right-[22px]' }: Props) {
  return (
    <span aria-hidden className={`absolute ${place} isolate grid size-12 shrink-0 place-items-center ${quiet ? 'text-navy/40' : 'text-ink'}`}>
      <span
        className={`absolute inset-0 -z-10 ${quiet ? 'bg-navy/10' : color}`}
        style={{ borderRadius: BLOB_RADII[index % BLOB_RADII.length], filter: `url(#marker-${index % BLOB_RADII.length})` }}
      />
      <svg viewBox="0 0 160 160" className="size-6" fill="none" stroke="currentColor" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round">
        {SHAPES[id] ?? SHAPES.custom}
      </svg>
    </span>
  )
}

const SHAPES: Record<string, ReactElement> = {
  // A cursor clicking: going through the app, one screen at a time
  'feature-walkthrough': (
    <>
      <path d="M58 52l76 30-32 12-12 32z" fill="currentColor" />
      <path d="M40 34l-12-12M58 26V10M34 58H18" />
    </>
  ),
  // A puzzle piece: the logo builds itself, piece by piece
  'logo-reveal': (
    <path d="M36 40h30a14 14 0 1 1 28 0h30v30a14 14 0 1 1 0 28v30H94a14 14 0 1 0-28 0H36V98a14 14 0 1 0 0-28z" />
  ),
  // Letters
  'kinetic-typography': (
    <text x="80" y="120" textAnchor="middle" fill="currentColor" stroke="none" fontFamily="var(--font-display)" fontSize="110">
      Aa
    </text>
  ),
  // A megaphone: a loud hello for something new
  'product-launch': (
    <>
      <path d="M28 70c0-8 6-14 14-14h16l48-28c4-2 8 0 8 4v96c0 4-4 6-8 4L58 104H42c-8 0-14-6-14-14z" />
      <path d="M58 104l8 28" />
      <path d="M134 66c6 8 6 20 0 28" />
    </>
  ),
  // A message with dots: someone explaining
  'product-explainer': (
    <>
      <path d="M24 42c0-12 8-20 20-20h72c12 0 20 8 20 20v44c0 12-8 20-20 20H72l-28 24v-24c-12 0-20-8-20-20z" />
      <circle cx="56" cy="64" r="8" fill="currentColor" stroke="none" />
      <circle cx="80" cy="64" r="8" fill="currentColor" stroke="none" />
      <circle cx="104" cy="64" r="8" fill="currentColor" stroke="none" />
    </>
  ),
  // A film strip
  showreel: (
    <>
      <rect x="16" y="44" width="128" height="72" rx="14" />
      <path d="M59 44v72M101 44v72" />
    </>
  ),
  // A video with two subtitle lines near the bottom: someone talking, with subtitles
  'talk-subtitles': (
    <>
      <rect x="20" y="28" width="120" height="104" rx="16" />
      <path d="M48 94h64M62 114h36" />
    </>
  ),
  // Home, Make it for me: a lightning bolt, the quick way
  'home-quick': <path d="M90 16L40 90h36l-8 54 52-76H84z" fill="currentColor" />,
  // Home, Make from a template: a video with a play button
  'home-template': (
    <>
      <rect x="16" y="36" width="128" height="88" rx="18" />
      <path d="M68 62v36l30-18z" fill="currentColor" />
    </>
  ),
  // Home, Edit my video: scissors
  'home-edit': (
    <>
      <circle cx="46" cy="114" r="20" />
      <circle cx="114" cy="114" r="20" />
      <path d="M60 98L120 24M100 98L40 24" />
    </>
  ),
  // The user's own prompt: a pencil (they wrote it)
  custom: (
    <>
      <path d="M36 124l6-30 70-70 24 24-70 70z" />
      <path d="M98 38l24 24" />
    </>
  )
}

// The crayon line around a card: a bold pass and a faint offset pass, both roughened
// (same as the landing page frames). Navy, so it turns cream at night. `hover` is the
// text color classes for hover and keyboard focus, like "group-hover:text-sky".
// onlyOnHover: hidden until hover or keyboard focus, for things that shouldn't look as
// important as the template cards (like the video list).
export function CardFrame({ hover, onlyOnHover = false }: { hover: string; onlyOnHover?: boolean }) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute inset-0 text-navy transition-[color,opacity] duration-150 ${hover} ${onlyOnHover ? 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100' : ''}`}
    >
      <span className="absolute inset-[3px] rounded-[24px] border-[3px] border-current" style={{ filter: 'url(#crayon)' }} />
      <span className="absolute inset-[5px] translate-y-px rounded-[22px] border-[1.5px] border-current opacity-45" style={{ filter: 'url(#crayon)' }} />
    </span>
  )
}

// A line down the left side of a card, in the template's blob color, drawn with the same
// crayon roughness. It follows the card's rounded corners. `color` is a border color class.
export function CardEdge({ color }: { color: string }) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute inset-[3px] rounded-[24px] border-l-[6px] ${color}`}
      style={{ filter: 'url(#crayon)' }}
    />
  )
}
