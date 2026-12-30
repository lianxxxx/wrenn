import { useState } from 'react'
import { Button } from '../components/Button'
import { CancelButton } from '../components/CancelButton'
import { ProgressBar } from '../components/ProgressBar'
import { CheckIcon, Spinner } from '../components/Spinner'
import { getSize, type JobEvent, type JobPicture } from '../data'
import { steadyProgress, timeLeftText, type ShownProgress } from '../timeLeft'

type Props = {
  // The latest event for this job. Done and cancelled never show here (App moves on).
  event: JobEvent
  // Real frames of the video so far, newest last
  pictures: JobPicture[]
  onCancel: () => void
  onTryAgain: () => void
}

// The template path, driven by real events from the main process.
// The user only waits here: Claude Code runs in the background, no typing.
// One bar for the whole video, with about how long is left (main/eta.ts makes the guess).
//   preparing-files    -> an iPhone recording is made into an MP4 (only when needed: event.preparing)
//   waiting-for-claude -> Claude Code is building the scenes (message says what it's doing)
//   checking-look      -> look check: the AI looks at stills of its video and fixes what looks bad
//                         (only for jobs with the look check on: event.lookCheck)
//   rendering          -> the MP4 is being made (frame / total)
//   recording-voice    -> ElevenLabs reads the AI's voiceover script (only with the AI voice: event.aiVoice)
//   adding-sound       -> music and sound effects are mixed in (message may say e.g. "Making your song")
//   failed             -> a plain message and Try again
export function Generating({ event, pictures, onCancel, onTryAgain }: Props) {
  if (event.stage === 'failed') {
    return (
      <div className="mx-auto w-full max-w-[576px] text-center" role="alert">
        <h1 className="font-display text-[3rem] leading-[1.05] text-navy">That didn't work</h1>
        <p className="mt-sm text-[1.1875rem] leading-[1.55] text-navy-body">
          {event.message || 'Something went wrong while making your video.'}
        </p>
        {!event.fixing && <p className="mt-sm text-base text-navy-body">Your answers and files are still there.</p>}
        <div className="mt-xl">
          <Button onClick={onTryAgain}>{event.fixing ? 'Back to your video' : 'Try again'}</Button>
        </div>
      </div>
    )
  }

  return <Progress event={event} pictures={pictures} onCancel={onCancel} />
}

function Progress({ event, pictures, onCancel }: Pick<Props, 'event' | 'pictures' | 'onCancel'>) {
  // What the bar and the time left show. Only moves forward (see timeLeft.ts).
  // Adjusted while rendering, the React way to follow a changing prop without an extra pass.
  const [shown, setShown] = useState<ShownProgress>({ percent: 0 })
  const next = steadyProgress(shown, event)
  if (next.percent !== shown.percent || next.secondsLeft !== shown.secondsLeft) setShown(next)

  const preparing = event.stage === 'preparing-files'
  const listening = event.stage === 'listening'
  const building = event.stage === 'waiting-for-claude'
  const subtitling = event.stage === 'adding-subtitles'
  const checking = event.stage === 'checking-look'
  const rendering = event.stage === 'rendering'
  const recording = event.stage === 'recording-voice'
  const addingSound = event.stage === 'adding-sound'
  const renderPercent =
    rendering && event.total ? Math.min(100, Math.round(((event.frame ?? 0) / event.total) * 100)) : 0
  const overall = Math.round(next.percent)
  const timeLeft = timeLeftText(next.secondsLeft, overall)
  // Screen readers hear only when the step changes, not the numbers that tick every second
  const stepNow = preparing
    ? 'Getting your files ready'
    : listening
      ? 'Listening to your talk'
      : subtitling
        ? 'Adding the subtitles'
        : building
          ? event.fixing
            ? 'Making your change'
            : 'Building your scenes'
          : checking
            ? 'Checking how it looks'
            : rendering
              ? 'Putting your video together'
              : recording
                ? 'Recording the voice'
                : 'Adding music and sound'

  return (
    <div className="mx-auto w-full max-w-[896px]">
      <div className="text-center">
        <h1 className="font-display text-[3rem] leading-[1.05] text-navy">{event.fixing ? 'Changing your video' : 'Making your video'}</h1>
        <p className="mt-sm text-[1.1875rem] leading-[1.55] text-navy-body">
          You can leave Wrenn open and do something else. We'll let you know when it's ready.
        </p>
      </div>

      <div className="mt-xl flex items-start gap-xl">
      <Pictures pictures={pictures} size={event.size} />
      <div className="min-w-0 flex-1">
        <ProgressBar
          className=""
          percent={overall}
          label="Making your video"
          valueText={`${overall}%, ${timeLeft.toLowerCase()}`}
        />
        <div className="mt-sm flex items-baseline justify-between gap-md text-base">
          <span className="font-semibold text-navy">{timeLeft}</span>
          <span className="text-navy-body tabular-nums" aria-hidden>
            {overall}%
          </span>
        </div>

      <p className="sr-only" role="status">
        {stepNow}
      </p>

      <div className="mt-lg rounded-lg border-2 border-line bg-card p-lg">
        {event.preparing && (
          <>
            <Step
              active={preparing}
              done={!preparing}
              title="Getting your files ready"
              text={preparing ? `${event.message || 'Converting your recording'}...` : 'Done'}
            />
            <div className="my-md border-t-2 border-line" />
          </>
        )}
        {event.talk && (
          <>
            <Step
              active={listening}
              done={!listening && !preparing}
              title="Listening to your talk"
              text={listening ? `${event.message || 'Writing down what you say'}...` : preparing ? 'Up next' : 'Done'}
            />
            <div className="my-md border-t-2 border-line" />
          </>
        )}
        <Step
          active={building}
          done={!building && !listening && !preparing}
          title={event.fixing ? 'Making your change' : 'Building your scenes'}
          text={building ? `${event.message || 'Getting started'}...` : listening || preparing ? 'Up next' : 'Done'}
        />
        {event.lookCheck && (
          <>
            <div className="my-md border-t-2 border-line" />
            <Step
              active={checking}
              done={rendering || subtitling || recording || addingSound}
              title="Checking how it looks"
              text={checking ? 'Looking at pictures of your video...' : rendering || subtitling || recording || addingSound ? 'Done' : 'Up next'}
            />
          </>
        )}
        <div className="my-md border-t-2 border-line" />
        <Step
          active={rendering}
          done={subtitling || recording || addingSound}
          title="Putting your video together"
          text={rendering ? `${renderPercent}% of the frames done` : subtitling || recording || addingSound ? 'Done' : 'Up next'}
        />
        {event.talk && (
          <>
            <div className="my-md border-t-2 border-line" />
            <Step
              active={subtitling}
              done={recording || addingSound}
              title="Adding the subtitles"
              text={subtitling ? 'Putting them on your video...' : recording || addingSound ? 'Done' : 'Up next'}
            />
          </>
        )}
        {event.aiVoice && (
          <>
            <div className="my-md border-t-2 border-line" />
            <Step
              active={recording}
              done={addingSound || (subtitling && !!event.voiceSubtitles)}
              title="Recording the voice"
              text={recording ? 'ElevenLabs is reading your script...' : addingSound || (subtitling && event.voiceSubtitles) ? 'Done' : 'Up next'}
            />
          </>
        )}
        {event.voiceSubtitles && (
          <>
            <div className="my-md border-t-2 border-line" />
            <Step
              active={subtitling}
              done={addingSound}
              title="Adding the subtitles"
              text={subtitling ? `${event.message || 'Writing down the voiceover'}...` : addingSound ? 'Done' : 'Up next'}
            />
          </>
        )}
        <div className="my-md border-t-2 border-line" />
        <Step
          active={addingSound}
          done={false}
          title="Adding music and sound"
          text={addingSound ? `${event.message || 'Mixing it in'}...` : 'Up next'}
        />
      </div>
      </div>
      </div>

      <div className="mt-xl text-center">
        <CancelButton onConfirm={onCancel} />
      </div>
    </div>
  )
}

