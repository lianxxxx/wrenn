import { useEffect, useState } from 'react'
import { SUBTITLE_COLORS, type SubtitleSettings } from '../../../shared/subtitles'
import { ChoiceGroup } from './ChoiceGroup'
import { Toggle } from './Toggle'

type Props = {
  value: SubtitleSettings
  onChange: (value: SubtitleSettings) => void
  // The user's brand color (#rrggbb), offered first when Wrenn knows it
  brandColor?: string
  // Hide the on/off switch (the "Talk + subtitles" template always has subtitles)
  alwaysOn?: boolean
}

// A small sample of the look: the words on a dark strip, plain or on a box
function Sample({ style, color }: { style: SubtitleSettings['style']; color: string }) {
  const light = isLight(color)
  const edge = light ? '#000000' : '#ffffff'
  return (
    <span aria-hidden className="flex h-10 w-full items-center justify-center rounded-sm bg-[#5b6b73]">
      <span
        className="rounded-[3px] px-1.5 text-[0.9375rem] font-bold leading-snug"
        style={
          style === 'box'
            ? { color, background: light ? '#111111' : '#ffffff' }
            : { color, WebkitTextStroke: `0.6px ${edge}`, paintOrder: 'stroke' }
        }
      >
        Hi there
      </span>
    </span>
  )
}

function isLight(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5
}

// Subtitles: on or off, Plain or Box, the color (brand color first) and where they sit.
// One small piece, so it fits the editor's side panel and the template form alike.
export function SubtitleOptions({ value, onChange, brandColor, alwaysOn = false }: Props) {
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
          <ChoiceGroup
            legend="Style"
            name="subtitle-style"
            columns="grid-cols-2"
            value={value.style}
            onChange={(style) => set({ style })}
            options={[
              { id: 'plain', name: 'Plain', visual: <Sample style="plain" color={value.color} /> },
              { id: 'box', name: 'Box', visual: <Sample style="box" color={value.color} /> }
            ]}
          />

          <fieldset>
            <legend className="mb-sm text-[0.9375rem] font-semibold text-navy">Color</legend>
            <div className="flex flex-wrap items-center gap-sm">
              {colors.map((c) => (
                <label key={c.color} className="cursor-pointer" title={c.name}>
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
                </label>
              ))}
              <label className="flex cursor-pointer items-center gap-xs text-[0.9375rem] font-semibold text-navy">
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

          <ChoiceGroup
            legend="Where"
            name="subtitle-position"
            columns="grid-cols-2"
            value={value.position}
            onChange={(position) => set({ position })}
            options={[
              { id: 'low', name: 'Low', hint: 'Above the app buttons' },
              { id: 'middle', name: 'Middle', hint: 'Just under the middle' }
            ]}
          />
        </>
      )}
    </div>
  )
}
