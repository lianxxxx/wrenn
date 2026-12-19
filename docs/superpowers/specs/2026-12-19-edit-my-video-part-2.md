# Edit my video, part 2: the editor

Date: 2026-12-19. Lian: she thought "Edit my video" would be like CapCut, where you cut by yourself and add your voice or sound.

## Goal

After the upload, the video opens in a simple editor instead of going straight to Wrenn's automatic edit. Still all local with ffmpeg, no new npm package.

## What the user can do

1. Preview with Play / Pause and a playhead. It plays the original file and jumps over the cut parts (no re-encode for the preview). Sounds play along in hidden audio players.
2. Timeline with 3 tracks: Video, Voice, Music and sound.
3. Video: split at the playhead (S or the Split button), pick a piece and delete it (Delete), drag a piece's ends to trim it. The last piece always stays.
4. Cut pauses: Wrenn finds the quiet bits (same silencedetect as part 1) and fills in the cuts. The user fixes them by hand after.
5. Voice: upload a voiceover, or record one with the microphone (it starts at the playhead and the video plays muted while you talk). Recordings are saved in a job folder through the bridge.
6. Music and sound: Wrenn's songs by vibe, your own song, or a sound effect at the playhead. Move a sound by dragging it, trim its ends.
7. Volume for each track (video sound, voice, music and sound), and a switch for the music to dip under the voice.
8. Side panel (one column): Voice, Music and sound, Volume, Clean up the sound, Color, Size, and a Subtitles spot (the subtitles engine plugs in there later).
9. Save my video: the same progress screen and Done screen, and the video shows in "Your videos".

Keyboard: Space plays and pauses, S splits, Delete removes the picked piece. Arrow keys move a picked sound or its ends (Shift for a whole second).

## How it's built

- `desktop/src/shared/timeline.ts`: the timeline type and plain functions (split, delete, trim, move, where the playhead is in the file, the preview's jumps) plus `parseTimeline`, which checks a timeline the screen sends.
- `desktop/src/main/edit/filters.ts`: `buildTimelineArgs` turns the timeline into one ffmpeg command: trim and join the pieces, then size, look and BT.709 (like render.ts), then each sound trimmed, turned up or down and placed with `adelay`, mixed, music ducked with `sidechaincompress`.
- `desktop/src/main/edit/run.ts`: `start-edit` takes an optional `timeline`. With one, Wrenn skips its own pauses and music steps and saves.
- `desktop/src/main/edit/sounds.ts`: Wrenn's songs and effects for the editor, and saving recordings (WebM only, checked by its first bytes).
- `desktop/src/main/media.ts`: `wrenn-media://sound/music/<vibe>/<file>` and `wrenn-media://sound/sfx/<file>` so the editor can play Wrenn's sounds. Nothing else in the folder is served.
- Microphone: only sound is allowed (never the camera or screen). Mac asks once, with the line in electron-builder.yml.
- Screens: `EditUpload` (just the video), `Editor`, `components/Timeline`.

## Tests

- `timeline.spec.ts`: split, delete, trim, move, playback jumps, the timeline check.
- `edit-filters.spec.ts`: the ffmpeg command from a timeline.
- `edit-timeline.spec.ts`: saves a test video with a cut, a voice clip and music (length, size, sound), a recording placed at its time, bad timelines turned down, Wrenn's sounds served only from their folder, and the editor screen: split, delete, save.

## Not yet

- Subtitles (another branch, plugs into the side panel).
- Undo, zoom on the timeline, splitting sound clips, moving video pieces around.
