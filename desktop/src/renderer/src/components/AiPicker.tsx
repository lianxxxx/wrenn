import type { AiId } from '../../../preload'
import { AI_COPY } from '../aiCopy'

type Props = {
  onPick: (ai: AiId) => void
}

// The first step of setup: "Claude, ChatGPT or Free?" as three big cards. Clicking one picks it
// and moves on, so these are buttons (not radios: arrow keys on radios would pick by accident).
export function AiPicker({ onPick }: Props) {
  const card =
    'flex h-full cursor-pointer flex-col items-center justify-center gap-sm rounded-md border-2 border-line bg-card px-md py-lg text-center transition-colors duration-150 hover:border-navy hover:bg-sky-soft focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-teal dark:hover:bg-teal/25'
  const choices: { id: AiId; hint: string }[] = [
    { id: 'claude', hint: 'Use your Claude plan' },
    { id: 'codex', hint: 'Use your ChatGPT plan' },
    { id: 'free', hint: 'No plan needed, just a free key' }
  ]

  return (
    <div role="group" aria-labelledby="ai-picker-title">
      <h2 id="ai-picker-title" tabIndex={-1} className="outline-none font-display text-2xl leading-tight text-navy">
        Claude, ChatGPT or Free?
      </h2>
      <p className="mt-xs text-base text-navy-body">
        Pick the one you already pay for, or start free. You can switch later in Settings.
      </p>
      <div className="mt-lg grid grid-cols-3 gap-md">
        {choices.map((choice) => (
          <button key={choice.id} type="button" onClick={() => onPick(choice.id)} className={card}>
            <span className="font-display text-xl leading-none text-navy">{AI_COPY[choice.id].name}</span>
            <span className="text-[0.8125rem] font-medium text-navy-body">{choice.hint}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
