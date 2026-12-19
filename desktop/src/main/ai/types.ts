// The "AI helper" slot. Each AI Wrenn can run (Claude Code, Codex) gets its own file in this
// folder with the same jobs: find it, check it, install it, open its sign-in, and say how to run
// a video job. jobs.ts and the IPC handlers only talk to this shape, so they don't need
// if/else for every AI, and adding another AI later means one more file.

import type { AiId, AiStatus, InstallResult } from '../../preload'

export type AiHelper = {
  id: AiId
  // On screens and in error messages: "Claude" / "ChatGPT"
  name: string
  // The tool's own name, where the user must know it (install): "Claude Code" / "Codex"
  toolName: string
  // A command ready for a command line ("claude", or a quoted full path), or null if not installed
  find(): Promise<string | null>
  check(): Promise<AiStatus>
  install(): Promise<InstallResult>
  openSignIn(): Promise<void>
  // The full background command line for a video job. exe comes from find(), model from our
  // own list (shared/models.ts): nothing the user typed goes on it.
  runCommand(exe: string, model: string): string
  // The look check run: the same command with the review prompt (review.ts), so the AI looks at
  // still pictures of its video and fixes what looks bad
  reviewCommand(exe: string, model: string): string
  // One line the AI printed -> "Looking at your files" / "Building your scenes", or undefined
  activity(line: string): string | undefined
}