// The newest frame big, the ones before it small. The space is there from the start, so nothing jumps.
function Pictures({ pictures, size }: { pictures: JobPicture[]; size?: JobEvent['size'] }) {
  const { width, height } = getSize(size ?? 'reels')
  const newest = pictures.at(-1)
  const shape = { aspectRatio: `${width} / ${height}` }
  return (
    <section aria-label="Pictures of your video" className={`shrink-0 ${width > height ? 'w-[400px]' : 'w-[264px]'}`}>
      {newest ? (
        <img key={newest.src} src={newest.src} style={shape} alt={`Your video at ${secondsText(newest.seconds)}`} className="picture-in w-full rounded-lg border-2 border-line object-cover" />
      ) : (
        <div style={shape} className="flex w-full items-center justify-center rounded-lg border-2 border-dashed border-navy/25 p-lg text-center text-base text-navy-body">
          Pictures of your video show up here while it&apos;s made.
        </div>
      )}
      {pictures.length > 1 && (
        <div className="mt-sm grid grid-cols-5 gap-xs">
          {pictures.slice(0, -1).map((picture) => (
            <img key={picture.src} src={picture.src} style={shape} alt={`Your video at ${secondsText(picture.seconds)}`} className="w-full rounded-sm border-2 border-line object-cover" />
          ))}
        </div>
      )}
    </section>
  )
}

const secondsText = (seconds: number): string => `${Math.round(seconds)} ${Math.round(seconds) === 1 ? 'second' : 'seconds'}`

// One line of progress: a spinner while it runs, a check when it's done, a dot while it waits
function Step({ active, done, title, text }: { active: boolean; done: boolean; title: string; text: string }) {
  return (
    <div className="flex items-center gap-md">
      <span className="flex size-10 shrink-0 items-center justify-center">
        {active ? (
          <Spinner className="size-8" />
        ) : done ? (
          <span className="flex size-8 items-center justify-center rounded-full bg-lime text-ink" aria-hidden>
            <CheckIcon className="size-5" />
          </span>
        ) : (
          <span className="size-3 rounded-full bg-line" aria-hidden />
        )}
      </span>
      <div>
        <p className={`font-display text-2xl leading-tight ${active || done ? 'text-navy' : 'text-navy-body'}`}>{title}</p>
        <p className="text-base text-navy-body">{text}</p>
      </div>
    </div>
  )
}
