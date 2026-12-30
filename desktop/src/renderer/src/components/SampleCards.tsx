import { useRef } from 'react'
import { templates } from '../data'
import { sampleFor } from './SampleVideo'

const shown = templates.filter((t) => t.available && sampleFor(t.id))

// Large samples on Home. They stand still, and play under the mouse or with keyboard focus.
// With "less motion" on this computer they never play by themselves (a template's "See a sample" can).
export function SampleCards({ onPick }: { onPick: (templateId: string) => void }) {
  return (
    <section aria-labelledby="samples-title" className="mt-3xl text-left">
      <h2 id="samples-title" className="text-center font-display text-[2.25rem] leading-[1.1] text-navy">
        Or start from a style
      </h2>
      <div className="mt-lg grid grid-cols-3 items-start gap-lg">
        {shown.map((t) => (
          <SampleCard key={t.id} name={t.name} description={t.description} src={sampleFor(t.id)!} onPick={() => onPick(t.id)} />
        ))}
      </div>
    </section>
  )
}

function SampleCard({ name, description, src, onPick }: { name: string; description: string; src: string; onPick: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const play = (): void => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // A quick pass of the mouse stops it before it started: nothing to report
    video.current?.play().catch(() => {})
  }
  return (
    <button
      type="button"
      onClick={onPick}
      onMouseEnter={play}
      onMouseLeave={() => video.current?.pause()}
      onFocus={play}
      onBlur={() => video.current?.pause()}
      className="group press cursor-pointer rounded-lg text-left focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-teal"
    >
      {/* Starts on a full frame, not on the empty first one */}
      <video
        ref={video}
        src={`${src}#t=3`}
        muted
        loop
        playsInline
        preload="metadata"
        aria-hidden
        tabIndex={-1}
        className="aspect-[9/16] w-full rounded-lg border-2 border-line bg-card object-cover transition-colors duration-150 group-hover:border-navy group-focus-visible:border-navy"
      />
      <span className="mt-sm block font-display text-2xl leading-tight text-navy">{name}</span>
      <span className="mt-xs block text-base text-navy-body">{description}</span>
    </button>
  )
}
