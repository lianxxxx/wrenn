# Look check: plan

Spec: `docs/superpowers/specs/2026-12-18-look-check-design.md`. Wait for Lian to approve the spec first.

Work in a worktree (`feat/look-check`). Test first for each step.

## Steps

1. **Stills from a scene** (`desktop/src/main/render/render.ts`)
   - Add `renderStills({ sceneDir, times, outDir, signal })`. Reuses the same hidden window, `seek` and screenshot as `renderOnce`, but saves PNGs instead of piping to ffmpeg.
   - Why: the AI needs pictures, and this keeps one way to draw a frame.
   - Test: render stills of the test scene at 0, 0.5 and 1 seconds, check 3 PNGs exist with the scene's size.

2. **Pick the times** (new small file `desktop/src/main/stillTimes.ts`)
   - `stillTimes(duration, count = 6)`: start (0.3s, after the first motion), end (duration minus 0.3s), and evenly spread in between.
   - Why: a pure function is easy to test and easy to change later.
   - Test: 30 seconds gives 6 times, all inside the video, sorted.

3. **The review run** (`desktop/src/main/ai/*.ts`)
   - Each AI helper gets `reviewCommand(exe, model)`, same as `runCommand` with the review prompt. Claude: `Read` must be allowed for PNGs (it already is). Codex: the sandbox already covers the job folder.
   - Test: the command contains the review prompt and the same safety flags as `runCommand`.

4. **Wire it into the job** (`desktop/src/main/jobs.ts`, `checkForDone`)
   - First `done.json` with `ok: true` and the setting on: make the stills, delete `done.json`, run the review, wait for `done.json` again, then render.
   - If the review fails, times out (8 minutes) or writes `ok: false`: render the first version anyway.
   - Cancel works in every new step.
   - Test (job.spec.ts style, with a fake AI): with the setting on, the fake AI is called twice and the video still comes out. With a failing review, the video still comes out.

5. **Screen and settings** (`desktop/src/renderer/`)
   - New stage `checking-look`, text "Checking how it looks".
   - Settings switch "Check the look before rendering", on by default.
   - ETA: add the stage to `timings.ts` and `eta.ts`.
   - Test: the setting saves, the stage shows its text.

6. **Try it by hand**: one Claude video and one ChatGPT video, before and after, side by side. Lian decides if it's worth the extra time.

## Rules

- No new packages.
- Keep the review prompt short and in one place.
