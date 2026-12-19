import type { ReactNode } from 'react'
import { CheckIcon } from './Spinner'

export type Choice<T extends string> = {
  id: T
  name: string
  hint?: string
  // Optional little picture above the name, e.g. a size shape
  visual?: ReactNode
  // Shown greyed out and can't be picked (for example "Free", coming later)
  disabled?: boolean
}

type Props<T extends string> = {
  legend: string
  name: string
  options: Choice<T>[]
  value: T
  onChange: (value: T) => void
  // Tailwind grid columns class, e.g. "grid-cols-4"
  columns?: string
  // Keep the legend for screen readers only (when a heading right above says the same)
  hideLegend?: boolean
}

// A row of pick-one cards. Under the hood it's normal radio buttons,
// so arrow keys and screen readers work like any other form.
export function ChoiceGroup<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  columns = 'grid-cols-3',
  hideLegend = false
}: Props<T>) {
  return (
    <fieldset>
      <legend className={hideLegend ? 'sr-only' : 'mb-sm text-[0.9375rem] font-semibold text-navy'}>{legend}</legend>
      <div className={`grid gap-md ${columns}`}>
        {options.map((option) => (
          <label key={option.id} className={`relative ${option.disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
            <input
              type="radio"
              name={name}
              value={option.id}
              checked={value === option.id}
              disabled={option.disabled}
              onChange={() => onChange(option.id)}
              className="peer sr-only"
            />
            <span
              className={`relative flex h-full flex-col items-center justify-center gap-sm rounded-md border-2 border-line bg-card px-md py-md text-center transition-colors duration-150 peer-checked:border-navy peer-checked:bg-sky-soft dark:peer-checked:bg-teal/25 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal ${option.disabled ? 'border-dashed' : value === option.id ? '' : 'hover:border-navy/25'}`}
            >
              {/* Check badge on the picked card, so "picked" doesn't rely on color alone */}
              {value === option.id && (
                <span
                  className="absolute top-sm right-sm flex size-6 items-center justify-center rounded-full bg-lime text-ink"
                  aria-hidden
                >
                  <CheckIcon className="size-4" />
                </span>
              )}
              {option.visual}
              <span className="font-display text-xl leading-none text-navy">{option.name}</span>
              {option.hint && (
                <span className="text-[0.8125rem] font-medium text-navy-body">{option.hint}</span>
              )}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
