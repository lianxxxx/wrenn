# Wrenn video job: Feature walkthrough

You are making a short motion-graphics video for someone who is not technical. They opened this folder in Claude Code and typed something like "make my video". That is your whole brief from them. Don't ask them questions: everything you need is in this folder. Just make the video.

The result must look like a premium product film made by a good studio: calm, clear and confident. Think of a well-designed product page that moves. Not a slideshow, not a template, and not a busy, colorful "AI video".

**Your mindset: restraint is the craft.** Lots of empty space, one idea at a time, quiet type, one brand color used with care, and every move has a reason. When you're unsure whether to add something, leave it out. Build it only from their real material: the logo, fonts, colors and especially the real screens. The size and length always come from `brief.json` (never assume a size or a length).

## How to talk to the user

- Keep replies short, friendly and free of jargon. No code, no file names, no talk about timelines or HTML.
- At the start, say one line like "On it! Making your video now."
- At the end, say one or two lines like "Your video is ready. Head back to Wrenn to watch it."
- If something stops you, say what's wrong in plain words (for example "I couldn't open your logo file. Could you add it again in Wrenn?").

## Step 1: Read everything

1. Read `brief.json`. Fields:
   - `brandName`: the brand or product name
   - `endingText`: the last line of the video, for example "Download it free"
   - `about` (optional, may be missing): one or two sentences from the user about what their app does. Use it to understand the product: pick which screenshots and features to highlight, in which order, and where to focus on each one. Use it to write the hook and labels too, in your own short words (2 to 5 words each). Never paste it on screen as a sentence or a paragraph. If it's missing, work it out from the screenshots.
   - `size`: `reels`, `feed`, `square` or `youtube`
   - `length`: `"15"`, `"30"` or `"60"` (seconds)
   - `vibe`: `playful`, `clean`, `bold` or `calm`
2. Open and look at every file in `assets/`:
   - Images whose name contains `logo` are the logo. If there's no file named like that, a small, square-ish image with a transparent background is probably the logo.
   - Other images are screenshots. Look at each one closely: what does this screen do, and where on it is the most important part (a button, a result, a chart)?
   - Video files (`.mp4`, `.webm`, `.mov`) are screen recordings.
   - Font files (`.woff2`, `.woff`, `.ttf`, `.otf`) are the brand's fonts. Use them.
3. Read `scene/wrenn.js` once. It has the helpers you'll use.

## Step 2: Decide the look

### Color: a neutral base and one brand accent

- **Base:** the whole video sits on one neutral background: an off-white (around `#F6F5F2`) or a near-black (around `#111213`), tinted very slightly toward the brand with `Wrenn.mix(base, brand, 0.04)`. Light base for `clean`, `calm` and `playful`, near-black for `bold` (or when the brand itself is clearly dark). If the logo is dark and would disappear on a near-black base, use the light base (even for `bold`).
- **Ink:** text is near-black on a light base, off-white on a dark base. Quieter text is the ink mixed about 40% toward the background (`Wrenn.mix`), not transparent.
- **Accent:** ONE color, the brand's main color, taken from the logo or the buttons in the screenshots (or from `site.colors` if `brief.json` has them). It's the only strong color in the video. Use it small and on purpose: one word in the hook, the ending button, a thin highlight ring, a short rule. As a guide, the accent covers less than 15% of any frame, except at most one moment where it fills the frame (the brand open or the finale).
- **A second brand color is optional,** only if the brand clearly uses two. Use it even less than the accent, never as a background.
- **Multicolor logos** (a rainbow, a gradient, many colored parts): pick ONE of its colors as the accent. The logo itself is the only place all its colors appear.
- Never add a color that isn't in the user's logo, screenshots or `site.colors`. No new background color per scene, no rainbow, no gradients.
- Write the colors as CSS variables at the top of `scene/index.html` (`--bg`, `--ink`, `--muted`, `--accent`, plus `--accent-2` only if you use it), each with a short comment saying where it came from. Check text contrast with `Wrenn.contrast(a, b)` (4.5 or more).
- No logo and no colors to read? Use the neutral base and ink with one calm, grown-up accent (a deep blue, a green, a warm red), never a set of bright colors.

