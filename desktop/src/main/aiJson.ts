// Reads a JSON file the AI wrote in the job folder (done.json, scene/sound.json).
// ChatGPT (Codex) on Windows often writes files with PowerShell, which can save them
// in a different text format than Claude does:
//   - UTF-8 with an invisible "BOM" mark at the start (bytes EF BB BF)
//   - UTF-16 (bytes FF FE at the start), what Windows PowerShell's Out-File and > write
// JSON.parse can't read either one as is, so we decode the right way first.
// Still throws on broken JSON, so callers can wait and try again.
export function parseAiJson(data: Buffer | string): unknown {
  let text: string
  if (typeof data === 'string') text = data
  else if (data[0] === 0xff && data[1] === 0xfe) text = data.subarray(2).toString('utf16le')
  else text = data.toString('utf8')
  return JSON.parse(text.replace(/^\uFEFF/, ''))
}
