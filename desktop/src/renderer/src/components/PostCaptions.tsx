import { useEffect, useRef, useState } from 'react'
import { Segmented } from './SubtitleOptions'
import { CAPTION_PLATFORMS, captionText, type CaptionPlatform, type PostCaption } from '../../../shared/caption'

type Props = { caption: PostCaption }

// The text to post with the video, one app at a time, with Copy buttons.
// The AI wrote it in the same run as the video (main/caption.ts checked it).
export function PostCaptions({ caption }: Props) {
  const platforms = CAPTION_PLATFORMS.filter((p) => caption[p.id])
  const [app, setApp] = useState<CaptionPlatform>(platforms[0]?.id ?? 'tiktok')
  // Which button just copied (it says "Copied" for a moment), or why copying didn't work
  const [copied, setCopied] = useState('')
  const [copyError, setCopyError] = useState('')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const post = caption[app]
  if (!post) return null
  const name = CAPTION_PLATFORMS.find((p) => p.id === app)!.name

  async function copy(what: string, text: string): Promise<void> {
    window.clearTimeout(timer.current)
    setCopyError('')
    try {
      await window.api.copyText(text)
      setCopied(what)
      timer.current = window.setTimeout(() => setCopied(''), 1800)
    } catch {
      setCopied('')
      setCopyError("Couldn't copy. Select the text and copy it yourself.")
    }
  }

  const copyButton = (what: string, label: string, text: string) => (
    <button
      type="button"
      onClick={() => copy(what, text)}
      aria-label={copied === what ? `Copied ${name} ${label}` : `Copy ${name} ${label}`}
      className="press shrink-0 cursor-pointer rounded-pill border-2 border-navy px-md py-xs text-[0.8125rem] font-semibold text-navy transition-colors duration-150 hover:bg-sky-soft dark:hover:bg-teal/25"
    >
      {copied === what ? 'Copied' : 'Copy'}
    </button>
  )

  return (
    <section aria-label="Post captions" className="mt-lg">
      <h3 className="text-[0.9375rem] font-semibold text-navy">Text to post with it</h3>
      {platforms.length > 1 && (
        <div className="mt-sm">
          <Segmented
            legend="App"
            name="caption-app"
            value={app}
            onChange={(next) => {
              setApp(next)
              setCopied('')
              setCopyError('')
            }}
            options={platforms}
          />
        </div>
      )}
      <div className="mt-sm flex flex-col gap-sm">
        <div className="flex items-start gap-md rounded-sm bg-sky-soft px-md py-sm">
          <p className="min-w-0 flex-1 text-[0.9375rem] leading-[1.5] whitespace-pre-wrap text-navy [overflow-wrap:anywhere]">{captionText(post)}</p>
          {copyButton('caption', 'caption', captionText(post))}
        </div>
        {post.firstComment && (
          <div className="flex items-start gap-md rounded-sm bg-sky-soft px-md py-sm">
            <p className="min-w-0 flex-1 text-[0.9375rem] leading-[1.5] whitespace-pre-wrap text-navy [overflow-wrap:anywhere]">
              <span className="font-semibold">First comment: </span>
              {post.firstComment}
            </p>
            {copyButton('comment', 'first comment', post.firstComment)}
          </div>
        )}
      </div>
      {copyError && (
        <p role="alert" className="mt-xs text-[0.9375rem] font-semibold text-error">
          {copyError}
        </p>
      )}
    </section>
  )
}