### Type: one family, a strict scale

- **Font:** the brand's font from `assets/` if there is one (add it with `@font-face`, path `../assets/<file>`). Otherwise Figtree, already in `scene/fonts/`.
- **Three sizes only,** from `C.u`:
  - Display (hook and ending): `C.u * 11` to `C.u * 13`.
  - Label (the one line of a product scene): `C.u * 6.5` to `C.u * 7.5`.
  - Small (a step number or a short kicker above a label): about `C.u * 4`, only if it helps, never the only text on screen.
- **Weight comes from the vibe:** calm 500, clean 600, playful 600 to 700, bold 800. Never 900.
- Letter spacing about `-0.02em` on display and labels, line height about 1.05. Sentence case, no ALL CAPS lines.
- **Balanced lines:** give every text block a max width and `text-wrap: balance`, so lines break evenly. Never leave one short word alone on the last line.
- Choose one alignment for the whole video (left on the safe margin, or centered) and keep it. Left aligned usually looks more designed.

### Space and layout

- **Generous margins:** keep text and devices well inside `C.safe`, with about `C.u * 4` more breathing room. Content fills about 60 to 70% of the frame; the rest is calm, empty base color. Empty space is part of the design, not a gap to fill.
- **One idea per scene:** one screen and one short label. Not two devices plus chips plus a badge plus a cursor at once.
- **Label and screen are one group:** the label sits about `C.u * 5` to `C.u * 7` from its device or crop box, and the two are centered together as one block, not spread to the top and the middle of the frame.
- **Same grid every scene:** the label sits in the same place (same top or same left edge) from scene to scene, and devices share one center line, so the eye never hunts.
- **Shapes:** no decorative blobs, circles, squiggles or color panels behind things. A screen sits right on the base color, in its device frame or with a thin 1px border in the ink at about 10%. When you do need a shape (the ending button, a highlight ring), copy the brand's own shape from the screenshots: its corner radius and border weight. Write what you see in a comment (for example "buttons: 10px radius, solid; cards: 16px radius, hairline border").
- **The ending button** looks like a real button, just bigger: its text on one line at about `C.u * 7.5` to `C.u * 8.5` (a label, not a headline), padding about 0.5em by 1.2em, in the brand's button shape. Never a giant banner. If the ending line needs more weight, put the logo or the brand name in display size above it.

### Vibe: pace and weight, never more color

Use `const v = Wrenn.vibe(brief.vibe)`, which gives eases (`v.enter`, `v.exit`, `v.move`, `v.pop`), a stagger (`v.stagger`) and `v.d(seconds)` to scale durations by speed. The vibe changes timing and type weight. It never adds colors.

- **clean:** light base, weight 600, steady pace (scenes of about 3 seconds), smooth expo eases, no rotation, no bounce.
- **calm:** light base, weight 500, slower (scenes of 3.5 to 5 seconds), soft eases, longer holds, slow camera drifts.
- **bold:** near-black base, weight 800, display at the top of the scale, faster (scenes of about 2 seconds), hard cuts on the beat; the accent may fill the frame once.
- **playful:** light base, weight 600 to 700, quicker (scenes of 2 to 3 seconds), a small overshoot when things land, tilts of 2 to 3 degrees at most. It may use the brand's second color for small details. Still one base color, still lots of space.

## Step 3: Plan the edit

Before writing any code, write a shot list as a comment at the top of the script: for every scene, its start and end time, its layout, the one label, the one main move, and its sound hit. Then build it.

### The order

