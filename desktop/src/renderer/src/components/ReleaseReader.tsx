import { useState } from 'react'
import { Button } from './Button'
import { Spinner } from './Spinner'
import { TextField } from './TextField'
import { cleanError, type ReleaseInfo } from '../data'
import { MAX_SITE_URL } from '../../../shared/limits'

type Props = {
  url: string
  onUrl: (url: string) => void
  // What the last read found, if anything
  release?: ReleaseInfo
  onRelease: (release: ReleaseInfo) => void
  onClear: () => void
}

// "GitHub release": paste a release or repo link, and the video becomes "What's new in v1.2".
// Wrenn reads the notes from GitHub's public API (main/githubRelease.ts).
export function ReleaseReader({ url, onUrl, release, onRelease, onClear }: Props) {
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')

  async function read() {
    if (reading || url.trim() === '') return
    setReading(true)
    setError('')
    try {
      onRelease(await window.api.readRelease(url.trim()))
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setReading(false)
    }
  }

  return (
    <div>
      <TextField
        label="GitHub release (optional)"
        hint="Made an update? Paste a release or repo link from a public GitHub repo, and the video shows what's new."
        placeholder="e.g. https://github.com/you/app/releases/tag/v1.2"
        type="url"
        inputMode="url"
        maxLength={MAX_SITE_URL}
        value={url}
        readOnly={reading}
        aria-busy={reading}
        onChange={(e) => onUrl(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            void read()
          }
        }}
      />
      <Button
        variant="ghost"
        className="mt-sm aria-disabled:cursor-not-allowed aria-disabled:opacity-40"
        onClick={read}
        aria-disabled={reading || undefined}
        disabled={!reading && url.trim() === ''}
      >
        {reading ? 'Reading...' : 'Read release'}
      </Button>

      <div aria-live="polite">
        {reading && (
          <p className="mt-sm flex items-center gap-sm text-[0.9375rem] text-navy-body">
            <Spinner className="size-5" />
            Reading the release notes.
          </p>
        )}
      </div>
      {error && !reading && (
        <p className="mt-sm text-[0.8125rem] font-semibold text-error" role="alert">
          {error}
        </p>
      )}

      {release && !reading && (
        <section aria-label="From your release" className="mt-md rounded-sm border-2 border-line bg-card px-md py-sm">
          <p className="text-[0.8125rem] font-semibold text-navy">
            What's new in {release.version}
            {release.name && release.name !== release.version ? ` (${release.name})` : ''}
          </p>
          {release.changes.length > 0 ? (
            <ul className="mt-xs list-disc pl-lg text-[0.8125rem] font-medium text-navy-body">
              {release.changes.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-xs text-[0.8125rem] font-medium text-navy-body">No notes found in this release.</p>
          )}
          <button
            type="button"
            onClick={onClear}
            className="mt-xs inline-flex min-h-6 cursor-pointer items-center rounded-sm text-[0.8125rem] font-semibold text-navy underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            Don't use this release
          </button>
        </section>
      )}
    </div>
  )
}
