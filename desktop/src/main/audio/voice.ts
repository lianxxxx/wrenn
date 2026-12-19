// Voiceover on the template path: the plain pieces (no Electron, no ffmpeg run, no network),
// so the tests can check them directly.
//
// Two kinds of voice:
//   own -> the user's own recording, copied to voice/own.<ext>. Played from the start.
//   ai  -> the AI writes scene/voice.json (short lines with start times) in the same run as the
//          scenes. Wrenn reads each line with ElevenLabs (speech.ts), then places every clip at its
//          time on one track (voice/ai.wav, see aiVoice.ts). Either way the music dips under it (mixGraph.ts).

export type VoiceLine = { t: number; text: string }
export type PlacedClip = { file: string; start: number }

// Limits for scene/voice.json: the AI writes it, so we never trust it blindly.
// Long or many lines would also spend a lot of the user's ElevenLabs credits.
export const MAX_LINES = 30
export const MAX_LINE_CHARS = 300
export const MAX_TOTAL_CHARS = 2500
// Nothing starts in the last second: that's the ending (and "Made with Wrenn")
export const END_CLEAR = 1
// A clip may run until this close to the end, never past it (a cut word sounds broken)
export const END_MARGIN = 0.25
// Breathing room between two lines when one would run into the next
export const LINE_GAP = 0.2

// Reads what the AI wrote in scene/voice.json. Anything broken is skipped, never thrown.
// Accepts { "lines": [ { "t": 1.0, "text": "..." } ] } (or just the list).
export function parseVoiceLines(data: unknown, duration: number): VoiceLine[] {
  const list = Array.isArray(data) ? data : (data as { lines?: unknown } | null)?.lines
  if (!Array.isArray(list)) return []
  const lines: VoiceLine[] = []
  for (const item of list) {
    const l = item as { t?: unknown; text?: unknown } | null
    if (!l || typeof l.t !== 'number' || !Number.isFinite(l.t)) continue
    if (l.t < 0 || l.t >= duration - END_CLEAR) continue
    if (typeof l.text !== 'string') continue
    const text = l.text
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (text === '' || text.length > MAX_LINE_CHARS) continue
    lines.push({ t: l.t, text })
  }
  lines.sort((a, b) => a.t - b.t)
  if (lines.length > MAX_LINES) lines.length = MAX_LINES
  // Keep lines in order until the character budget runs out
  let total = 0
  const kept: VoiceLine[] = []
  for (const line of lines) {
    total += line.text.length
    if (total > MAX_TOTAL_CHARS) break
    kept.push(line)
  }
  return kept
}

// Where each spoken clip goes. A clip starts at its line's time, or a little after the
// clip before it if that one runs long, so two lines never talk over each other.
// A clip that would start in the last second or run past the end is left out.
export function placeClips(
  clips: { file: string; t: number; length: number }[],
  duration: number
): { placed: PlacedClip[]; dropped: number } {
  const placed: PlacedClip[] = []
  let dropped = 0
  let free = 0
  for (const clip of [...clips].sort((a, b) => a.t - b.t)) {
    const start = Math.max(clip.t, free)
    if (!(clip.length > 0) || start >= duration - END_CLEAR || start + clip.length > duration - END_MARGIN) {
      dropped++
      continue
    }
    placed.push({ file: clip.file, start })
    free = start + clip.length + LINE_GAP
  }
  return { placed, dropped }
}

const FORMAT = 'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo'
const sec = (n: number): string => n.toFixed(3)

// The ffmpeg command (without ffmpeg itself) that puts every clip at its time on one track,
// exactly as long as the video. Silence between the lines.
export function voiceTrackArgs(clips: PlacedClip[], duration: number, outFile: string): string[] {
  const inputs: string[] = []
  const graph: string[] = []
  clips.forEach((clip, i) => {
    inputs.push('-i', clip.file)
    const ms = Math.round(clip.start * 1000)
    graph.push(`[${i}:a]${FORMAT},adelay=${ms}:all=1[c${i}]`)
  })
  const labels = clips.map((_, i) => `[c${i}]`).join('')
  const joined = clips.length > 1 ? `${labels}amix=inputs=${clips.length}:duration=longest:normalize=0,` : labels
  graph.push(`${joined}apad,atrim=0:${sec(duration)}[voice]`)
  return [
    '-y',
    '-hide_banner',
    ...inputs,
    '-filter_complex', graph.join(';'),
    '-map', '[voice]',
    '-c:a', 'pcm_s16le',
    '-ar', '48000',
    outFile
  ]
}

// Added to the job's CLAUDE.md (and AGENTS.md) when the user picked "AI voice".
// Every template gets the same section, so it's written once here.
export function aiVoiceSection(): string {
  return `

## Voiceover (scene/voice.json)

The user picked an AI voice for this video. Write a short voiceover script that Wrenn reads out loud with a real voice, timed to your scenes. Write \`scene/voice.json\` next to \`scene/sound.json\`:

\`\`\`json
{ "lines": [ { "t": 0.5, "text": "Money stuff is a mess." }, { "t": 4.0, "text": "Trackr sorts it for you." } ] }
\`\`\`

- \`t\` is the second the line starts. Start each line on the scene it talks about (the same time as that scene's first move in your timeline).
- Short, plain, spoken-style lines, like a friend explaining the app. About 2.5 words a second, so a line of 6 to 10 words takes 3 to 4 seconds. Usually one line per scene.
- Don't read the on-screen text word for word. Say what it means, or what the viewer gets from it.
- Leave breathing room: at least half a second of quiet between lines, and never start a line before the last one is surely finished.
- Nothing in the last second of the video, and the last line should be done before the ending text settles.
- Use what's in \`brief.json\` and the screenshots. Don't invent prices, numbers or claims the brief and screens don't show.
- Plain words only: no emoji, no stage directions, no SSML or tags, no quotes around lines.
- Write it in the language of the brief.

Before \`done.json\`, check \`scene/voice.json\`: it's valid JSON, every \`t\` is inside the video and sorted, and no line would run into the next one.
`
}

// Added when the user uploaded their own voiceover. brief.json has its length.
export function ownVoiceSection(): string {
  return `

## The user's own voiceover

The user recorded their own voiceover. Wrenn plays it from the very start of the video, and the music dips under it. \`brief.json\` has \`voiceover.seconds\`: how long the recording is. You can't hear it, so don't time scenes to words.

- The video stays exactly \`length\` seconds. Never change the length.
- If the recording is shorter than the video, time the ending (the logo and ending text) to start about when the voice ends, so they finish together.
- If it's longer, Wrenn cuts it at the end with a short fade. Keep the ending simple so the cut doesn't feel abrupt.
- Keep the scenes calm enough that a voice fits over them: fewer big sound effects, and leave text on screen a bit longer.
`
}
