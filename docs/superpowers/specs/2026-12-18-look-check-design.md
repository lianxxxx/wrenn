# Look check: the AI sees its own video before the final render

Draft for Lian to approve. Written overnight 2026-12-18. No code yet.

## Why

After the ChatGPT test (2026-12-17) the video worked but looked plain: the same phone shot 3 times, barely any zoom, an almost empty opening. The AI writes the scenes blind. It never sees what they look like.

## The idea

When the AI says it's done, Wrenn takes a few still pictures of the video and gives them back to the AI with one question: "What looks bad? Fix it." Then Wrenn renders the real MP4.

## How it works

1. The AI builds the scenes and writes `done.json`, same as today.
2. Wrenn takes 6 stills from the scenes (start, end, and 4 spread out in between, plus one in the middle of each scene if the scene list is known). Saved as PNGs in the job folder, `review/0.0s.png` and so on. Uses the same Chromium and `seek(time)` as the render, so no new package.
3. Wrenn deletes `done.json` and runs the AI a second time with a short, fixed review prompt (see below). It looks at the PNGs, edits the scene files, and writes `done.json` again.
4. Wrenn renders the MP4 as today.

One review round only. A second round costs more time and plan for less gain.

## Why a second run and not "check yourself" inside the first run

- Codex runs with `--ephemeral` and a sandbox that only sees the job folder. It can't start Wrenn's renderer by itself.
- Wrenn stays in control: same steps for Claude, ChatGPT and the free models later (an API call can take images too).
- If the review run fails or takes too long, Wrenn just renders the first version. The user still gets a video.

## The review prompt (draft, short on purpose)

> Look at the pictures in review/. They are stills from your video at the times in the file names. Check them against the video rules in CLAUDE.md. Fix the 3 biggest problems, for example: an empty or slow first second, the same shot used twice, text too small to read on a phone, things touching the corners, screens too small. Don't start over. When done, write done.json again.

## On the screen

- New progress step between "Building your scenes" and "Rendering": "Checking how it looks".
- Settings: "Check the look before rendering" (on by default). Off = faster and uses less of your plan.
- The time estimate learns the new step like the others (`timings.ts`).

## Cost

- Time: about 1 to 3 more minutes per video.
- Plan: one more AI run, but short (it edits, it doesn't build from zero).

## Not in this version

- More than one review round.
- Showing the stills to the user.
- An automatic score ("is it better now?").

## Open questions for Lian

- 6 stills enough, or one per scene?
- On by default? (I'd say yes: looks are the whole point of Wrenn.)
