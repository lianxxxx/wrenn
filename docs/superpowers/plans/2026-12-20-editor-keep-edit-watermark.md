# Editor: keep changes, "Edit this video", watermark switch

Date: 2026-12-20. Status: waiting for Lian to approve.

## What we found

- The editor draft lives in App memory. It survives page switches today, but it is lost when the app closes. Some editor bits (open tab, play position) live inside the Editor and reset on every page switch.
- The editor only takes a browser `File` from the upload box. It cannot open a video from "My videos".
- The watermark ("Made with Wrenn") only exists for template renders. Its switch is on the Settings page. Edited videos never get it.

## Task 1: keep editor changes (page switch + app close)

Why: right now closing the app throws away all cuts, voice and music.

1. Change the draft to hold the video's disk path (plus name) instead of a `File`. A path can be saved to disk, a `File` can't. This also makes Task 2 easy.
2. Let the media protocol (`wrenn-media://`) play the draft's own video and voice files, only those exact paths (allowlist), so nothing else on the disk is reachable.
3. Save the draft as `edit-draft.json` in the app's data folder (same safe write as settings.json), a short moment after each change. Load it when the app starts. "Start over" deletes it.
4. Move the open panel tab and play position up to App so a page switch keeps them.
5. If the saved video file was moved or deleted, drop the draft and show the upload screen.

Test (Playwright): make a cut, go to Home, come back, cut still there. Close and reopen the app, cut still there.

## Task 2: "Edit this video" button for template videos

Why: users want to tweak a template video (trim, add voice, music).

1. On the Done screen, show "Edit this video" when the video's kind is `template`.
2. Clicking it probes the file, builds a fresh timeline, and opens the editor (same as an upload).
3. If another draft is already open, it gets replaced by the new one.

Test: open a template video, click the button, the editor opens with that video.

## Task 3: watermark switch in the More tab

Why: edited videos have no watermark, and users should control it where they edit.

1. Add a "Show 'Made with Wrenn'" switch to the More tab. It uses the same `watermark` setting as the Settings page, so both switches always match (one setting, two places).
2. The watermark becomes the Wrenn logo (`brand/logo/logo-draft.png`) instead of the "Made with Wrenn" text, on a small cream pill so the navy "wrenn" still reads on dark videos. Bottom center, last second, short fade. Same look for template and edited videos. Edited videos get it with an ffmpeg overlay of the PNG (no new dependency). When the logo SVG is traced, we swap the file, nothing else.
3. Template videos already have the mark baked in, so editing one does not add a second one if the end was kept. (Plan: skip the edit watermark when the source is a template video and its last second is still in the cut.)

Test: export with the switch on, check the last frame has the pill; switch off, no pill.

## Order and commits

One worktree branch per task, test first, one commit per task. Checks (typecheck, build, review) at the end of all three.
