// The look check prompt: the one line Wrenn gives the AI on its second run, after taking
// still pictures of its video (see jobs.ts). Every AI helper uses this same text.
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
