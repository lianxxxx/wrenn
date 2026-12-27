import type { ReactNode } from 'react'

// One model in the list: a radio button in a row, with its badges after the name.
export function ModelRow({ id, label, best, checked, onPick, children }: { id: string; label: string; best?: boolean; checked: boolean; onPick: () => void; children?: ReactNode }) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-md rounded-sm border-2 px-md py-[10px] transition-colors duration-150 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal ${checked ? 'border-navy bg-sky-soft dark:bg-teal/25' : 'border-line bg-card hover:border-navy/25'}`}
    >
      <input type="radio" name="model" value={id} checked={checked} onChange={onPick} className="size-4 accent-navy focus-visible:outline-none" />
      <span className="flex flex-1 flex-wrap items-center gap-sm text-navy">
        <span className="font-semibold">{label}</span>
        {best && (
          <span className="rounded-pill border-2 border-ink bg-lemon px-sm text-[0.8125rem] font-semibold text-ink">
            Best videos
          </span>
        )}
        {children}
      </span>
    </label>
  )
}
