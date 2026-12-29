import { useState } from 'react'
import type { AiId } from '../../../preload'
import { MODELS } from '../../../shared/models'
import { ModelRow } from './ModelRow'

// The models for the picked AI, one per row. The best one says "Best videos".
export function ModelPicker({ ai, model, onChange }: { ai: AiId; model: string; onChange: (model: string) => Promise<void> }) {
  // Shown when saving the pick fails, so it doesn't just snap back without a word
  const [error, setError] = useState(false)
  return (
    <fieldset aria-describedby="model-hint">
      <legend className="mb-sm text-[0.9375rem] font-semibold text-navy">Model</legend>
      <div className="flex flex-col gap-sm">
        {MODELS[ai].map((option) => (
          <ModelRow
            key={option.id}
            id={option.id}
            label={option.label}
            best={option.best}
            checked={model === option.id}
            onPick={() => {
              setError(false)
              void onChange(option.id).catch(() => setError(true))
            }}
          />
        ))}
      </div>
      <p id="model-hint" className="mt-xs text-[0.8125rem] font-medium text-navy-body">
        {ai === 'claude'
          ? "Opus makes the best videos but uses more of your plan. Sonnet uses less. If your plan doesn't have Opus, Wrenn uses Sonnet."
          : "Better models make better videos but use up your plan's limit faster."}
      </p>
      {error && (
        <p role="alert" className="mt-xs text-[0.8125rem] font-semibold text-error">
          Couldn't save. Try again.
        </p>
      )}
    </fieldset>
  )
}
