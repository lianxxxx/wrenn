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
- Step 2: the short brief, up to 3 looking rounds, Opus by default. Trackr, g-track and the screenshots-only job (elyu)
  all came out of the real app, look good and look nothing alike: `wrenn-v2-proof/step2`.
- Step 3: the project folder. A reviewer attacked it, every hole found is closed and has a test.
- Step 4: three ideas first. A real run gave 3 clearly different ideas in 3.5 minutes, then a 30 second video: `wrenn-v2-proof/step4`.
- Step 5: Fix this. The real Claude changed one scene of that video in 10 minutes. Not one pixel changed in the other scenes
  (52 moments compared): `wrenn-v2-proof/step5`.
- Step 6: music that has a shape. A real video (g-track, 30 seconds) followed its song: all 12 scenes start on a beat, a short
  quiet comes before the big hit at 18.4 seconds, and the logo lands on the last notes: `wrenn-v2-proof/step6/gtrack-follows-song.mp4`.
  5 new CC0 songs. Left out: Ninjeh (can't prove the uploader is the artist) and two songs with no clear beat.
- Found while testing: film grain made a 15 second video 97 MB. There is a limit now (29 MB for the same video).

## Now

- Step 7: the app feels alive (branch `feat/v2-alive`, it also holds all of Step 6). Not merged into `dev` yet.
  Built: "Make it for me", moving samples on Home, real frames on the waiting screen. A review found 12 problems, all fixed.
- Paused 2026-12-30. Next, in this order:
  1. Build, then run `quick-start`, `suggest`, `song-map`, `fix` and `screens` tests. The last fixes (commit "Make it for me: its own
     answers...") passed lint, typecheck and the tests without the app, but the new app tests have not run yet.
  2. Full suite again: before those fixes, part 2 of 2 passed (231 passed, 5 skipped). Part 1 was not finished.
  3. Look at Home again (the sample cards should line up), `/ponytail-review`, Step 7 part of `LEARN.md`.
  4. Merge into `dev`, push.
  5. Lian (2026-12-30): the editing is very good, but the small sound effects (the "tot" kind: pop, click) don't sound good.
     Made quieter and fewer (2026-12-30). Sample for her: `wrenn-v2-proof/open-sample.cmd` opens the new app with it. Waiting for what she thinks.
  6. Fix this, "Change this scene": Lian didn't see how to pick a scene (you have to move the video). Show a small picture
     of each scene to click, and keep moving the video as a second way.
  7. Step 8: `node wrenn-v2-proof/tools/measure.mjs before 10` with nothing else running.

## Blocked

- Nothing.

## Needs Lian

- Listen to 3 music samples in `wrenn-v2-proof/step6`: `1-bold.mp3`, `2-clean.mp3`, `3-playful.mp3`. The big hit is at about 18 seconds.
- The free AI was only tested with a fake service (there is no key here). One real free video would be a good check.
- The main folder has files that are not saved in git (`.claude/seo.json`, `docs/seo/`). Left alone.

## Full videos made (limit 20)

10 (9 finished, 1 cut off halfway when the laptop slept). Plus 1 changed scene, which is not a full video.

## Found on the way

- Safety: in Wrenn today, Claude Code can read files outside the job folder (tested 2026-12-29 with a planted file,
  same switches as the app). `--restricted` stops it, and also keeps the user's own plugins and settings out of the
  video. With it, CLAUDE.md is not loaded by itself, so the first line has to say "read CLAUDE.md". Fix in Step 2.
