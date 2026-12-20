import { useEffect, useState } from 'react'
import { SUBTITLE_COLORS, type SubtitleSettings } from '../../../shared/subtitles'
import { Toggle } from './Toggle'

type Props = {
  value: SubtitleSettings
  onChange: (value: SubtitleSettings) => void
  // The user's brand color (#rrggbb), offered first when Wrenn knows it
  brandColor?: string
  // Hide the on/off switch (the "Talk + subtitles" template always has subtitles)
  alwaysOn?: boolean
  // A still from the user's video, behind the preview (a plain dark frame without it)
  still?: string
}

// The look, live: the words on a frame of the video, placed where they'll sit
function Preview({ value, still }: { value: SubtitleSettings; still?: string }) {
  const light = isLight(value.color)
  const words =
    value.style === 'box'
      ? { color: value.color, background: light ? '#111111' : '#ffffff' }
      : { color: value.color, WebkitTextStroke: `0.6px ${light ? '#000000' : '#ffffff'}`, paintOrder: 'stroke' }
  return (
    <div aria-hidden className="relative aspect-video w-full overflow-hidden rounded-md border-2 border-line bg-[linear-gradient(160deg,#4a6570,#1c2a31)]">
      {still && <img src={still} alt="" className="absolute inset-0 size-full object-cover" />}
      <span
        className={`absolute inset-x-0 flex justify-center px-md ${value.position === 'middle' ? 'top-[56%]' : 'bottom-[12%]'}`}
      >
        <span className="rounded-[3px] px-1.5 text-[0.9375rem] font-bold leading-snug" style={words}>
          Hi there, welcome back
        </span>
      </span>
    </div>
  )
}

// Two or three options in one pill, like a switch with words. Real radio buttons underneath.
export function Segmented<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  centered = false
}: {
  legend: string
  name: string
  value: T
  options: { id: T; name: string }[]
  onChange: (value: T) => void
  // The legend sits centered over the pill (under a centered video)
  centered?: boolean
}) {
  return (
    <fieldset>
      <legend className={`mb-sm text-[0.9375rem] font-semibold text-navy ${centered ? 'mx-auto text-center' : ''}`}>{legend}</legend>
      <div className="grid auto-cols-fr grid-flow-col gap-xs rounded-pill border-2 border-line bg-card p-1">
        {options.map((o) => (
          <label key={o.id} className="relative cursor-pointer">
            <input
              type="radio"
              name={name}
              value={o.id}
              checked={value === o.id}
              onChange={() => onChange(o.id)}
              className="peer sr-only"
            />
            <span className="flex items-center justify-center rounded-pill px-md py-xs text-[0.9375rem] font-semibold text-navy-body transition-colors duration-150 peer-checked:bg-navy peer-checked:text-cream peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal hover:text-navy peer-checked:hover:text-cream">
              {o.name}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function isLight(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5
}

// Subtitles: on or off, Plain or Box, the color (brand color first) and where they sit.
// One small piece, so it fits the editor's side panel and the template form alike.
export function SubtitleOptions({ value, onChange, brandColor, alwaysOn = false, still }: Props) {
  const [model, setModel] = useState<{ ready: boolean; mb: number } | null>(null)
  useEffect(() => {
    let live = true
    window.api
      .speechModel()
      .then((m) => live && setModel(m))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  const set = (changes: Partial<SubtitleSettings>): void => onChange({ ...value, ...changes })
  const firstTime = model && !model.ready ? `The first time, Wrenn gets its speech model (about ${model.mb} MB). After that it works offline.` : ''
  const colors = [
    ...(brandColor ? [{ name: 'Your brand', color: brandColor.toLowerCase() }] : []),
    ...SUBTITLE_COLORS.filter((c) => c.color !== brandColor?.toLowerCase())
  ]
  const custom = !colors.some((c) => c.color === value.color)

  return (
    <div className="flex flex-col gap-md">
      {alwaysOn ? (
        firstTime && <p className="text-[0.8125rem] font-medium text-navy-body">{firstTime}</p>
      ) : (
        <Toggle
          label="Add subtitles"
          hint={`Wrenn writes down what you say and puts it on the video. ${firstTime}`.trim()}
          checked={value.on}
          onChange={(on) => set({ on })}
        />
      )}

      {(alwaysOn || value.on) && (
        <>
          <Preview value={value} still={still} />

          <Segmented
            legend="Style"
            name="subtitle-style"
            value={value.style}
            onChange={(style) => set({ style })}
            options={[
              { id: 'plain', name: 'Plain' },
              { id: 'box', name: 'Box' }
            ]}
          />

          <fieldset>
            <legend className="mb-sm text-[0.9375rem] font-semibold text-navy">Color</legend>
            <div className="flex flex-wrap items-start gap-md">
              {colors.map((c) => (
                <label key={c.color} className="relative flex cursor-pointer flex-col items-center gap-1" title={c.name}>
                  <input
                    type="radio"
                    name="subtitle-color"
                    value={c.color}
                    checked={value.color === c.color}
                    onChange={() => set({ color: c.color })}
                    className="peer sr-only"
                  />
                  <span className="sr-only">{c.name}</span>
                  <span
                    aria-hidden
                    className="block size-9 rounded-full border-2 border-line outline-offset-2 peer-checked:border-navy peer-checked:outline-2 peer-checked:outline-navy peer-focus-visible:outline-3 peer-focus-visible:outline-teal"
                    style={{ background: c.color }}
                  />
                  <span aria-hidden className="text-[0.8125rem] font-medium text-navy-body">
                    {c.name}
                  </span>
                </label>
              ))}
              <label className="flex cursor-pointer flex-col items-center gap-1 text-[0.8125rem] font-medium text-navy-body">
                <input
                  type="color"
                  value={value.color}
                  onChange={(e) => set({ color: e.target.value })}
                  className={`size-9 cursor-pointer rounded-full border-2 bg-card p-0.5 ${custom ? 'border-navy' : 'border-line'}`}
                />
                Other
              </label>
            </div>
          </fieldset>

          <Segmented
            legend="Where"
            name="subtitle-position"
            value={value.position}
            onChange={(position) => set({ position })}
            options={[
              { id: 'low', name: 'Low' },
              { id: 'middle', name: 'Middle' }
            ]}
          />
        </>
      )}
    </div>
  )
}
