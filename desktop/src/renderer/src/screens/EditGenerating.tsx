import { Button } from '../components/Button'
import { CancelButton } from '../components/CancelButton'
import { ProgressBar } from '../components/ProgressBar'
import { CheckIcon, Spinner } from '../components/Spinner'
import type { EditEvent } from '../data'

type Step = NonNullable<EditEvent['step']>

type Props = {
  event: EditEvent
  // Which steps this edit has (no pauses step when cutting is off, no music step for No music)
  steps: Step[]
  onCancel: () => void
  onTryAgain: () => void
}

const LABELS: Record<Step, string> = {
  reading: 'Reading your video',
  cutting: 'Cutting the pauses',
  music: 'Getting the music ready',
  'speech-model': 'Getting the speech model ready, one time only',
  subtitles: 'Writing the subtitles',
  saving: 'Editing and saving'
}

// Real progress for "Edit my video": the steps from the main process (main/edit/run.ts) and one bar.
export function EditGenerating({ event, steps, onCancel, onTryAgain }: Props) {
  const percent = Math.round((event.progress ?? 0) * 100)
  const current = event.step ? steps.indexOf(event.step) : 0

  if (event.stage === 'failed') {
    return (
      <div className="mx-auto w-full max-w-[576px] text-center">
        <h1 className="font-display text-[3rem] leading-[1.05] text-navy">That didn't work</h1>
        <p role="alert" className="mt-sm text-[1.1875rem] leading-[1.55] text-navy-body">
          {event.message || "Wrenn couldn't edit this video."} Your video is still where it was.
        </p>
        <div className="mt-xl">
          <Button onClick={onTryAgain}>Try again</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-[576px]">
      <div className="text-center">
        <h1 className="font-display text-[3rem] leading-[1.05] text-navy">Editing your video</h1>
        <p className="mt-sm text-[1.1875rem] leading-[1.55] text-navy-body">
          Longer videos take a few minutes. You can leave Wrenn open and do something else.
        </p>
      </div>

      <div className="mt-xl">
        <ProgressBar className="" percent={percent} label="Editing your video" valueText={`${percent}%`} />
        <p className="mt-sm text-right text-base text-navy-body tabular-nums" aria-hidden>
          {percent}%
        </p>
      </div>

      <p className="sr-only" role="status">
        {LABELS[steps[Math.max(0, current)]]}
      </p>

      <ol className="mt-lg flex flex-col gap-md rounded-lg border-2 border-line bg-card p-lg">
        {steps.map((step, i) => {
          const done = i < current
          const active = i === current
          return (
            <li key={step} className="flex items-center gap-md">
              <span className="flex size-8 shrink-0 items-center justify-center">
                {done ? (
                  <span className="flex size-7 items-center justify-center rounded-full bg-lime text-ink" aria-hidden>
                    <CheckIcon className="size-4" />
                  </span>
                ) : active ? (
                  <Spinner className="size-7" />
                ) : (
                  <span className="size-3 rounded-full bg-line" aria-hidden />
                )}
              </span>
              <span className={`text-lg ${done || active ? 'font-semibold text-navy' : 'text-navy-body'}`}>
                {LABELS[step]}
              </span>
            </li>
          )
        })}
      </ol>

      <div className="mt-xl text-center">
        <CancelButton onConfirm={onCancel} />
      </div>
    </div>
  )
}
