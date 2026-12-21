// The hand-drawn circle from the landing page nav, around the active item.
// Same path as web/src/components/nav-links.tsx, drawn in a 100 x 40 box and stretched
// to fit. No draw-in animation here: it just shows.
const CIRCLE_PATH =
  'M8 22 C6 8, 40 3, 62 5 C86 7, 97 14, 94 24 C90 35, 55 38, 30 35 C10 33, 2 26, 12 15 C18 9, 30 7, 40 6'

export function HandCircle({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 40"
      preserveAspectRatio="none"
      aria-hidden
      className={`pointer-events-none absolute overflow-visible ${className}`}
    >
      <path
        d={CIRCLE_PATH}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
