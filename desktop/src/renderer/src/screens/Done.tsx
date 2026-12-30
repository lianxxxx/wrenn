import { useEffect, useRef, useState } from 'react'
import { BlobWord } from '../components/BlobWord'
import { FixThis } from '../components/FixThis'
import { Segmented } from '../components/SubtitleOptions'
import { Button } from '../components/Button'
import { PhoneOverlay } from '../components/PhoneOverlay'
import { PostCaptions } from '../components/PostCaptions'
import { Spinner } from '../components/Spinner'
import type { FixRequest } from '../../../shared/fixes'
import { zoneShapeFor } from '../../../shared/safeZones'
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
  // The name of another video whose edit isn't finished. "Edit this video" asks before replacing it.
  unfinishedEdit?: string
  // Right after an edit: the original video, so one tap shows before and after
  before?: string
  // "Fix this": asks for one change. Rejects with a plain message.
  onFix: (fix: FixRequest) => Promise<void>
  // Every version of this video, oldest first (one, or none, when it was never changed)
  versions: VideoInfo[]
  onOpenVersion: (video: VideoInfo) => void
}

// One finished video: right after it's made, or opened again from Home.
// It plays from the wrenn-media:// address the main process gives each video.
export function Done({ video, isNew, note, onAnother, onHome, onEdit, unfinishedEdit, before, onFix, versions, onOpenVersion }: Props) {
  const [showing, setShowing] = useState<'after' | 'before'>('after')
  const original = showing === 'before' && !!before
  const size = getSize(video.size)
  // Reading the video for the editor takes a second (it makes the look stills too)
  const [opening, setOpening] = useState(false)
  const [editError, setEditError] = useState('')

  // True while asking "that other edit goes away, sure?"
  const [asking, setAsking] = useState(false)
  const editRef = useRef<HTMLButtonElement>(null)
  // After "Keep my edit" or Escape, keyboard focus goes back to the button that asked
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current && !asking) editRef.current?.focus()
    asked.current = asking
  }, [asking])
  // The video file can't be played (moved, deleted, or broken)
  const [cantPlay, setCantPlay] = useState(false)
  // Where the video is, for "Change this scene"
  const [at, setAt] = useState(0)
  const player = useRef<HTMLVideoElement>(null)
  const [duration, setDuration] = useState(0)
  const [folderError, setFolderError] = useState(false)

  async function openFolder(): Promise<void> {
    // openPath gives a reason when it didn't work, or ''
    const problem = await window.api.openOutputFolder().catch(() => 'failed')
    setFolderError(problem !== '')
  }

  async function edit(): Promise<void> {
    setAsking(false)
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
  // Phone view: only for tall videos, where a phone app's buttons and caption sit on top
  const zoneShape = zoneShapeFor(size.width, size.height)
  const [phoneView, setPhoneView] = useState(false)
  // Launch pack: a README loop and share pictures, in a folder next to the video
  const [pack, setPack] = useState<'none' | 'making' | 'ready'>('none')
  const [packError, setPackError] = useState('')
  async function makePack(): Promise<void> {
    if (pack === 'making') return
    setPackError('')
    setPack('making')
    try {
      await window.api.makeLaunchPack(video.fileName)
      setPack('ready')
    } catch (e) {
      setPackError(cleanError(e))
      setPack('none')
    }
  }
  // Opens the pack's folder. Says so if the computer couldn't open it (openPath gives a reason).
  async function openPack(): Promise<void> {
    setPackError('')
    try {
      const problem = await window.api.openLaunchPack(video.fileName)
      if (problem) setPackError(`Couldn't open the folder: ${problem}`)
    } catch (e) {
      setPackError(cleanError(e))
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[896px] items-start gap-xl">
      {/* Product frames keep fixed colors in both themes (DESIGN.md) */}
      {/* The video stays in view while the user scrolls, so they can pick a scene to change */}
      <div className="sticky top-lg flex w-[420px] shrink-0 flex-col items-center gap-sm">
        <div className={`relative ${wide ? 'w-full' : ''}`}>
        <video
          ref={player}
          // A new address for the other video starts it from the top
          key={original ? 'before' : 'after'}
          // #t=1.5 shows a frame from 1.5s before play, so the box isn't blank navy
          src={original ? before : `${video.url}#t=1.5`}
          preload="metadata"
          controls
          onError={() => setCantPlay(true)}
          onLoadedMetadata={(e) => {
            setCantPlay(false)
            setDuration(e.currentTarget.duration)
          }}
          onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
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
        {phoneView && zoneShape && !original && <PhoneOverlay shape={zoneShape} width={size.width} height={size.height} />}
        </div>
        {cantPlay && (
          <p role="alert" className="text-center text-[0.9375rem] font-semibold text-error">
            Wrenn can't play this video. It may have been moved or deleted.
          </p>
        )}
        {zoneShape && !original && (
          // A small pill right under the video, like a player button
          <button
            type="button"
            role="switch"
            aria-checked={phoneView}
            onClick={() => setPhoneView(!phoneView)}
            title="See what a phone app's buttons and caption cover"
            className={`press inline-flex cursor-pointer items-center gap-xs rounded-pill border-2 px-md py-xs text-[0.875rem] font-semibold transition-colors duration-150 ${phoneView ? 'border-navy bg-sky-soft text-navy dark:bg-teal/25' : 'border-line text-navy hover:border-navy'}`}
          >
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="6" y="2" width="12" height="20" rx="3" />
              <path d="M11 18h2" />
            </svg>
            Phone view
          </button>
        )}
        {versions.length > 1 && !before && (
          <Segmented
            legend="Versions"
            centered
            name="versions"
            value={video.id}
            onChange={(id) => onOpenVersion(versions.find((v) => v.id === id)!)}
            options={versions.map((v) => ({ id: v.id, name: String(v.job!.version) }))}
          />
        )}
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
          <Button onClick={openFolder}>Open folder</Button>
          {/* Template videos only: an edited video is already an edit */}
          {video.kind === 'template' && (
            <Button ref={editRef} variant="ghost" onClick={() => (unfinishedEdit ? setAsking(true) : edit())} disabled={opening || asking}>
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
        {asking && (
          <div
            role="group"
            aria-labelledby="replace-edit"
            className="mt-md rounded-lg border-2 border-line bg-card p-lg"
            onKeyDown={(e) => {
              if (e.key === 'Escape') setAsking(false)
            }}
          >
            <p id="replace-edit" className="font-display text-2xl leading-tight text-navy">
              Start a new edit?
            </p>
            <p className="mt-xs text-base text-navy-body [overflow-wrap:anywhere]">
              You're not done editing "{unfinishedEdit}". Its cuts and sounds go away if you edit this video instead.
            </p>
            <div className="mt-md flex flex-wrap gap-md">
              {/* Focus lands on the safe choice, so a stray Enter keeps the edit */}
              <Button autoFocus variant="ghost" onClick={() => setAsking(false)}>
                Keep my edit
              </Button>
              <Button onClick={edit}>Yes, start over</Button>
            </div>
          </div>
        )}
        {folderError && (
          <p role="alert" className="mt-sm text-[0.9375rem] font-semibold text-error">
            Couldn't open the folder. You can find it yourself with the address above.
          </p>
        )}
        {editError && (
          <p role="alert" className="mt-sm text-[0.9375rem] font-semibold text-error">
            {editError}
          </p>
        )}

        {video.kind === 'template' && (
          <FixThis
            video={video.fileName}
            url={video.url}
            shape={`${size.width} / ${size.height}`}
            at={at}
            duration={duration}
            onGoTo={(seconds) => {
              if (!player.current) return
              player.current.pause()
              player.current.currentTime = seconds
            }}
            onFix={onFix}
          />
        )}

        {/* Sharing extras, below the main actions so "Open folder" stays the first thing to press */}
        <section aria-labelledby="share-it" className="mt-xl border-t-2 border-line pt-lg">
          <h2 id="share-it" className="font-display text-[1.5rem] leading-[1.1] text-navy">
            Share it
          </h2>
          <div className="mt-sm">
            <h3 className="text-[0.9375rem] font-semibold text-navy">Launch pack</h3>
            <p className="mt-xs text-[0.9375rem] text-navy-body">A short looping clip and share pictures for your website and launch posts.</p>
            {/* aria-disabled while making (makePack ignores extra clicks), so the button keeps focus */}
            <button
              type="button"
              onClick={pack === 'ready' ? openPack : makePack}
              aria-disabled={pack === 'making' || undefined}
              className={`mt-xs inline-flex min-h-6 cursor-pointer items-center rounded-sm text-[0.9375rem] font-semibold text-navy underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-teal aria-disabled:cursor-not-allowed aria-disabled:opacity-40`}
            >
              {pack === 'ready' ? 'Open launch pack' : pack === 'making' ? 'Making launch pack...' : 'Make launch pack'}
            </button>
            <div aria-live="polite">
              {pack === 'making' && (
                <p className="mt-xs flex items-center gap-sm text-[0.9375rem] text-navy-body">
                  <Spinner className="size-5" />
                  Making your launch pack. This takes a few seconds.
                </p>
              )}
              {pack === 'ready' && <p className="mt-xs text-[0.9375rem] text-navy-body">Saved in a folder next to your video.</p>}
            </div>
            {packError && (
              <p role="alert" className="mt-xs text-[0.9375rem] font-semibold text-error">
                {packError}
              </p>
            )}
          </div>
          {video.caption && <PostCaptions caption={video.caption} />}
        </section>
      </div>
    </div>
  )
}
