// The "AI helper" slot. Each AI Wrenn can run (Claude Code, Codex, the free AI) gets its own file
// in this folder with the same jobs: find it, check it, install it, open its sign-in, and start
// a video job. jobs/ and the IPC handlers only talk to this shape, so they don't need
// if/else for every AI, and adding another AI later means one more file.

import type { AiId, AiStatus, InstallResult } from '../../preload'

export type AiHelper = {
  id: AiId
  // On screens and in error messages: "Claude" / "ChatGPT" / "The free AI"
  name: string
  // The tool's own name, where the user must know it (install): "Claude Code" / "Codex"
  toolName: string
  // Ready to run: a command for a command line ("claude", or a quoted full path), or for the
  // free AI the provider it uses. null if it isn't set up.
  find(): Promise<string | null>
  check(): Promise<AiStatus>
  install(): Promise<InstallResult>
  openSignIn(): Promise<void>
  // One line the AI printed -> "Looking at your files" / "Building your scenes", or undefined
  activity(line: string): string | undefined
  // Starts a video job run (or the look check run) in the job folder. exe comes from find().
  // Claude Code and Codex run as a background program (process.ts), the free AI runs inside
  // Wrenn (free.ts). jobs/ only sees the AiRun it gets back, so it treats them all the same.
  start(exe: string, options: AiRunOptions): AiRun
  // Why this AI can't be used safely as it is now (too old), in plain words. Missing: no such check.
  problem?(exe: string): Promise<string | undefined>
  // Can this model do the look check? It needs to see pictures. Claude Code and Codex always can.
  lookCheckWorks(model: string): Promise<boolean>
  // Shown when the AI stops before the video is ready and didn't say why
  stoppedMessage: string
}

// Claude Code and Codex: AI helpers that run a command line
export type CommandHelper = AiHelper & {
  // The full background command line for a video job. exe comes from find(), model from our
  // own list (shared/models.ts): nothing the user typed goes on it.
  runCommand(exe: string, model: string): string
  // The look check run: the same command with a review prompt (review.ts), so the AI looks at
  // still pictures of its video and fixes what looks bad
  reviewCommand(exe: string, model: string, prompt?: string): string
  // This line says the user's plan doesn't have the picked model
  modelMissing?(line: string): boolean
}

export type AiRunOptions = {
  // The job folder
  dir: string
  model: string
  // true: the look check run (review.ts), false: the first run that makes the video
  review: boolean
  // Only with review: true, for Claude Code and Codex: another line than the usual look check's (review.ts)
  prompt?: string
  // What the AI is doing right now, in plain words, for the progress screen
  onActivity: (text: string) => void
}

// How a run ended. message: plain words for the screen when we know what went wrong (only the
// free AI does, for example "daily limit reached"). log: the last error output, for the log.
// modelMissing: the user's plan doesn't have this model.
export type AiRunEnd = { code: number | null; log: string; message?: string; modelMissing?: boolean }

export type AiRun = {
  // Resolves once the run has stopped, on its own or after stop(). Never rejects.
  ended: Promise<AiRunEnd>
  isRunning(): boolean
  // Stops it now. For a background program this waits until it has really stopped.
  stop(): void
}
