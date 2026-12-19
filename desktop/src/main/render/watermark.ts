// "Made with Wrenn": a small label on the last second of the video. Free advertising, like
// CapCut's, and the user can turn it off in Settings (on by default).
//
// Where: centered, low in the frame, under the ending text. Never in a corner: TikTok and
// Reels put their buttons there, and Wrenn's video rules keep corners empty.
// How: render.ts adds it to the scene page before the first frame, and shows it frame by
// frame with watermarkOpacity. Nothing in the template or the AI's scene has to change.

// How long the label is on screen at the end of the video (seconds)
export const MARK_SECONDS = 1
// How long it takes to fade in (seconds)
const FADE_SECONDS = 0.25

/** How visible the label is at time t of a video this long: 0 hidden, 1 fully shown. */
export function watermarkOpacity(t: number, duration: number): number {
  const start = Math.max(0, duration - MARK_SECONDS)
  if (t <= start) return 0
  return Math.min(1, (t - start) / FADE_SECONDS)
}

// Runs inside the scene page. Adds the label (hidden) and window.__wrennMark(t),
// which render.ts calls right after every seek.
// The label uses the computer's plain sans font, so it looks the same on every video.
export function watermarkScript(duration: number): string {
  // Same math as watermarkOpacity above (written out again: the page can't import it)
  return `(() => {
  const start = Math.max(0, ${duration} - ${MARK_SECONDS});
  const opacity = (t) => (t <= start ? 0 : Math.min(1, (t - start) / ${FADE_SECONDS}));
  const side = Math.min(window.innerWidth, window.innerHeight);
  const label = document.createElement('div');
  label.textContent = 'Made with Wrenn';
  label.setAttribute('aria-hidden', 'true');
  Object.assign(label.style, {
    position: 'fixed',
    left: '50%',
    bottom: '14%',
    transform: 'translateX(-50%)',
    zIndex: '2147483647',
    pointerEvents: 'none',
    whiteSpace: 'nowrap',
    fontFamily: "'Segoe UI', system-ui, -apple-system, Arial, sans-serif",
    fontSize: Math.round(side * 0.03) + 'px',
    fontWeight: '600',
    letterSpacing: '0.01em',
    color: '#ffffff',
    background: 'rgba(2, 48, 71, 0.6)',
    padding: '0.35em 0.9em',
    borderRadius: '999px',
    opacity: '0'
  });
  document.body.appendChild(label);
  window.__wrennMark = (t) => { label.style.opacity = String(opacity(t)); };
})()`
}
