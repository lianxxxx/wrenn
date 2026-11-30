import { useEffect, useRef, useState } from 'react'
import { Button } from './Button'

type Props = {
  // Runs only after the user says yes
  onConfirm: () => void
}

// Cancel for a video that's being made. Asks first, right on the screen (no pop-up window),
// so one wrong click doesn't throw away minutes of work.
export function CancelButton({ onConfirm }: Props) {
  const [asking, setAsking] = useState(false)
  const cancelRef = useRef<HTMLButtonElement>(null)
  // True once the question was shown, so focus only goes back after "Keep going" or Escape
  const asked = useRef(false)

  // The question replaced the Cancel button, so put keyboard focus back on it when it returns
  useEffect(() => {
    if (asking) asked.current = true
    else if (asked.current) {
      asked.current = false
      cancelRef.current?.focus()
    }
  }, [asking])

  if (!asking) {
    return (
      <Button ref={cancelRef} variant="ghost" onClick={() => setAsking(true)}>
        Cancel
      </Button>
    )
  }

  return (
    <div
      role="group"
      aria-labelledby="cancel-question"
      className="mx-auto max-w-[420px] rounded-lg border-2 border-line bg-card p-lg text-center"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setAsking(false)
      }}
    >
      <p id="cancel-question" className="font-display text-2xl leading-tight text-navy">
        Stop making this video?
      </p>
      <p className="mt-xs text-base text-navy-body">Your answers and files stay. You can start again any time.</p>
      <div className="mt-lg flex flex-wrap justify-center gap-md">
        {/* Focus lands on the safe choice, so a stray Enter keeps the video going */}
        <Button autoFocus variant="ghost" onClick={() => setAsking(false)}>
          Keep going
        </Button>
        <Button onClick={onConfirm}>Yes, stop</Button>
      </div>
    </div>
  )
}

// Shown on the upload screen after a video was stopped, so the user knows nothing was lost
export function StoppedNote() {
  // The words go in a moment after the box appears: screen readers often skip a status
  // box that shows up already filled in
  const [text, setText] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setText('Stopped. Your files are still here.'), 100)
    return () => clearTimeout(timer)
  }, [])
  return (
    <p role="status" className={text ? 'mb-xl rounded-sm border-2 border-teal bg-card px-md py-sm font-semibold text-navy' : 'sr-only'}>
      {text}
    </p>
  )
}
