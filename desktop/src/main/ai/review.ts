// The look check prompt: the one line Wrenn gives the AI on its second run, after taking
// still pictures of its video (see jobs/). Every AI helper uses this same text.
//
// It goes inside double quotes on a Windows command line, so it must never hold
// " % & | < > ^ ! or a new line (a test checks this).
export const REVIEW_PROMPT =
  'Look at the pictures in review/. They are stills from your video, at the times in the file names. ' +
  'Check them against the video rules in CLAUDE.md (AGENTS.md has the same rules). ' +
  'Fix the 3 biggest problems in scene/, for example: an empty or slow first second, the same shot used twice, ' +
  'text too small to read on a phone, things touching the corners, screens too small. ' +
  "Don't start over and don't change the size or length. " +
  'When done, write done.json again, the same way as before.'

// The same for the v2 brief ("go all out"): the question and the list of pictures are in
// review/LOOK.md (jobs/lookCheck.ts writes it), so this line stays short.
export const SHOWREEL_REVIEW_PROMPT =
  'Read CLAUDE.md first, all of it: it is the brief for the video in scene/. Then read review/LOOK.md and do what it says.'

// "Three ideas first": the same, with what to do in IDEAS.md (jobs/ideasText.ts)
export const IDEAS_PROMPT =
  'Read CLAUDE.md first, all of it: it is the brief for a video. Then read IDEAS.md and do only what it says.'

// "Fix this" on a finished video: the change is in FIX.md (jobs/fixText.ts)
export const FIX_PROMPT =
  'Read CLAUDE.md first, all of it: it is the brief of the finished video in scene/. Then read FIX.md and do only what it says.'
