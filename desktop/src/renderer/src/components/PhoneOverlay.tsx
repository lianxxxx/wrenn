import { phoneZones, type ZoneShape } from '../../../shared/safeZones'

type Props = {
  shape: ZoneShape
  // The video's own size, so the outline sits on the picture even when it's letterboxed
  width: number
  height: number
}

// Phone view: dashed boxes where a phone app puts its buttons, name and caption.
// Our own plain drawing (no app's logos or icons). Only on the preview, never in the video.
// It fills its parent, then finds the video's box inside it with container units,
// the same way object-contain fits the video.
export function PhoneOverlay({ shape, width, height }: Props) {
  const ratio = width / height
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center [container-type:size]">
      <div
        data-testid="phone-overlay"
        className="relative"
        style={{ width: `min(100cqw, calc(100cqh * ${ratio}))`, aspectRatio: `${width} / ${height}` }}
      >
        {phoneZones(shape).map((z) => (
          <div
            key={z.id}
            // Ink: navy that stays the same in dark mode, like the video frame
            className="absolute flex flex-col items-center justify-center gap-[6%] overflow-hidden rounded-sm border-2 border-dashed border-white/85 bg-ink/45 text-center text-[0.8125rem] leading-tight font-semibold text-white"
            style={{ left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${z.w * 100}%`, height: `${z.h * 100}%` }}
          >
            {z.look === 'dots' &&
              [0, 1, 2, 3].map((i) => <span key={i} className="aspect-square w-[60%] shrink-0 rounded-full border-2 border-white/85" />)}
            {/* Thin, tall boxes (the buttons column, the grid cut) get their label sideways, so it fits */}
            <span
              className="px-xs"
              style={z.h * height > z.w * width * 2.5 ? { writingMode: 'vertical-rl', whiteSpace: 'nowrap' } : undefined}
            >
              {z.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
