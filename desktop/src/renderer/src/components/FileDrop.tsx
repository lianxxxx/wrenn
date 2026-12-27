import { useEffect, useRef, useState, type DragEvent } from 'react'

type Props = {
  label: string
  hint?: string
  // Same format as a file input, e.g. "image/*" or "video/*"
  accept: string
  multiple?: boolean
  files: File[]
  onFiles: (files: File[]) => void
  // Taller box for the main upload on a screen
  big?: boolean
  // What to suggest when a file type is wrong, e.g. "an MP3 or WAV song"
  typeHint?: string
}

// What "image/*" and "video/*" really mean here: the kinds the main process takes (main/jobs.ts).
// Checked by name, so an iPhone HEIC photo or an AVI is turned down here, not after "Make my video".
const KINDS: Record<string, string[]> = {
  'image/*': ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'],
  'video/*': ['.mp4', '.webm', '.mov']
}

// Does this file match an accept string like "image/*,.mp3"?
function matches(file: File, accept: string): boolean {
  const name = file.name.toLowerCase()
  return accept.split(',').some((rule) => (KINDS[rule.trim()] ?? [rule.trim()]).some((ext) => name.endsWith(ext)))
}

// Drop files on the box, or click Browse. The screen only keeps the picked files:
// the main process copies them into the job folder when the video starts.
export function FileDrop({ label, hint, accept, multiple = false, files, onFiles, big = false, typeHint }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const browseRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  // After an x removes a file, which row gets keyboard focus (null: nothing to move)
  const focusAfterRemove = useRef<number | null>(null)
  const [dragging, setDragging] = useState(false)
  // Shown when a dropped file can't be used, so nothing fails silently
  const [rejected, setRejected] = useState(false)

  function take(list: FileList | null) {
    if (!list || list.length === 0) return
    const picked = Array.from(list).filter((f) => matches(f, accept))
    setRejected(picked.length < list.length)
    if (picked.length === 0) return
    onFiles(multiple ? [...files, ...picked] : picked.slice(0, 1))
  }

  // The x button disappears with its file, so focus moves to the next x (or Browse when the list is empty)
  function removeAt(i: number) {
    focusAfterRemove.current = i
    onFiles(files.filter((_, j) => j !== i))
  }

  useEffect(() => {
    const i = focusAfterRemove.current
    if (i === null) return
    focusAfterRemove.current = null
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('button[data-remove]')
    if (buttons && buttons.length > 0) buttons[Math.min(i, buttons.length - 1)].focus()
    else browseRef.current?.focus()
  }, [files])

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    take(e.dataTransfer.files)
  }

  return (
    <div>
      <div className="mb-sm">
        <div className="text-[0.9375rem] font-semibold text-navy">{label}</div>
        {hint && <div className="text-[0.8125rem] font-medium text-navy-body">{hint}</div>}
      </div>
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        // Only stop the highlight when the pointer really leaves the box, not when it moves over the text inside
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false)
        }}
        onDrop={onDrop}
        className={`flex flex-col items-center justify-center gap-sm rounded-md border-2 border-dashed px-md text-center transition-colors duration-150 ${big ? 'py-2xl' : 'py-lg'} ${dragging ? 'border-teal bg-sky-soft' : 'border-navy/30 bg-card'}`}
      >
        <p className="text-base text-navy-body">
          {multiple ? 'Drop files here, or' : 'Drop a file here, or'}
        </p>
        <button
          ref={browseRef}
          type="button"
          onClick={() => inputRef.current?.click()}
          aria-label={`Browse for ${label.toLowerCase()}`}
          className="press cursor-pointer rounded-pill border-2 border-navy px-[18px] py-[6px] font-display text-lg leading-none text-navy"
        >
          Browse
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          tabIndex={-1}
          className="sr-only"
          aria-hidden
          onChange={(e) => {
            take(e.target.files)
            e.target.value = ''
          }}
        />
      </div>
      {rejected && (
        <p className="mt-sm text-[0.8125rem] font-semibold text-error" role="alert">
          Wrenn can't use that file type yet. Try {typeHint ?? (accept.startsWith('video') ? 'an MP4 or MOV video' : 'a PNG or JPG image')}.
        </p>
      )}
      {files.length > 0 && (
        <div className="mt-sm">
          <ul ref={listRef} className="flex flex-col gap-xs text-[0.8125rem] font-medium text-navy" aria-label={`${label}: chosen files`}>
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-sm">
                {f.type.startsWith('image/') && <Thumb file={f} />}
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <button
                  type="button"
                  data-remove
                  onClick={() => removeAt(i)}
                  aria-label={`Remove ${f.name}`}
                  className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-pill text-navy hover:bg-navy/10 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
          {/* With one file, its x is enough */}
          {files.length > 1 && (
            <button
              type="button"
              onClick={() => {
                // The list goes away, so focus goes back to Browse
                focusAfterRemove.current = 0
                onFiles([])
              }}
              className="mt-xs inline-flex min-h-6 cursor-pointer items-center rounded-sm text-[0.8125rem] font-semibold text-navy underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              Remove all
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// A small preview of a picked image. The browser makes a short-lived link to the file,
// and we hand it back when the file goes away so it doesn't hold on to memory.
function Thumb({ file }: { file: File }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const link = URL.createObjectURL(file)
    setUrl(link)
    return () => URL.revokeObjectURL(link)
  }, [file])
  return (
    <span className="size-10 shrink-0 overflow-hidden rounded-sm border-2 border-line bg-card" aria-hidden>
      {url && <img src={url} alt="" decoding="async" className="size-full object-cover" />}
    </span>
  )
}
