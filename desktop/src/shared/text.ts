// Plain values only, so the renderer and main can both import this file.

/** Text as one plain line: new lines, tabs and other control characters become spaces */
export function oneLine(text: string): string {
  // (\s also catches the Unicode line and paragraph separators)
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
}

/** The first max characters, without half an emoji at the end (it would show as a box or a question mark) */
export function cutText(text: string, max: number): string {
  return text.slice(0, max).replace(/[\ud800-\udbff]$/, '')
}
