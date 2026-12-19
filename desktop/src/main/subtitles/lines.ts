// Turns the words Whisper heard into short subtitle lines. Pure functions, no Electron,
// so the tests can check them with hand-made word timings.

/** One word and when it's said (seconds) */
export type Word = { text: string; start: number; end: number }

/** One subtitle line and when it shows (seconds) */
export type Line = { text: string; start: number; end: number }

export type LineRules = {
  /** Most words on one line */
  maxWords: number
  /** Most letters on one line, so it stays on one row on a phone */
  maxChars: number
  /** A silence this long (seconds) always starts a new line */
  pause: number
  /** A line shows at least this long, if the next one leaves room */
  minShow: number
  /** A line stays this much longer after its last word, if the next one leaves room */
  hold: number
}

export const LINE_RULES: LineRules = { maxWords: 6, maxChars: 32, pause: 0.5, minShow: 0.7, hold: 0.3 }

// A word that ends a sentence or a clause: a good place to break
const ENDS_CLAUSE = /[.,!?;:]["')\]]*$/
const ENDS_SENTENCE = /[.!?]["')\]]*$/

/** Whisper's words come with spaces and sometimes empty bits: tidy them, keep only real words */
export function cleanWords(words: Word[]): Word[] {
  return words
    .map((w) => ({ text: w.text.trim(), start: w.start, end: Math.max(w.start, w.end) }))
    .filter((w) => w.text !== '' && Number.isFinite(w.start) && Number.isFinite(w.end))
    .sort((a, b) => a.start - b.start)
}

/**
 * Words into lines of about 2 to 6 words. A new line starts after a pause, after the end of a
 * sentence, or when the line is full. A comma also ends a line once it has 2 or more words.
 */
export function buildLines(input: Word[], rules: LineRules = LINE_RULES): Line[] {
  const words = cleanWords(input)
  const groups: Word[][] = []
  let current: Word[] = []

  const chars = (list: Word[]): number => list.map((w) => w.text).join(' ').length

  for (const word of words) {
    const last = current[current.length - 1]
    if (last) {
      const paused = word.start - last.end >= rules.pause
      const full = current.length >= rules.maxWords || chars([...current, word]) > rules.maxChars
      const sentenceDone = ENDS_SENTENCE.test(last.text)
      const clauseDone = ENDS_CLAUSE.test(last.text) && current.length >= 2
      if (paused || full || sentenceDone || clauseDone) {
        groups.push(current)
        current = []
      }
    }
    current.push(word)
  }
  if (current.length > 0) groups.push(current)

  // A lone word right after a line that has room (no pause, no sentence end) joins that line,
  // so the screen doesn't flash one word at a time
  const merged: Word[][] = []
  for (const group of groups) {
    const before = merged[merged.length - 1]
    if (
      group.length === 1 &&
      before &&
      before.length < rules.maxWords &&
      group[0].start - before[before.length - 1].end < rules.pause &&
      !ENDS_SENTENCE.test(before[before.length - 1].text) &&
      chars([...before, group[0]]) <= rules.maxChars
    ) {
      before.push(group[0])
    } else if (
      group.length === 1 &&
      before &&
      before.length >= 3 &&
      group[0].start - before[before.length - 1].end < rules.pause &&
      !ENDS_CLAUSE.test(before[before.length - 1].text)
    ) {
      // No room to join: take the last word of the line before, so neither line is one word
      merged.push([before.pop() as Word, group[0]])
    } else {
      merged.push(group)
    }
  }

  // Times: from the first word to the last, held a little longer when the next line leaves room
  const lines = merged.map((g) => ({ text: g.map((w) => w.text).join(' '), start: g[0].start, end: g[g.length - 1].end }))
  return lines.map((line, i) => {
    const next = lines[i + 1]
    const wanted = Math.max(line.end + rules.hold, line.start + rules.minShow)
    const end = next ? Math.max(line.end, Math.min(wanted, next.start)) : wanted
    return { ...line, start: round(line.start), end: round(end) }
  })
}

const round = (n: number): number => Math.round(n * 1000) / 1000

/** A part of a file that plays on the timeline: file seconds start to end, starting at "at" */
export type Placement = { at: number; start: number; end: number }

/**
 * Word times in a file to times on the edited timeline. A word plays where its middle lands in a
 * kept part. Words in cut parts are dropped. Used for the editor, where the user cut the video.
 */
export function placeWords(words: Word[], parts: Placement[]): Word[] {
  const out: Word[] = []
  for (const part of parts) {
    for (const w of words) {
      const middle = (w.start + w.end) / 2
      if (middle < part.start || middle >= part.end) continue
      const start = Math.max(w.start, part.start) - part.start + part.at
      const end = Math.min(w.end, part.end) - part.start + part.at
      out.push({ text: w.text, start: round(start), end: round(end) })
    }
  }
  return out.sort((a, b) => a.start - b.start)
}
