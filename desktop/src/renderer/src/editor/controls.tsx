// Small controls the editor's side panel and tools share.

import { useRef, type ReactNode } from 'react'

// Small pill buttons for the bar under the preview and the side panel. The shape is shared,
// each look sets its own border and text color once (so a button never gets two of them).
const TOOL_SHAPE =
  'press inline-flex cursor-pointer items-center gap-xs rounded-pill border-2 px-md py-xs text-[0.9375rem] font-semibold disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:cursor-not-allowed aria-disabled:opacity-40'
// Outline: most buttons
export const TOOL = `${TOOL_SHAPE} border-navy text-navy`
// Red: Stop while recording
export const TOOL_RECORDING = `${TOOL_SHAPE} border-red bg-red text-white`

// A heading and its controls inside a side panel tab
export function SubSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-sm border-t-2 border-line pt-md first:border-t-0 first:pt-0">
      <h3 className="text-[0.9375rem] font-semibold text-navy">{title}</h3>
      {children}
    </section>
  )
}

// A short pick-one list: one row per choice, the name and its hint on one line
export function CompactChoice<T extends string>({
  legend,
  name,
  value,
  options,
  onChange
}: {
  legend: string
  name: string
  value: T
  options: { id: T; name: string; hint?: string }[]
  onChange: (value: T) => void
}) {
  return (
    <fieldset className="flex flex-col gap-xs">
      <legend className="sr-only">{legend}</legend>
      {options.map((o) => (
        <label key={o.id} className="relative cursor-pointer">
          <input type="radio" name={name} value={o.id} checked={value === o.id} onChange={() => onChange(o.id)} className="peer sr-only" />
          <span className="flex items-center gap-sm rounded-md border-2 border-line px-sm py-xs transition-colors duration-150 hover:border-navy/25 peer-checked:border-navy peer-checked:bg-sky-soft peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal dark:peer-checked:bg-teal/25">
            <span aria-hidden className={`flex size-4 shrink-0 items-center justify-center rounded-full border-2 ${value === o.id ? 'border-navy' : 'border-line'}`}>
              {value === o.id && <span className="size-2 rounded-full bg-navy" />}
            </span>
            <span className="text-[0.9375rem] font-semibold text-navy">{o.name}</span>
            {o.hint && <span className="ml-auto truncate text-[0.8125rem] text-navy-body">{o.hint}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  )
}

// A volume slider, 0 to 100%
export function Volume({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const percent = Math.round(value * 100)
  return (
    <label className="flex flex-col gap-xs">
      <span className="flex justify-between text-[0.9375rem] font-semibold text-navy">
        {label}
        <span className="font-medium text-navy-body tabular-nums">{percent}%</span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={percent}
        aria-valuetext={`${percent}%`}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="w-full accent-teal"
      />
    </label>
  )
}

// A hidden file input opened by a button
export function FileButton({ label, accept, onFile, disabled }: { label: string; accept: string; onFile: (f: File) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className={TOOL} onClick={() => input.current?.click()} disabled={disabled}>
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        aria-label={label}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onFile(file)
        }}
      />
    </>
  )
}

export const selectClass =
  'w-full rounded-sm border-2 border-line bg-card px-sm py-xs text-base text-navy outline-none focus:border-teal'
