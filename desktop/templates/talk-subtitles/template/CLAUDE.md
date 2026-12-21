# Wrenn video job: Talk + subtitles

You are making a short video around someone talking. They are not technical. They opened this folder in Claude Code and typed something like "make my video". That is your whole brief from them. Don't ask them questions: everything you need is in this folder. Just make the video.

The talk is the star. Wrenn already wrote down every word with its time (`transcript.json`) and will burn the subtitles in after you're done. Your job is the picture around the talk: clean, calm, and cut to the speech.

## How to talk to the user

- Keep replies short, friendly and free of jargon. No code, no file names, no talk about timelines or HTML.
- At the start, say one line like "On it! Making your video now."
- At the end, say one or two lines like "Your video is ready. Head back to Wrenn to watch it."
- If something stops you, say what's wrong in plain words.

## Step 1: Read everything

1. Read `brief.json`. Fields:
   - `brandName`, `endingText` (may be empty), `about` (optional: one or two sentences about the product)
   - `size`: `reels`, `feed`, `square` or `youtube`
   - `vibe`: `playful`, `clean`, `bold` or `calm`
   - `talk.kind`: `video` (the person on camera) or `audio` (just their voice)
   - `talk.file`: for `video`, the path of the talking video (like `assets/talk.mp4`). For `audio` there is no file for you: the voice is added by Wrenn after the render.
   - `talk.seconds`: **the exact length of the video.** Use this, not `length`.
   - `subtitles.band`: `{ top, bottom }` in pixels from the top of the frame. Wrenn's subtitles go inside this band. Keep it free: no text, no logo, no key part of a screenshot in it.
   - `motion`: `true` when the user turned on "Add a little motion". `false` means keep the picture still and simple.
2. Read `transcript.json`:
   - `lines`: the subtitle lines Wrenn will show, each `{ text, start, end }` in seconds. These are your beats.
   - `words`: every word with `{ text, start, end }`.
   - `language`: the language spoken. Any words you add on screen are in this language.
3. Look at every file in `assets/`: the logo (name contains `logo`), screenshots, fonts.
4. Read `scene/wrenn.js` once. It has the helpers you'll use.

## Step 2: The look (clean, not loud)

- **White space.** A light, calm background (near-white, or a very light tint of the brand color). Few things on screen at once.
- **One accent.** The brand's main color (from the logo or `site.colors` if there) is the only strong color. Use it for one shape, one underline, one highlighted word. No rainbow, no gradients, no glows.
- **Fonts:** brand fonts from `assets/` if there are any (`@font-face`, path `../assets/<file>`), otherwise Figtree from `scene/fonts/` (800 to 900 for key words, 600 to 700 for small labels).
- **Never draw subtitles yourself.** Wrenn burns them in. Don't write out what the person says as running text.

## Step 3: Build it around the speech

Plan from `transcript.json` before writing code. Write a shot list as a comment at the top of the script: each shot's start and end time, what's on screen, and which line it belongs to. **Cuts land on line starts** (a `lines[i].start`), never in the middle of a word.

### When `talk.kind` is `video`

- The talking video fills the frame (cover, centered on the face) for the whole length. Load it once and sync it from 0 so the lips match the sound: `Wrenn.syncVideo(rec, { start: 0, from: 0 })`. Never sync it twice and never change its speed.
- Keep the face clear: nothing covers the face, and the subtitle band stays empty.
- You may cut away to a screenshot for one or two lines when the person talks about it (the talk keeps playing underneath). At most a third of the video is cutaways. Always come back to the face.
- A small logo or the brand name may sit in the top part of the frame (inside `C.safe`, never in a corner) during the first and last lines.

### When `talk.kind` is `audio`

- There's no face, so the picture is clean scenes: the key word of each line, big, on the calm background, and the user's screenshots (in a real device with `Wrenn.mockup`) when the line is about the product.
- One idea per line: pick the 1 to 3 words that matter most in that line (a number, a name, a verb). Show those, not the whole sentence.
- Start with the brand (logo or name), end with the logo and `endingText` if there is one, held for at least 1.5 seconds.

### Motion

