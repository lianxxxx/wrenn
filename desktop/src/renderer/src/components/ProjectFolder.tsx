import { useState } from 'react'
import { Button } from './Button'
import { Spinner } from './Spinner'
import { cleanError, type PickedProject } from '../data'

type Props = {
  // Who gets the files: "Claude", "ChatGPT", or the free AI's service
  aiName: string
  project?: PickedProject
  onPick: (project: PickedProject) => void
  onClear: () => void
}

const KINDS: [keyof PickedProject['kinds'], string, string][] = [
  ['code', 'page file', 'page files'],
  ['styles', 'style file', 'style files'],
  ['images', 'picture', 'pictures'],
  ['fonts', 'font', 'fonts'],
  ['readme', 'README', 'READMEs']
]

// "Your project folder": Wrenn copies the files that show what the app looks like
// (main/projectFolder.ts), and says what goes to the AI before anything is sent.
export function ProjectFolder({ aiName, project, onPick, onClear }: Props) {
  const [looking, setLooking] = useState(false)
  const [error, setError] = useState('')

  async function pick() {
    if (looking) return
    setLooking(true)
    setError('')
    try {
      const found = await window.api.pickProject()
      if (found) onPick(found)
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setLooking(false)
    }
  }

  return (
    <section aria-labelledby="project-folder-title">
      <h2 id="project-folder-title" className="text-[0.9375rem] font-semibold text-navy">
        Your project folder (optional)
      </h2>
      <p className="mt-xs text-[0.8125rem] font-medium text-navy-body">
        Built the app yourself? Pick its folder, and the video can rebuild your real screens and make them move.
      </p>
      <Button
        variant="ghost"
        className="mt-sm aria-disabled:cursor-not-allowed aria-disabled:opacity-40"
        onClick={pick}
        aria-disabled={looking || undefined}
      >
        {project ? 'Pick another folder' : 'Pick a folder'}
      </Button>
      <div aria-live="polite">
        {looking && (
          <p className="mt-sm flex items-center gap-sm text-[0.9375rem] text-navy-body">
            <Spinner className="size-5" />
            Waiting for your folder.
          </p>
        )}
      </div>
      {error && !looking && (
        <p className="mt-sm text-[0.8125rem] font-semibold text-error" role="alert">
          {error}
        </p>
      )}
      {project && !looking && (
        <section aria-label="From your project" className="mt-md rounded-sm border-2 border-line bg-card px-md py-sm">
          <p className="text-[0.8125rem] font-semibold text-navy">
            {project.count} {project.count === 1 ? 'file' : 'files'} from {project.name} will go to {aiName}
          </p>
          <ul className="mt-xs list-disc pl-lg text-[0.8125rem] font-medium text-navy-body">
            {KINDS.filter(([kind]) => project.kinds[kind] > 0).map(([kind, one, many]) => (
              <li key={kind}>
                {project.kinds[kind]} {project.kinds[kind] === 1 ? one : many}
              </li>
            ))}
          </ul>
          <p className="mt-xs text-[0.8125rem] font-medium text-navy-body">
            They're sent when you make the video, so {aiName} can see how your app looks. Your folder is never changed.
            Wrenn leaves out the passwords, keys and databases it can spot, but it can't catch everything. Don't pick a
            folder with private information in it.
            {project.leftOut > 0 &&
              ` It left out ${project.leftOut} ${project.leftOut === 1 ? 'file' : 'files'} that may hold a password or key.`}
          </p>
          <button
            type="button"
            onClick={onClear}
            className="mt-xs inline-flex min-h-6 cursor-pointer items-center rounded-sm text-[0.8125rem] font-semibold text-navy underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            Don't use this folder
          </button>
        </section>
      )}
    </section>
  )
}
