# Edit my video, part 1

Date: 2026-12-19. Approved by Lian (plan: "cut, add music, voiceover, and suggest more").

## Goal

Make the "Edit my video" card real. The user drops in one video they filmed, Wrenn edits it on this computer with ffmpeg (already in the app), and the result shows in "Your videos". No AI and no new npm package in part 1.

## What the user can do

1. Upload one video (.mp4, .mov, .webm). Wrenn reads its length and size, and makes small still frames for the color looks.
2. Cut pauses (on by default): ffmpeg `silencedetect` finds quiet bits longer than 0.6 s. Wrenn keeps 0.15 s of padding on each side so words aren't clipped.
3. Clean up the sound (on by default): `highpass` (hum and rumble), `afftdn` (light hiss removal), `loudnorm` (same loudness all the way, about -16 LUFS like social apps).
4. Music: Wrenn's songs for a vibe, your own song, or no music. The song starts on its first beat (`beatPlan` in audio/beats.ts) and dips under the voice (`sidechaincompress`, keyed by the voice).
5. Voiceover: upload your own audio file. It plays from the start, the video's own sound can stay or go, and the music dips under it too.
6. Color looks: None (default), Natural, Warm, Cool, Punchy, Film, B&W. Each one is a short chain of `eq`, `curves`, `colorbalance` and `hue`. The picker shows each look on a still from the user's own video.
7. Size: keep it as it is, or Reels 1080x1920, Feed 1080x1350, Square 1080x1080, YouTube 1920x1080 (crop the middle, then scale).
8. Progress screen with the real steps and a bar, and a Cancel that stops ffmpeg and deletes the half-made file. Then the usual Done screen.

## How it's built

- New main-process files in `desktop/src/main/edit/`:
  - `filters.ts`: pure functions that build the ffmpeg pieces (silence parsing, cut list, color looks, reframe, the full filter graph). No Electron, so tests can call them directly.
  - `probe.ts`: reads length, size and "has sound" from `ffmpeg -i`, and makes the look stills.
  - `run.ts`: one edit job. Checks the request, finds pauses, picks music, runs one ffmpeg command with `-progress`, then moves the file into Videos\Wrenn and adds it to the library (`kind: 'edit'`).
- Output: H.264 + AAC, with the same BT.709 tags as render.ts, so colors match on phones.
- The file is written as `name.mp4.part` in Videos\Wrenn and renamed when done, so a half-made file never shows in "Your videos".
- IPC: `edit-probe`, `start-edit`, `cancel-edit`, and an `edit-event` channel. Small additions to preload and index.ts only.
- Screens: EditUpload (one column: video, then Customize) and EditGenerating (real steps). Home's card loses "Coming soon".

## Tests

- `edit-filters.spec.ts`: silence parsing, cut list (padding, merging, too short), color looks, reframe, the filter graph for each option mix.
- `edit-video.spec.ts`: makes a 6 second test video with ffmpeg (`testsrc` + a tone with a silent gap), edits it through the app's real bridge, and checks the MP4 exists, has sound, is 1080x1920, is shorter than the input (the gap was cut) and shows in the library.

## Not in part 1 (part 2 and later)

- Subtitles (needs Whisper, a new package Lian must approve first).
- Punch-in zooms on key moments.
- AI voiceover (ElevenLabs, later local TTS).
- The timeline editor (trim by hand, move clips).
