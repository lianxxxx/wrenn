import { useEffect, useRef, useState } from 'react'
import { getSize, videoTitle, type VideoInfo } from '../data'
import { CardFrame } from './TemplateAccent'

type Props = {
  videos: VideoInfo[]
  onOpen: (video: VideoInfo) => void
  // Home shows only the newest few, with a link to see them all
  limit?: number
  onSeeAll?: () => void
  // False on the Your videos screen, which has its own big title
  showHeading?: boolean
}

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit'
})

// A frame of the video. Each one is a small video player, so with many videos only the ones
// on (or near) the screen open their file.
function Still({ url, ratio }: { url: string; ratio: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || near) return
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: '300px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [near])
  return (
    <video
      ref={ref}
      src={near ? `${url}#t=1.5` : undefined}
      muted
      preload="metadata"
      className="max-h-full max-w-full object-cover"
      style={{ aspectRatio: ratio }}
      aria-hidden
    />
  )
}

// Videos made so far, newest first. On Home (newest few) and the Your videos screen (all).
export function VideoList({ videos, onOpen, limit, onSeeAll, showHeading = true }: Props) {
  const shown = limit === undefined ? videos : videos.slice(0, limit)
  const more = videos.length > shown.length
  return (
    <section
      className={`text-left ${showHeading ? 'mt-3xl' : ''}`}
      aria-labelledby={showHeading ? 'your-videos' : undefined}
      aria-label={showHeading ? undefined : 'Your videos'}
    >
      {showHeading && (
        <div className="flex items-baseline justify-between gap-md">
          <h2 id="your-videos" className="font-display text-[2rem] leading-[1.1] text-navy">
            Your videos
          </h2>
          {more && onSeeAll && (
            <button
              type="button"
              onClick={onSeeAll}
              aria-label="See all videos"
              className="group inline-flex cursor-pointer items-center gap-[2px] rounded-sm py-xs text-[0.9375rem] font-semibold text-navy hover:underline"
            >
              See all
              <svg
                viewBox="0 0 24 24"
                className="size-4 motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out motion-safe:group-hover:translate-x-[2px]"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          )}
        </div>
      )}

      {videos.length === 0 ? (
        <p className={`text-base text-navy-body ${showHeading ? 'mt-sm' : ''}`}>Videos you make will show up here.</p>
      ) : (
        <ul className={`grid grid-cols-3 gap-lg ${showHeading ? 'mt-lg' : ''}`}>
          {shown.map((video) => {
            const size = getSize(video.size)
            return (
              <li key={video.id}>
                <button
                  type="button"
                  onClick={() => onOpen(video)}
                  className="group relative w-full cursor-pointer rounded-lg bg-navy/[0.04] p-[12px] text-left"
                >
                  <CardFrame hover="group-hover:text-teal group-focus-visible:text-teal" onlyOnHover />
                  {/* Product frames keep fixed colors in both themes (DESIGN.md) */}
                  <span className="flex aspect-video items-center justify-center overflow-hidden rounded-md bg-[#023047]">
                    <Still url={video.url} ratio={`${size.width} / ${size.height}`} />
                  </span>
                  <span className="mt-sm block truncate px-xs font-semibold text-navy">{videoTitle(video)}</span>
                  <span className="block px-xs pb-xs text-[0.8125rem] text-navy-body">
                    {dateFormat.format(new Date(video.createdAt))} · {size.ratio} ·{' '}
                    {video.kind === 'template' ? 'Template' : 'Edited'}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
