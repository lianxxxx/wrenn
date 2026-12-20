// The Wrenn logo on a small cream pill, on the last second of the video. Free advertising, like
// CapCut's, and the user can turn it off (Settings, or the editor's More tab; on by default).
//
// Where: centered, low in the frame, under the ending text. Never in a corner: TikTok and
// Reels put their buttons there, and Wrenn's video rules keep corners empty.
// The picture: resources/watermark/wrenn-mark.png (brand/logo/logo-draft.png on a cream pill,
// so the navy "wrenn" still reads on a dark video). Swap that file when the logo changes.
// How:
// - Template videos: render.ts adds it to the scene page before the first frame, and shows it
//   frame by frame with watermarkOpacity. Nothing in the template or the AI's scene has to change.
// - Edited videos: edit/filters.ts lays the same picture over the video with ffmpeg (markFilter).

import { readFileSync } from 'fs'
import { join } from 'path'

import { soundsDir } from '../audio/sounds'

// How long the logo is on screen at the end of the video (seconds)
export const MARK_SECONDS = 1
// How long it takes to fade in (seconds)
export const FADE_SECONDS = 0.25
// The pill's height, as a share of the video's shorter side
export const MARK_HEIGHT = 0.08
// The pill's bottom edge, as a share of the video's height from the bottom
export const MARK_BOTTOM = 0.14

/** The logo picture on disk (next to the app's songs: resources/ when packaged) */
export function watermarkFile(): string {
  return join(soundsDir(), 'watermark', 'wrenn-mark.png')
}

/** How visible the logo is at time t of a video this long: 0 hidden, 1 fully shown. */
export function watermarkOpacity(t: number, duration: number): number {
  const start = Math.max(0, duration - MARK_SECONDS)
  if (t <= start) return 0
  return Math.min(1, (t - start) / FADE_SECONDS)
}

// Runs inside the scene page. Adds the logo (hidden) and window.__wrennMark(t),
// which render.ts calls right after every seek. The picture goes in as a data: address,
// so the scene page never needs to reach the disk.
export function watermarkScript(duration: number): string {
  const picture = `data:image/png;base64,${readFileSync(watermarkFile()).toString('base64')}`
  // Same math as watermarkOpacity above (written out again: the page can't import it)
  return `(() => {
  const start = Math.max(0, ${duration} - ${MARK_SECONDS});
  const opacity = (t) => (t <= start ? 0 : Math.min(1, (t - start) / ${FADE_SECONDS}));
  const side = Math.min(window.innerWidth, window.innerHeight);
  const mark = document.createElement('img');
  mark.src = ${JSON.stringify(picture)};
  mark.alt = '';
  mark.setAttribute('aria-hidden', 'true');
  Object.assign(mark.style, {
    position: 'fixed',
    left: '50%',
    bottom: '${MARK_BOTTOM * 100}%',
    transform: 'translateX(-50%)',
    zIndex: '2147483647',
    pointerEvents: 'none',
    height: Math.round(side * ${MARK_HEIGHT}) + 'px',
    width: 'auto',
    opacity: '0'
  });
  document.body.appendChild(mark);
  window.__wrennMark = (t) => { mark.style.opacity = String(opacity(t)); };
})()`
}
