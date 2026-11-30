// The Sign in button's command line. Plain function, no app window.

import { expect, test } from '@playwright/test'
import { signInCommand } from '../src/main/claude'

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
