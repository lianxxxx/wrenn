// The Sign in button's command line. Plain function, no app window.

import { expect, test } from '@playwright/test'
import { claude, signInCommand } from '../src/main/ai/claude'
import { REVIEW_PROMPT } from '../src/main/ai/review'

test('sign in keeps the quotes around a full Claude Code path (right after a one-click install)', () => {
  const claude = '"C:\\Users\\Lian Mae\\.local\\bin\\claude.exe"'
  expect(signInCommand(claude)).toBe(
    '/c start "Sign in to Claude" cmd /k ""C:\\Users\\Lian Mae\\.local\\bin\\claude.exe" auth login"'
  )
})

test('sign in works with plain "claude" from the PATH', () => {
  expect(signInCommand('claude')).toBe('/c start "Sign in to Claude" cmd /k "claude auth login"')
})

test('sign in survives a Windows user name with brackets or &', () => {
  // cmd only keeps the inner quotes when the whole line is wrapped in one more pair
  const claude = '"C:\\Users\\Ana (Work) & Co\\.local\\bin\\claude.exe"'
  expect(signInCommand(claude)).toBe(`/c start "Sign in to Claude" cmd /k "${claude} auth login"`)
})

test("Claude's background command keeps today's limits and adds the model", () => {
  expect(claude.runCommand('claude', 'opus')).toBe(
    'claude -p "make my video" --permission-mode acceptEdits --allowedTools "Read,Write,Edit,Glob,Grep" --disallowedTools "Bash,PowerShell,WebFetch,WebSearch" --strict-mcp-config --max-turns 80 --output-format stream-json --verbose --model opus'
  )
})

test("Claude's activity reads tool calls from stream-json", () => {
  const toolCall = (name: string): string =>
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input: {} }] } })
  expect(claude.activity(toolCall('Write'))).toBe('Building your scenes')
  expect(claude.activity(toolCall('Edit'))).toBe('Building your scenes')
  expect(claude.activity(toolCall('Grep'))).toBe('Looking at your files')
  expect(claude.activity(toolCall('Read'))).toBe('Looking at your files')
  expect(claude.activity(toolCall('Bash'))).toBeUndefined()
  expect(claude.activity('not json at all')).toBeUndefined()
  expect(claude.activity(JSON.stringify({ type: 'user', message: { content: [] } }))).toBeUndefined()
})

test("Claude's look check command is the same as the video command, with the review prompt", () => {
  const run = claude.runCommand('claude', 'sonnet')
  const review = claude.reviewCommand('claude', 'sonnet')
  // Same tools, limits and model: only the prompt changes
  expect(review).toBe(run.replace('"make my video"', `"${REVIEW_PROMPT}"`))
  expect(review).toContain('--allowedTools "Read,Write,Edit,Glob,Grep"')
})
