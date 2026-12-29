# Wrenn v2 status

The plan is Lian's file `wrenn-v2.md` (in her Downloads, `side-projects` folder, never committed).
Work happens in the worktree `Projects/wrenn-v2`, branch `dev`, one branch per step.

`dev` started from `main` at `e6309d9` (2026-12-29). Version 0.3.0 is finished there but not released yet.

## Done

- Setup: worktree, `dev`, Ponytail installed, rules in `CLAUDE.md` updated.
- Tests before any change: desktop lint, typecheck and build pass. 407 tests pass, 6 skipped.
  One test (`edit-ai-voice.spec.ts:68`) failed on its first try because Electron would not start, then passed.
  Web lint, build and typecheck pass (typecheck needs a build first).

- Step 1: Lian likes New (1.mp4) and Direct (3.mp4) both, so New ties with Direct. Now (2.mp4) lost. The blind reviewer
  put Direct slightly ahead of New, and both far ahead of Now. Files, brief and scripts: `Projects/wrenn-v2-proof`.

## Now

Paused on 2026-12-29 (Lian had to go). Everything is on branch `feat/v2-brief`, not merged into `dev` yet, nothing pushed.

- Step 2: built and reviewed once. Trackr and elyu videos came out of the real app and look good and different
  (`wrenn-v2-proof/step2`). Left to do, in order:
  1. Keep the computer awake while a video is made (Electron `powerSaveBlocker`). The laptop slept in the middle of
     the g-track video, then the app closed, so that video never came out. Its scene is fine.
  2. Make the g-track video again: `node tools/app.mjs gtrack runs/ideas-2.json` in `wrenn-v2-proof`.
  3. Check the free AI in the real app, screenshots of Settings in light and dark, `/ponytail-review`, LEARN.md, merge.
- Step 3 (project folder): built on the same branch, its tests pass. Not reviewed yet, no screenshots looked at yet.

## Blocked

- Nothing.

## Needs Lian

- The main folder has files that are not saved in git (`.claude/seo.json`, `docs/seo/`). Left alone.

## Full videos made (limit 20)

5 finished, plus g-track that was cut off halfway (count it: 6)

## Found on the way

- Safety: in Wrenn today, Claude Code can read files outside the job folder (tested 2026-12-29 with a planted file,
  same switches as the app). `--restricted` stops it, and also keeps the user's own plugins and settings out of the
  video. With it, CLAUDE.md is not loaded by itself, so the first line has to say "read CLAUDE.md". Fix in Step 2.
