// The ChatGPT (Codex) helper's plain functions: the command lines and reading what Codex prints.
// No app window, and Codex never runs here.

import { expect, test } from '@playwright/test'
import { codex, codexSignInCommand, parseLoginStatus } from '../src/main/ai/codex'
import { REVIEW_PROMPT, SHOWREEL_REVIEW_PROMPT } from '../src/main/ai/review'

test("run command is locked to the job folder and skips the user's config", () => {
  const line = codex.runCommand('codex', 'gpt-x')
  expect(line).toBe(
    'codex exec --cd . --sandbox workspace-write --skip-git-repo-check --ignore-user-config --ignore-rules --ephemeral --json -c windows.sandbox=unelevated -m gpt-x "Read AGENTS.md first, all of it. Then make my video."'
  )
  expect(line).not.toContain('dangerously')
  expect(line).not.toContain('--add-dir')
  expect(line).not.toContain('danger-full-access')
})

test('login status: ChatGPT, API key, signed out', () => {
  // Real wording from codex-cli 0.154.0
  expect(parseLoginStatus('Logged in using ChatGPT')).toEqual({ signedIn: true, apiKey: false })
  expect(parseLoginStatus('Logged in using an API key - sk-proj-***ABCD')).toEqual({ signedIn: true, apiKey: true })
  expect(parseLoginStatus('Not logged in')).toEqual({ signedIn: false, apiKey: false })
  expect(parseLoginStatus('')).toEqual({ signedIn: false, apiKey: false })
  // Only a line that starts with it counts, not the phrase inside some other message
  expect(parseLoginStatus('warning: you were Logged in using ChatGPT before\nNot logged in')).toEqual({
    signedIn: false,
    apiKey: false
  })
  expect(parseLoginStatus('some notice\n  Logged in using ChatGPT')).toEqual({ signedIn: true, apiKey: false })
})

test('sign in keeps the quotes around a full path', () => {
  const full = '"C:\\Users\\Ana (Work) & Co\\AppData\\Local\\Programs\\OpenAI\\Codex\\bin\\codex.exe"'
  expect(codexSignInCommand(full)).toBe(`/c start "Sign in to ChatGPT" cmd /k "${full} login"`)
  expect(codexSignInCommand('codex')).toBe('/c start "Sign in to ChatGPT" cmd /k "codex login"')
})

test('activity: reads and writes become plain words', () => {
  // Shortened from a real `codex exec --json` run (codex-cli 0.154.0)
  const command = JSON.stringify({
    type: 'item.started',
    item: { id: 'item_1', type: 'command_execution', command: 'powershell.exe -Command "Get-ChildItem"', status: 'in_progress' }
  })
  const fileChange = JSON.stringify({
    type: 'item.started',
    item: { id: 'item_3', type: 'file_change', changes: [{ path: 'C:\\job\\scene\\index.html', kind: 'add' }], status: 'in_progress' }
  })
  const message = JSON.stringify({ type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text: 'Hi' } })

  expect(codex.activity(command)).toBe('Looking at your files')
  expect(codex.activity(fileChange)).toBe('Building your scenes')
  expect(codex.activity(message)).toBeUndefined()
  expect(codex.activity('{"type":"turn.started"}')).toBeUndefined()
  expect(codex.activity('Reading additional input from stdin...')).toBeUndefined()
})

test('activity: a command that writes a file counts as building', () => {
  // ChatGPT on Windows often writes files with PowerShell commands, not file_change events
  const run = (command: string) =>
    codex.activity(JSON.stringify({ type: 'item.started', item: { type: 'command_execution', command } }))
  expect(run('powershell.exe -Command "Set-Content -Path scene\\index.html -Value $html"')).toBe('Building your scenes')
  expect(run('powershell.exe -Command "$x | Out-File done.json"')).toBe('Building your scenes')
  expect(run('powershell.exe -Command "New-Item -ItemType File scene\\reel.js"')).toBe('Building your scenes')
  expect(run('powershell.exe -Command "[IO.File]::WriteAllText(\'done.json\', $j)"')).toBe('Building your scenes')
  expect(run('cmd /c "echo {} > done.json"')).toBe('Building your scenes')
  // Reading stays reading
  expect(run('powershell.exe -Command "Get-Content brief.json"')).toBe('Looking at your files')
  expect(run('powershell.exe -Command "Get-ChildItem assets"')).toBe('Looking at your files')
  // A ">" that isn't writing a file
  expect(run('cmd /c "dir assets 2>nul"')).toBe('Looking at your files')
  expect(run('rg "<h1>Hello" scene')).toBe('Looking at your files')
  expect(run('node -e "[1].map(x=>x.toString())"')).toBe('Looking at your files')
  expect(run('powershell.exe -Command "Get-Content brief.json 2>&1"')).toBe('Looking at your files')
})

test('the look check command keeps the same sandbox, with the review prompt', () => {
  const run = codex.runCommand('codex', 'gpt-x')
  const review = codex.reviewCommand('codex', 'gpt-x')
  expect(review).toBe(run.replace('"Read AGENTS.md first, all of it. Then make my video."', `"${REVIEW_PROMPT}"`))
  expect(review).toContain('--sandbox workspace-write')
  expect(review).not.toContain('dangerously')
  expect(review).not.toContain('--add-dir')
})

test('the review prompt is safe on a command line and names the pictures and done.json', () => {
  // It goes inside double quotes on a Windows command line: no characters cmd treats as special
  expect(REVIEW_PROMPT).not.toMatch(/["%&|<>^!\r\n]/)
  expect(REVIEW_PROMPT).toContain('review/')
  expect(REVIEW_PROMPT).toContain('done.json')
  expect(REVIEW_PROMPT.length).toBeLessThan(800)
  expect(SHOWREEL_REVIEW_PROMPT).not.toMatch(/["%&|<>^!\r\n]/)
  expect(SHOWREEL_REVIEW_PROMPT).toContain('review/LOOK.md')
})
