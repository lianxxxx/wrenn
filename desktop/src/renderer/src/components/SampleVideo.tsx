import { useEffect, useRef } from 'react'
import { Button } from './Button'

// A finished video for each template, made with the same kit the templates use (scene/wrenn.js).
// The talk template has none: its video is the user talking.
const files = import.meta.glob<string>('../assets/samples/*.webm', { eager: true, query: '?url', import: 'default' })

export function sampleFor(templateId: string): string | undefined {
  return files[`../assets/samples/${templateId}.webm`]
}

type Props = {
  name: string
  src: string
  onUse: () => void
  onClose: () => void
}

// "See a sample": the video in a box over the page. The browser's own dialog keeps keyboard focus
// inside, closes on Escape, and gives focus back to the button that opened it.
export function SampleVideo({ name, src, onUse, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  useEffect(() => dialogRef.current?.showModal(), [])
  // Closing the dialog itself is what puts the focus back. Then onClose takes it off the page.
  const close = () => dialogRef.current?.close()
  // It moves a lot, so it waits for a click when the computer is set to less motion
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="sample-title"
      onClose={onClose}
      // A click on the dark part around the box closes it
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      className="m-auto rounded-lg border-2 border-line bg-card p-0 text-navy backdrop:bg-ink/60"
    >
      <div className="flex flex-col items-center gap-md p-lg">
        <h2 id="sample-title" className="font-display text-[1.5rem] leading-[1.1]">
          {name}
        </h2>
        <video src={src} autoPlay={!calm} loop muted controls playsInline aria-label={`Sample video: ${name}`} className="h-[min(60vh,560px)] rounded-sm" />
        <div className="flex gap-md">
          <Button variant="ghost" onClick={close}>
            Close
          </Button>
          <Button onClick={onUse}>Use this template</Button>
        </div>
      </div>
    </dialog>
  )
}