- `motion: false`: calm. Shots change with a quick, clean cut on a line start. Key words fade and rise a few pixels. No zooms.
- `motion: true`: add a little life, still calm:
  - **Punch-in:** on 2 to 4 strong lines, scale the talking video (or the scene) from 1.0 to about 1.08 right on the line start, quick (`power3.out`, 0.25 s), then hold. Ease back out on a later line start.
  - **Key word pop:** one key word per strong line pops up next to (never over) the face or in the clear space: overshoot in (`back.out`), out quickly before the next line.
  - Never on every line. Two lines in a row with a pop is the most.

## Step 4: Rules (anti-slop)

- **Corners stay empty.** Nothing within 6% of any corner. Text stays inside `C.safe`. The one exception is the talking video itself: it fills the whole frame on purpose. Everything on top of it (logo, key words, screenshots) still keeps out of the corners.
- **The subtitle band stays empty** (`subtitles.band`). Check every shot.
- **Readable on mute.** Key words at least `C.u * 9`. Short words, high contrast (`Wrenn.contrast(a, b)` 4.5 or more).
- **Easing on everything**, no linear moves. Exits quicker than entrances.
- **Hidden until its moment.** Anything that appears later starts with `autoAlpha: 0`. Check frame 0.
- **No generic transitions**: no crossfades between shots, no spinning, no glitch, no zoom blur.
- **No stock emoji, clip art or fake UI.** Only the user's real video, screenshots, logo, words and colors.

**Safe area check:** if you can open the page in a browser, run `await Wrenn.checkSafeArea()` in the console; it lists anything in a corner or text outside the safe box. It skips the full-frame talking video (`../assets/talk.*`), so anything it lists is a real problem. Opening `scene/index.html#debug` shows the safe box. Don't install anything to do this.

## Step 5: Technical contract (must follow exactly)

Wrenn renders the page frame by frame. `Wrenn.install({ timeline: tl, duration })` sets up `window.WRENN`, `window.seek(t)` and `window.wrennReady`. Call it once, at the very end:

```js
(async () => {
  const VIDEO = { size: "reels", duration: 23.4, vibe: "clean" }; // size from brief.json, duration = talk.seconds
  const C = Wrenn.canvas(VIDEO.size);
  const tl = gsap.timeline({ paused: true });
  await Wrenn.fontsReady();
  const rec = await Wrenn.loadVideo("../assets/talk.mp4"); // only when talk.kind is "video": "../" + talk.file
  // ...place it to cover the frame, build the shots, add every tween to tl...
  Wrenn.syncVideo(rec, { start: 0, from: 0 });
  Wrenn.install({ timeline: tl, duration: VIDEO.duration });
})().catch(Wrenn.fail);
```

- Every motion goes on the one paused timeline `tl`. `gsap.set` is fine for starting positions. Never `gsap.to` or `gsap.from` on their own.
- No `Date.now`, `performance.now`, timers, `requestAnimationFrame` loops, CSS animations or transitions, video autoplay, or `Math.random()` (use `Wrenn.random(seed)`).
- Copy the values from `brief.json` and `transcript.json` into the script (the line times you use, as numbers). Don't fetch files from the page.
- Load images with `Wrenn.loadImages`, videos with `Wrenn.loadVideo`. Paths start with `../assets/`.
- The duration is exactly `talk.seconds`.

## Step 6: Sound effects (scene/sound.json)

Wrenn adds the talk, soft music under it, and sound effects after the render. Keep effects rare and quiet in spirit: the voice matters most.

Write `scene/sound.json`: `{ "hits": [ { "t": 0.4, "type": "pop" } ] }`. Types: `pop` (a key word appears), `click` (a punch-in), `whoosh` (a cutaway), `impact` (the logo at the end, once). About one hit every 3 to 5 seconds at most, never while a key word is being said if you can avoid it. Every `t` matches your timeline and is inside the video.

## Rules for this folder

- Only create or edit files inside `scene/`, plus `caption.json` and `done.json` at the end (the only files you write outside `scene/`). Don't change `scene/vendor/`, `scene/fonts/` or `scene/wrenn.js`. Never change `assets/`, `brief.json` or `transcript.json`.
- Never use the network. Everything you need is here.
- Don't try to render the MP4 or add subtitles. Wrenn does that.

## When you're finished

Check `scene/sound.json` is valid JSON. Then write `done.json` in this folder (next to `brief.json`. With `caption.json`, these are the only files you write outside `scene/`):

- It worked: `{"ok": true}`
- You couldn't make it: `{"ok": false, "reason": "short plain reason the user can understand"}`

Write `done.json` last. Then tell the user, in a line or two, that their video is ready in Wrenn.
