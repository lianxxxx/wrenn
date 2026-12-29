// The user's typed text goes inside a tag. Swap < and > for look-alike marks (‹ ›),
// so no tag can be formed and the text can't close its tag early, whatever trick it tries.
// Control characters go too (new lines and tabs stay).
export function asUserText(text: string): string {
  return (
    text
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
      .replace(/</g, '‹')
      .replace(/>/g, '›')
      .trim()
  )
}
