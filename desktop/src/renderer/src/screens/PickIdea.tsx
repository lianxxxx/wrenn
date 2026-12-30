import { useEffect, useState } from 'react'
import { Button } from '../components/Button'
import { CancelButton } from '../components/CancelButton'
import { ScreenTitle } from '../components/ScreenTitle'
import { Spinner } from '../components/Spinner'
import type { IdeaChoice, JobEvent } from '../data'

type Props = {
  event: JobEvent
  onChoose: (choice: IdeaChoice) => void
  onCancel: () => void
}

// "Three ideas first" (main/jobs/ideasFirst.ts): waiting for the ideas, then picking one.
export function PickIdea({ event, onChoose, onCancel }: Props) {
  // One tap is enough. The next event brings the next screen.
  const [chosen, setChosen] = useState(false)
  const choose = (choice: IdeaChoice) => {
    if (chosen) return
    setChosen(true)
    onChoose(choice)
  }
  const { ideas } = event
  // Filled in after the screen is there, so screen readers say it
  const [said, setSaid] = useState('')
  useEffect(() => setSaid(ideas ? '3 ideas are ready. Pick one.' : ''), [ideas])

  if (!ideas) {
    return (
      <div className="mx-auto w-full max-w-[640px] text-center">
        <h1 className="font-display text-[3rem] leading-[1.05] text-navy">Coming up with 3 ideas</h1>
        <p className="mt-sm text-[1.1875rem] leading-[1.55] text-navy-body" role="status">
          You'll see one real frame of each, then you pick. This takes a few minutes.
        </p>
        <Spinner className="mx-auto mt-xl size-10" />
        <div className="mt-xl flex flex-col items-center gap-md">
          <Button variant="ghost" onClick={() => choose('skip')} disabled={chosen}>
            Skip, just make the video
          </Button>
          <CancelButton onConfirm={onCancel} />
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-[1080px]">
      <p className="sr-only" role="status">
        {said}
      </p>
      <ScreenTitle title="Pick your favorite" sub="Each one is a frame from a different video. Wrenn makes the one you pick." />
      {/* Each card is as wide as its picture, and the pictures leave room for the buttons below */}
      <ul className="grid grid-cols-[repeat(3,minmax(0,max-content))] justify-center gap-lg">
        {ideas.map(({ name, idea, picture }, i) => (
          <li key={i}>
            <button
              type="button"
              aria-label={`${name}. ${idea}`}
              onClick={() => choose(i as IdeaChoice)}
              disabled={chosen}
              className="flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-lg border-2 border-line bg-card text-left transition-colors duration-150 hover:border-navy focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:cursor-default"
            >
              <img src={picture} alt="" className="max-h-[max(300px,46vh)] max-w-full border-b-2 border-line" />
              <span className="flex w-0 min-w-full flex-col gap-xs p-md">
                <span className="font-display text-xl leading-tight text-navy">{name}</span>
                <span className="text-[0.9375rem] font-medium text-navy-body">{idea}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-xl flex flex-wrap items-center justify-center gap-md">
        <Button onClick={() => choose('any')} disabled={chosen}>
          Pick for me
        </Button>
        {event.canAskAgain && (
          <Button variant="ghost" onClick={() => choose('new')} disabled={chosen}>
            Show 3 new ones
          </Button>
        )}
        <CancelButton onConfirm={onCancel} />
      </div>
    </div>
  )
}
