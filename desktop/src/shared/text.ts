// Plain values only, so the renderer and main can both import this file.

/** Text as one plain line: new lines, tabs and other control characters become spaces */
export function oneLine(text: string): string {
  // (\s also catches the Unicode line and paragraph separators)
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
}
