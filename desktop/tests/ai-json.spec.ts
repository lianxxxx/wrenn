// Files the AI writes in the job folder (done.json, scene/sound.json).
// ChatGPT (Codex) writes them with Windows tools that can add an invisible mark
// (a "BOM") at the start. Wrenn must still read them, or a finished video waits forever.

import { expect, test } from '@playwright/test'
import { parseAiJson } from '../src/main/aiJson'

test('reads JSON that starts with a BOM (how ChatGPT on Windows writes it)', () => {
  expect(parseAiJson('﻿{"ok": true}\r\n')).toEqual({ ok: true })
})

test('reads plain JSON as before (how Claude Code writes it)', () => {
  expect(parseAiJson('{"ok": true}\n')).toEqual({ ok: true })
})

test('reads the file bytes in each format Windows tools write', () => {
  const json = '{"ok": true}\r\n'
  // UTF-8 with a BOM (PowerShell 7, Set-Content -Encoding utf8)
  expect(parseAiJson(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(json, 'utf8')]))).toEqual({ ok: true })
  // UTF-16 with its mark (Windows PowerShell 5.1: Out-File and >)
  expect(parseAiJson(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(json, 'utf16le')]))).toEqual({ ok: true })
  // Plain UTF-8 (Claude Code)
  expect(parseAiJson(Buffer.from(json, 'utf8'))).toEqual({ ok: true })
})

test('broken JSON still throws, so the caller can wait and try again', () => {
  expect(() => parseAiJson('﻿{"ok": tr')).toThrow()
})
