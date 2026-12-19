// The Mac helpers in shell.ts: where Mac tools live, and the Terminal command for Sign in.
// Plain functions, no app window, so they run on Windows too.

import { expect, test } from '@playwright/test'
import {
  appleScriptString,
  macTerminalArgs,
  macToolCandidates,
  shellQuote,
  unquote,
  withMacToolDirs
} from '../src/main/ai/shell'

const HOME = '/Users/lian'

test('Mac: looks for a tool in the usual install folders, own folder first', () => {
  expect(macToolCandidates('claude', HOME)).toEqual([
    '/Users/lian/.local/bin/claude',
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
    '/Users/lian/.npm-global/bin/claude'
  ])
})

test("Mac: adds the usual tool folders to a Finder app's short PATH", () => {
  expect(withMacToolDirs('/usr/bin:/bin:/usr/sbin:/sbin', HOME)).toBe(
    '/usr/bin:/bin:/usr/sbin:/sbin:/Users/lian/.local/bin:/opt/homebrew/bin:/usr/local/bin:/Users/lian/.npm-global/bin'
  )
})

test('Mac: never adds a folder twice, and works with an empty PATH', () => {
  expect(withMacToolDirs('/opt/homebrew/bin:/usr/bin', HOME)).toBe(
    '/opt/homebrew/bin:/usr/bin:/Users/lian/.local/bin:/usr/local/bin:/Users/lian/.npm-global/bin'
  )
  expect(withMacToolDirs('', HOME)).toBe(
    '/Users/lian/.local/bin:/opt/homebrew/bin:/usr/local/bin:/Users/lian/.npm-global/bin'
  )
})

test('a quoted full path loses its quotes (for running it without a shell)', () => {
  expect(unquote('"/Users/Lian Mae/.local/bin/claude"')).toBe('/Users/Lian Mae/.local/bin/claude')
  expect(unquote('claude')).toBe('claude')
})

test('shellQuote keeps spaces and quotes safe for the Mac shell', () => {
  expect(shellQuote('/Users/lian/Library/Application Support/wrenn/jobs/1')).toBe(
    "'/Users/lian/Library/Application Support/wrenn/jobs/1'"
  )
  expect(shellQuote("/Users/o'neil/job")).toBe("'/Users/o'\\''neil/job'")
})

test('appleScriptString escapes quotes and backslashes', () => {
  expect(appleScriptString('"/Users/lian/.local/bin/claude" auth login')).toBe(
    '"\\"/Users/lian/.local/bin/claude\\" auth login"'
  )
  expect(appleScriptString('a\\b')).toBe('"a\\\\b"')
})

test('Mac sign in opens Terminal and runs the command there', () => {
  expect(macTerminalArgs('claude auth login')).toEqual([
    '-e',
    'tell application "Terminal"',
    '-e',
    'activate',
    '-e',
    'do script "claude auth login"',
    '-e',
    'end tell'
  ])
})