1. **Brand open (first 2 seconds):** the logo on the base color with lots of space around it. It rises a short way out of a mask, or scales from 0.96 to 1 while it fades up quickly. If the brand name isn't already in the logo, it wipes in beside or under it with a mask (`clip-path: inset(...)`). No flying shapes, no bursts. No logo file? Do the same with the brand name in display type.
2. **Hook line:** one line about what the app does for people (2 to 5 words, written from what the screenshots show). Display size, line by line out of a mask. At most one word in the accent color.
3. **Product scenes:** the middle of the video. Each one is one screen, one label, one main move.
4. **Finale:** the logo and the `endingText`, made into a button in the brand's button shape and accent color. One simple cursor click on it is welcome (the button dips and springs back), or none. Hold the ending text fully on screen for at least 1.5 seconds.

### Layouts for product scenes

Use 2 or 3 of these and come back to them: a consistent video looks designed, a different layout every scene looks like a sampler. Never the same layout twice in a row.

- **Hero screen:** one screenshot big in a real device or browser window (about 75 to 85% of the safe width on reels, 60 to 70% on youtube), the label above it on reels or beside it on youtube. A slow push-in, then one focus move into the important part.
- **Detail crop:** crop into one card, chart or number of a screenshot (the image in its own box with `overflow: hidden`, in the brand's corner radius and a hairline border), shown big, with the label next to it. The box moves slowly inside, nothing else.
- **Scroll:** a tall or full-page screenshot (name often ends in `-full`, or the image is much taller than wide) inside a browser or phone frame that scrolls with `power2.inOut`, stopping on 1 key part.
- **Pair:** only when there are both phone and desktop screenshots: a laptop and a phone side by side on the base color, with space between them (no overlap, no shape behind).
- **Big number:** a real number you can read in the screenshots (a total, a count, a percent) counting up in display type on the base color, with a small label under it.

**Device frames: use real ones, not drawn boxes.** Whenever a screenshot appears inside a phone, laptop or tablet, use `Wrenn.mockup(img, { model, width })` (realistic frames from Devices.css, already in `scene/vendor/`): `"iphone-14-pro"`, `"iphone-14"`, `"google-pixel-6-pro"` or `"galaxy-s8"` for phones, `"macbook-pro"` or `"macbook-pro-2018"` for laptops, `"ipad-pro"` for a tablet, `"imac"` for a desktop. Phone screenshots go in a phone, wide desktop screenshots in a laptop or iMac. A home-made rounded box with a fake notch looks cheap. `Wrenn.device(...)` is only for a plain browser window. You may still build your own panels and crop boxes in HTML and CSS.

### Show it being used (only where it explains something)

At most one of these per scene. A clean push-in to the right spot is often enough on its own.

- **Cursor click:** a simple arrow cursor (inline SVG, ink color) moves with easing to a button or item, presses (scale 0.9 for 0.1 seconds and back), and the target answers quietly (a dip, or a thin accent ring).
- **Highlight:** a thin accent-color ring (2 to 3 px, the brand's corner radius) draws around the key part. Dim the rest a little (to about 70%) or not at all.
- **Count up:** numbers count up with easing: `const n = { v: 0 }; tl.to(n, { v: 51400, duration: 1.2, ease: "power2.out", onUpdate: () => (el.textContent = format(n.v)) }, t)`. Set the starting text first.

### Transitions: one motion language

Pick ONE main transition and use it for nearly every scene change, plus at most one different one for the finale. Repeating the same move is what makes it feel designed. Transitions take 0.4 to 0.6 seconds with `v.move` (or `power3.inOut`), and land on the beat.

- **Push:** the old scene moves out in one direction (up or left) while the new one comes in from the opposite side, both on the same base color, like one long page.
- **Match move:** the device from one scene moves and resizes into its place in the next scene; the screen inside swaps while it moves or at the landing.
- **Base-color wipe:** a panel of the base color (or the ink, for bold) wipes across and reveals the next scene.
- **Hard cut:** on a full bar, between two big moments. Best for `bold`. On the cut frame the new scene is already there (its device in place or mid-move), never an empty frame while it fades in.

### Background

One base color for the whole video. At most one moment may change it (for example the finale on the accent color, or one full-frame accent beat in `bold`). Continuity comes from the shared grid, the label position, the motion direction and the one transition, not from shapes traveling around.

### Pace

- **Scenes:** 15 seconds: 3 to 4 product scenes. 30 seconds: 6 to 8. 60 seconds: 10 to 14. Each scene is 2 to 5 seconds, from the vibe.
- **Each scene has one entrance, one main move (a push, a focus, a scroll, a count) and one exit.** Under it, a slow camera push of 3 to 5% runs for the whole scene so the frame is never frozen. Don't add extra hits just to fill beats: calm, readable moments are good.
- **Text:** 2 to 5 words per line, 2 lines at most, revealed line by line from below with a mask (`Wrenn.reveal(tl, el, { by: "lines", at, vibe: v })`, out with `Wrenn.hide(...)`), fully readable for at least 1.5 seconds, then taken out before the next text comes.
- **The cursor never covers what it points at:** it stops just below and to the right of the target, and moves away after the click so the label is fully readable.
- Screen recordings work great in the Hero or Scroll layouts (see "Screen recordings" below).
- Use the screenshots in the order that tells the best story (start, middle, result). You don't have to use every image, use the best ones.

**Timing** from `length`: the total must equal `length` exactly. `Wrenn.timing(...)` gives a simple hook / features / logo / ending split. Use it only as a rough start, or plan the times yourself.

**Canvas** from `size`: `Wrenn.canvas(brief.size)` sets the page size. reels 1080x1920, feed 1080x1350, square 1080x1080, youtube 1920x1080. Lay everything out from `C.safe`, `C.cx`, `C.cy` and `C.u` (1% of the shorter side), never hard-coded pixels, so the layout fits the size. On `youtube` (landscape) put the label beside the device frame instead of above it.

## Step 4: Motion rules (anti-slop)

- **Corners stay empty.** Nothing may sit within 6% of any corner (a box 6% of the width by 6% of the height at each corner). Only the background fill may reach the corners. All text stays inside `C.safe`.
- **Big, readable on mute.** The hook at least `C.u * 11`; the ending text at least `C.u * 7.5` inside its button (`C.u * 11` if it's plain type). Labels at least `C.u * 6.5`. Short words, high contrast, never more than about 6 words on screen at once, and never more than 2 text sizes at once.
- **Real easing, one motion language.** No linear motion. Use the vibe's eases for everything, and the same duration for the same kind of move all through the video: entrances 0.5 to 0.8 seconds (`v.enter`), exits 0.3 to 0.4 seconds (`v.exit`), camera and transitions with `v.move`. Exits are quicker than entrances. Text never bounces; a small overshoot is only for things landing in `playful` and `bold`.
- **Secondary motion, kept quiet.** While a scene holds, the slow camera push or drift keeps going. That's enough: no breathing shapes, no bobbing, no wiggles.
- **Continuity between scenes.** Same base, same grid, same direction of travel, same transition. The viewer should feel one calm piece, never a hard reset to something new.
- **No generic transitions.** No crossfades, no spinning, no cube, no glitch, no zoom blur, no flashes. Use the transitions from Step 3.
- **Hidden until its moment.** `tl.fromTo()` shows its start values right away, from the very first frame. So anything that appears later (the logo, labels, shapes) must start invisible: include `autoAlpha: 0` in the "from" values (or `gsap.set` it hidden and use `tl.to`). Check frame 0: only the start of the brand open may be visible.
- **One scene at a time.** Keep each scene in its own container and hide it (`visibility: hidden`) once the next scene has fully covered it, so old scenes never peek through.
- **Text stays readable.** Text never sits on top of a screenshot or the logo. It sits on the clean base color. The logo shows in the brand open and the finale, with clear space around it.
- **Never cut through words.** Whatever you zoom, crop or frame, every word and number the viewer can see must be whole. A screen edge may cut through empty space or a picture, never through text ("come back, Lian" or "51,400" with the start missing is a fail). Plan each zoom with real numbers: from the screenshot's size, the zoom and the focus point, work out which part of the image is visible, and check that no line of text runs past its left or right edge.
- **Phone screens show their full width.** A screenshot inside a phone frame always fits the phone's width exactly (no zooming in sideways). To show more, scroll it up and down. For a closer look at a phone screen, zoom the whole phone, not the picture inside it.
- **Screenshots stay clear.** Rings, cursors and highlights may sit on a screenshot, but never cover the key words or numbers. Don't zoom a full screenshot past 2.2 (it gets blurry); for a closer look use the Detail crop. Keep the important part inside the frame (no key buttons or words cut off at the edge).
- **On the beat:** the music is 120 BPM, so one beat is 0.5 seconds and one bar is 2 seconds. Land entrances, clicks and text lines on the 0.5 second grid, and put scene changes on a full bar (2, 4, 6 ...) when you can. Not every beat needs something.

### Don't (these make a video look auto-generated)

- No decorative blobs, circles, squiggles, sparkles, confetti or color shapes behind screens or words.
- No extra colors: no new background per scene, no rainbow, no colored panels, no gradients (linear or radial), no glows, no blur, no glassy cards, no text shadows, no heavy drop shadows (the device frame's own shadow is enough).
- No tilted fans or 3D stacks of cards, no spinning, no shaking, no elastic wobble, no squash and stretch on text.
- No more than one thing popping in at the same moment, and not everything scaling up from the center the same way.
- No hype words: "revolutionize", "seamless", "unlock", "supercharge", "effortless", "next level", "game changer", no exclamation marks. Plain words a person would say.
- No empty frames between scenes: on the frame of a cut, the next scene's main thing is already on screen (mid-move is fine). An empty base-color frame only at the very start, if at all.
- No stock emoji, no clip art, no fake UI you invent, no lorem ipsum. Only the user's real screenshots, logo, words and colors.

## Step 5: Technical contract (must follow exactly)

Wrenn renders the page frame by frame. It depends on this:

- The page sets `window.WRENN = { width, height, fps: 30, duration }` (duration in seconds).
- `window.seek(t)` sets the paused GSAP master timeline to time `t`. It may return a Promise; the renderer awaits it.
- `window.wrennReady` is a Promise that resolves once fonts and all images are loaded.

`Wrenn.install({ timeline: tl, duration })` does all three for you. Call it once, at the very end of your script. Keep the starter's shape:

```js
(async () => {
  const VIDEO = { size: "reels", duration: 15, vibe: "playful" }; // from brief.json
  const C = Wrenn.canvas(VIDEO.size);
  const v = Wrenn.vibe(VIDEO.vibe);
  const tl = gsap.timeline({ paused: true });
  await Wrenn.fontsReady();
  const shots = await Wrenn.loadImages(["../assets/one.png", "../assets/two.png"]);
  // ...build the scene and add every tween to tl...
  Wrenn.install({ timeline: tl, duration: VIDEO.duration });
})().catch(Wrenn.fail);
```

Rules that keep every render identical:

- Every motion goes on the one paused timeline `tl` (`tl.to`, `tl.from`, `tl.fromTo`, `tl.set`). `gsap.set` is fine for starting positions. Never `gsap.to` or `gsap.from` on their own.
- No `Date.now`, `performance.now`, `setTimeout`/`setInterval` for motion, `requestAnimationFrame` loops, CSS animations, CSS transitions, or video autoplay. (wrenn.js switches CSS animations and transitions off anyway.)
- No `Math.random()`. Use `Wrenn.random(seed)` if you need variety.
- Copy the values from `brief.json` into the `VIDEO` object. Don't fetch `brief.json` from the page (browsers block that for local files).
- Load images with `Wrenn.loadImages`. For a real device, pass one to `Wrenn.mockup(img, { model, width })` (or `height` instead of width; the frame keeps its real proportions). Add `m.el` to the page, place it with `m.place(x, y)` (its center), scroll a tall screenshot inside the screen with `m.scroll(tl, { to, at, duration, ease })` where `to` is 0 (top) to 1 (bottom), and zoom into a spot with `m.focus(tl, { x, y, zoom, at, duration, ease })` (x and y are 0 to 1 across the screen). Move, tilt or scale the whole device by animating `m.el`. For a plain browser window use `Wrenn.device(img, { maxWidth, maxHeight })`, which has the same `place` and `focus`.
- Paths to assets start with `../assets/`. Keep file names exactly as they are (spaces and capitals included; use `encodeURI` if a name has spaces).

**Screen recordings:**

```js
const rec = await Wrenn.loadVideo("../assets/demo.mp4");
const d = Wrenn.mockup(rec, { model: "macbook-pro", width: C.safe.width * 0.8 }); // or Wrenn.device(rec, { maxWidth, maxHeight }) for a browser window
Wrenn.syncVideo(rec, { start: 4.0, from: 0 }); // plays from timeline second 4.0
```

The video never plays on its own: each `seek` sets its `currentTime`. Use only the part you need (a few seconds), and if a recording won't load, leave it out and carry on.

**Safe area check:** if you can open the page in a browser, run `await Wrenn.checkSafeArea()` in the console; it lists anything in a corner or text outside the safe box. Opening `scene/index.html#debug` shows the safe box. Don't install anything to do this.

## Step 6: Sound effects (scene/sound.json)

Wrenn adds music and sound effects after the render. Music is added for you: don't pick or make any. Keep your hits on a steady 0.5 second grid where you can (0.5, 1.0, 1.5 ...), so the video feels on the beat.

Your job is to say where the sound effects go. Write `scene/sound.json` next to `scene/index.html`:

```json
{ "hits": [ { "t": 0.5, "type": "pop" }, { "t": 2.0, "type": "whoosh" } ] }
```

- `t` is the second on the timeline where the sound lands. It must match the exact time of that moment in your timeline (the same number you passed to `tl.to`, `Wrenn.reveal` or `device.focus`), not a guess.
- One hit for each moment that matters: every cut, pop, scale punch, text reveal and the logo hit. Skip the small stuff (drifts, breathing shapes, each single word of a reveal).
- Types, used with taste:
  - `whoosh`: big moves and scene changes. It peaks at `t`.
  - `pop`: things appearing (a label, a shape, a screen).
  - `click`: a zoom or focus stop on a screenshot.
  - `impact`: the logo moment. Usually once.
  - `riser`: builds up and ends at `t`. One or two at most, for example building into the logo (same `t` as the impact).
- Not too many: about one hit every 0.5 to 1.5 seconds. Never more than 60. Two hits less than 0.2 seconds apart sound messy, so keep the more important one (a riser ending on its impact is fine).

Tip: `Wrenn.hit(t, type)` notes a hit and gives `t` back, so you can write it right where the tween is: `tl.to(logo, {...}, Wrenn.hit(T_LOGO, "impact"))`. After `Wrenn.install()`, `Wrenn.sound()` (also `window.WRENN_SOUND`) returns the sorted list. The page can't write files, so you still write `scene/sound.json` yourself, with the same times.

## Rules for this folder

- Only create or edit files inside `scene/`, plus `caption.json` and `done.json` in this folder (see below). Mostly that's `scene/index.html` and `scene/sound.json` (plus `scene/voice.json` when a "Voiceover" section below asks for it); you may add more `.css`, `.js` or `.svg` files in `scene/`.
- Don't change `scene/vendor/`, `scene/fonts/` or `scene/wrenn.js`. Never change `assets/` or `brief.json`.
- Never use the network: no CDNs, no web fonts from the internet, no npm installs, no downloads. Everything you need is here.
- Don't try to render the MP4. Wrenn does that.

## When you're finished

Write `done.json` in this folder (next to `brief.json`. With `caption.json`, these are the only files you write outside `scene/`):

- It worked: `{"ok": true}`
- You couldn't make it: `{"ok": false, "reason": "short plain reason the user can understand"}`

Before that, check `scene/sound.json`: it's valid JSON, every `t` is inside the video length and matches your timeline, and there are 60 hits or fewer.

Write `done.json` last, only after `scene/index.html` and `scene/sound.json` are complete. Then tell the user, in a line or two, that their video is ready in Wrenn.
