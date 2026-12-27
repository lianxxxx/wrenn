import { useEffect, useState } from 'react'
import type { FreeModel, FreeProvider } from '../../../preload'
import { ModelRow } from './ModelRow'

// How many free models show before "Show all" (Pick for me counts as one)
const SHORT_LIST = 6

// The free models. OpenRouter's come from its own list (they change often): "Pick for me" uses
// the best one it has. Gemini has one: its newest free Flash model, picked by Wrenn.
export function FreeModelPicker({
  provider,
  model,
  onChange
}: {
  provider: FreeProvider
  model: string
  onChange: (model: string) => Promise<void>
}) {
  // null while loading
  const [models, setModels] = useState<FreeModel[] | null>(null)
  const [error, setError] = useState(false)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    let alive = true
    window.api
      .freeModels(provider)
      .catch((): FreeModel[] => [])
      .then((list) => {
        if (alive) setModels(list)
      })
    return () => {
      alive = false
    }
  }, [provider])

  if (provider === 'gemini') {
    return (
      <div>
        <div className="text-[0.9375rem] font-semibold text-navy">Model</div>
        <p className="mt-xs text-[0.9375rem] text-navy-body">
          Wrenn uses Google's newest free Flash model. The look check works with it.
        </p>
      </div>
    )
  }

  const all: { id: string; label: string; best?: boolean; images?: boolean }[] = [
    { id: '', label: 'Pick for me' },
    ...(models ?? [])
  ]
  // A long list of free models would fill the page: show the first few, plus the picked one
  const options = showAll ? all : all.filter((option, i) => i < SHORT_LIST || option.id === model)
  return (
    <fieldset aria-describedby="free-model-hint">
      <legend className="mb-sm text-[0.9375rem] font-semibold text-navy">Model</legend>
      <div className="flex flex-col gap-sm">
        {options.map((option) => (
          <ModelRow
            key={option.id || 'auto'}
            id={option.id}
            label={option.label}
            best={option.best}
            checked={model === option.id}
            onPick={() => {
              setError(false)
              void onChange(option.id).catch(() => setError(true))
            }}
          >
            {option.images && (
              <span className="rounded-pill border-2 border-line px-sm text-[0.8125rem] font-semibold text-navy-body">
                Sees pictures
              </span>
            )}
          </ModelRow>
        ))}
      </div>
      {all.length > SHORT_LIST && (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll(!showAll)}
          className="mt-sm cursor-pointer text-[0.9375rem] font-semibold text-navy underline underline-offset-4 hover:text-teal"
        >
          {showAll ? 'Show fewer' : `Show all ${all.length - 1} free models`}
        </button>
      )}
      <p id="free-model-hint" className="mt-xs text-[0.8125rem] font-medium text-navy-body" aria-live="polite">
        {models === null
          ? 'Loading the free models...'
          : models.length === 0
            ? "Couldn't load the free models right now. Wrenn picks one for you."
            : 'The look check only runs with models that can see pictures.'}
      </p>
      {error && (
        <p role="alert" className="mt-xs text-[0.8125rem] font-semibold text-error">
          Couldn't save. Try again.
        </p>
      )}
    </fieldset>
  )
}
