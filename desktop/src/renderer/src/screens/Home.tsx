import { BlobWord } from '../components/BlobWord'
import { VideoList } from '../components/VideoList'
import { CardEdge, CardFrame, TemplateAccent } from '../components/TemplateAccent'
import { cardBase, cardSoon, edgeColor, frameHover } from './TemplatePick'
import type { VideoInfo } from '../data'

type Props = {
  videos: VideoInfo[]
  onOpenVideo: (video: VideoInfo) => void
  onTemplate: () => void
  onEdit: () => void
  onSeeAllVideos: () => void
}

type Path = {
  title: string
  text: string
  color: string
  // The icon on the blob (see TemplateAccent)
  accent: string
  tilt: string
  onClick: () => void
  // Shown but not clickable yet
  soon?: boolean
}

// Two big ways to start. The cards keep their blob colors at night too,
// so their text uses "ink" (navy that never swaps).
export function Home({ videos, onOpenVideo, onTemplate, onEdit, onSeeAllVideos }: Props) {
  const paths: Path[] = [
    {
      title: 'Make from a template',
      text: 'Add your screenshots and logo, pick a style. Wrenn makes the video.',
      color: 'bg-sky',
      accent: 'home-template',
      tilt: '-rotate-1',
      onClick: onTemplate
    },
    {
      title: 'Edit my video',
      text: 'Upload a video you filmed. Wrenn adds subtitles, cuts and zooms.',
      color: 'bg-lemon',
      accent: 'home-edit',
      tilt: 'rotate-1',
      onClick: onEdit,
      // The edit screens exist, but the real editing (subtitles, cuts, color) comes later
      soon: true
    }
  ]

  return (
    <div className="mx-auto w-full max-w-[896px] text-center">
      <h1 className="font-display text-[3.5rem] leading-[1.05] text-navy">
        What are we <BlobWord word="making" bg="bg-teal" /> today?
      </h1>
      <p className="mx-auto mt-md max-w-[512px] text-[1.1875rem] leading-[1.55] text-navy-body">
        Pick one to start. You can change your mind later.
      </p>

      <div className="mt-2xl grid grid-cols-2 gap-xl">
        {paths.map((p) => (
          <button
            key={p.title}
            type="button"
            onClick={p.onClick}
            disabled={p.soon}
            // Not ready yet: a plain card with a dashed edge and quiet text, instead of see-through
            // (see-through lemon on the dark page turns a muddy green)
            className={`${p.soon ? `group relative isolate flex flex-col items-start justify-end ${cardSoon} cursor-not-allowed text-navy-body` : `${cardBase} cursor-pointer motion-safe:transition-[translate,rotate] motion-safe:duration-200 motion-safe:ease-[var(--ease-out-strong)] hover:rotate-0 motion-safe:hover:-translate-y-1 active:translate-y-0`} ${p.tilt}`}
          >
            {!p.soon && <CardFrame hover={frameHover(p.color)} />}
            {!p.soon && <CardEdge color={edgeColor(p.color)} />}
            <TemplateAccent id={p.accent} color={p.color} quiet={p.soon} />
            <span className="relative font-display text-[1.875rem] leading-[1.1]">{p.title}</span>
            <span className="relative mt-sm text-base leading-[1.55]">{p.text}</span>
            {p.soon ? (
              <span className="relative mt-lg inline-flex items-center rounded-pill border-2 border-navy-body px-[16px] py-[6px] font-display text-lg leading-none">
                Coming soon
              </span>
            ) : (
              <span className="relative mt-lg inline-flex items-center gap-xs rounded-pill bg-navy px-[18px] py-[8px] font-display text-lg leading-none text-cream">
                Start
                <svg viewBox="0 0 24 24" className="size-5 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Just the newest few here. Your videos in the sidebar shows them all. */}
      <VideoList videos={videos} onOpen={onOpenVideo} limit={3} onSeeAll={onSeeAllVideos} />
    </div>
  )
}
