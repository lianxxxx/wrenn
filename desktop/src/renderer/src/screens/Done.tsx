import { useState } from 'react'
import { BlobWord } from '../components/BlobWord'
import { Segmented } from '../components/SubtitleOptions'
import { Button } from '../components/Button'
import { cleanError, getSize, videoTitle, type VideoInfo } from '../data'

type Props = {
  video: VideoInfo
  // True right after making it, false when opened again from "Your videos"
  isNew: boolean
  // Said when the sound didn't go as picked (for example ElevenLabs didn't work)
  note?: string
  onAnother: () => void
  onHome: () => void
  // Opens this video in the editor (template videos only). Rejects with a plain message.
  onEdit: () => Promise<void>
  // Right after an edit: the original video, so one tap shows before and after
  before?: string
}

// One finished video: right after it's made, or opened again from Home.
// It plays from the wrenn-media:// address the main process gives each video.
export function Done({ video, isNew, note, onAnother, onHome, onEdit, before }: Props) {
  const [showing, setShowing] = useState<'after' | 'before'>('after')
  const original = showing === 'before' && !!before
  const size = getSize(video.size)
  // Reading the video for the editor takes a second (it makes the look stills too)
  const [opening, setOpening] = useState(false)
  const [editError, setEditError] = useState('')

  async function edit(): Promise<void> {
    setEditError('')
    setOpening(true)
    try {
      await onEdit()
    } catch (e) {
      setEditError(cleanError(e))
      setOpening(false)
    }
  }
  const wide = size.width > size.height

  return (
    <div className="mx-auto flex w-full max-w-[896px] items-center gap-xl">
      {/* Product frames keep fixed colors in both themes (DESIGN.md) */}
      <div className="flex w-[420px] shrink-0 flex-col items-center gap-sm">
        <video
          // A new address for the other video starts it from the top
          key={original ? 'before' : 'after'}
          // #t=1.5 shows a frame from 1.5s before play, so the box isn't blank navy
          src={original ? before : `${video.url}#t=1.5`}
          preload="metadata"
          controls
          playsInline
          // The original can be another shape: shown whole, not cropped
          className={`rounded-md border-2 border-[#023047] bg-[#023047] ${original ? 'object-contain' : 'object-cover'}`}
          // Wide videos fill the width, tall and square ones fill the height
          style={{
            aspectRatio: `${size.width} / ${size.height}`,
            width: wide ? '100%' : 'auto',
            height: wide ? 'auto' : '440px'
          }}
          aria-label={original ? 'The original video' : `Your video, ${size.name} ${size.ratio}`}
        />
        {before && (
          <Segmented
            legend="Before and after"
            centered
            name="before-after"
            value={showing}
            onChange={setShowing}
            options={[
              { id: 'after', name: 'Your edit' },
              { id: 'before', name: 'Original' }
            ]}
          />
        )}
      </div>

      <div>
        {isNew ? (
          <h1 className="font-display text-[3rem] leading-[1.05] text-navy">
            Your video is <BlobWord word="ready" bg="bg-red" seed={1} />
          </h1>
        ) : (
          <h1 className="font-display text-[3rem] leading-[1.05] text-navy">{videoTitle(video)}</h1>
        )}
        {note && <p className="mt-md rounded-sm bg-lemon/40 px-md py-sm text-base text-navy">{note}</p>}
        <p className="mt-md text-[1.1875rem] leading-[1.55] text-navy-body">Saved to</p>
        <p className="mt-xs rounded-sm [overflow-wrap:anywhere] bg-sky-soft px-md py-sm font-semibold text-navy">
          {video.filePath}
        </p>
        <div className="mt-xl flex flex-wrap gap-md">
          <Button onClick={() => window.api.openOutputFolder()}>Open folder</Button>
          {/* Template videos only: an edited video is already an edit */}
          {video.kind === 'template' && (
            <Button variant="ghost" onClick={edit} disabled={opening}>
              {opening ? 'Opening...' : 'Edit this video'}
            </Button>
          )}
          {isNew ? (
            <Button variant="ghost" onClick={onAnother}>
              Make another
            </Button>
          ) : (
            <Button variant="ghost" onClick={onHome}>
              Back to my videos
            </Button>
          )}
        </div>
        {editError && (
          <p role="alert" className="mt-sm text-[0.9375rem] font-semibold text-error">
            {editError}
          </p>
        )}
      </div>
    </div>
  )
}
