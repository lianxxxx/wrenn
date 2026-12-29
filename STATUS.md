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

- Step 2: put the new brief in the app (branch `feat/v2-brief`).

## Blocked

- Nothing.

## Needs Lian

- The main folder has files that are not saved in git (`.claude/seo.json`, `docs/seo/`). Left alone.

## Full videos made (limit 20)

3

## Found on the way

- Safety: in Wrenn today, Claude Code can read files outside the job folder (tested 2026-12-29 with a planted file,
  same switches as the app). `--restricted` stops it, and also keeps the user's own plugins and settings out of the
  video. With it, CLAUDE.md is not loaded by itself, so the first line has to say "read CLAUDE.md". Fix in Step 2.
