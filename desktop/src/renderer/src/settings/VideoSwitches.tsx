import { useState } from 'react'
import { Toggle } from '../components/Toggle'

type Props = {
  // Three ideas first: pick one of 3 before the video is made
  ideasFirst: boolean
  onChangeIdeasFirst: (ideasFirst: boolean) => Promise<void>
  // Look check: the AI looks at stills of its video and fixes what looks bad. Saves right away.
  lookCheck: boolean
  onChangeLookCheck: (lookCheck: boolean) => Promise<void>
  watermark: boolean
  onChangeWatermark: (watermark: boolean) => Promise<void>
}

// The switches as one group, like the ones on Edit my video
export function VideoSwitches({ ideasFirst, onChangeIdeasFirst, lookCheck, onChangeLookCheck, watermark, onChangeWatermark }: Props) {
  const [ideasError, setIdeasError] = useState(false)
  const [lookError, setLookError] = useState(false)
  const [markError, setMarkError] = useState(false)
  return (
    <div>
      <div className="divide-y-2 divide-line">
        <Toggle
          label="Show me 3 ideas first"
          hint="You see one real frame of 3 different videos and pick one. Turn it off to go straight to the video. Claude and ChatGPT only."
          checked={ideasFirst}
          onChange={(next) => {
            setIdeasError(false)
            void onChangeIdeasFirst(next).catch(() => setIdeasError(true))
          }}
        />
        <Toggle
          label="Check the look before rendering"
          hint="The AI looks at pictures of its own video, up to 3 times, and fixes what looks off. Turn it off for faster videos that use less of your plan."
          checked={lookCheck}
          onChange={(next) => {
            setLookError(false)
            void onChangeLookCheck(next).catch(() => setLookError(true))
          }}
        />
        <Toggle
          label="Show the Wrenn watermark"
          hint="A small Wrenn watermark on the last second of your videos. It helps other people find Wrenn."
          checked={watermark}
          onChange={(next) => {
            setMarkError(false)
            void onChangeWatermark(next).catch(() => setMarkError(true))
          }}
        />
      </div>
      {(ideasError || lookError || markError) && (
        <p role="alert" className="text-[0.8125rem] font-semibold text-error">
          Couldn't save. Try again.
        </p>
      )}
    </div>
  )
}
