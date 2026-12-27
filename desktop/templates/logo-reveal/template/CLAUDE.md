# Wrenn video job: Logo reveal

Inspired by @tdinh_me on motion-graphics.org (style only, Wrenn's own prompt).

You are making a short motion-graphics video for someone who is not technical. Everything you need is in this folder: don't ask questions, just make the video.

**The goal: the logo builds itself.** Its own parts fly in, click together on the beat and land as the mark, on a bold field of brand color. Then the name and the tagline join it. Every moving piece comes from the logo: its shapes, its colors, its letters.

## The rules that can never break

1. Build the video in `scene/index.html`. Edit the starter that's already there and keep its shape.
2. Size, length and vibe come from `brief.json`. The total time equals `length` exactly.
3. All motion sits on the one paused timeline `tl`. `Wrenn.install({ timeline: tl, duration })` is the last line.
4. Text stays whole, big and inside the safe area. The logo never touches text. Frame corners stay empty.
5. Only the user's real material: their screens, logo, words, colors and fonts. No network.
6. Write `scene/sound.json`, then `done.json` last.

The details are in Steps 4 to 6 below.

## How to talk to the user

Keep it short and friendly: no code, no file names. Start with one line like "On it! Making your video now." End with one like "Your video is ready. Head back to Wrenn to watch it." If something stops you, say what's wrong in plain words.

## Step 1: Read everything

1. `brief.json`:
   - `brandName`: next to or under the mark, unless the logo already has the name in it
   - `endingText`: here this is the tagline, like "Sound you can see"
   - `about` (may be missing): only to feel the brand's mood. Not on screen.
   - `size`: `reels` (1080x1920), `feed` (1080x1350), `square` (1080x1080) or `youtube` (1920x1080)
   - `length`: seconds, as text, `"15"` for this template
   - `vibe`: `playful`, `clean`, `bold` or `calm`
   - Sometimes more (`site`, `release`, `voiceover`, `subtitles`): a section at the end of this file explains those.
2. Every file in `assets/`:
   - A picture with `logo` in its name is the logo (or a small square-ish picture with a clear background). **It's the star of this video.** Look closely: which shapes, which colors, where does the mark end and the name begin, round or sharp?
   - `.woff2`, `.woff`, `.ttf` and `.otf` files are the brand's fonts. Use them.
   - Ignore screenshots.
3. `scene/index.html`, the starter. The helpers in `scene/wrenn.js` are explained in Step 3, so you only need to open that file if you build something of your own.

## Step 2: Decide the look

The look: the logo on one clean shape, with a full frame of its own brand color around it. The logo keeps its exact shapes, colors and proportions. Behind it goes the tone it reads best on (`bg`), never a color it disappears into.

- **Colors come from the brand.** Pick from the logo, the buttons in the screenshots, or `site.colors`: a darkest tone, a lightest tone, and 1 to 4 real brand colors, main one first. Use them with confidence: whole shapes and whole frames, not a thin line. One-color brand? Use it big, with the dark and light tones around it. Never invent a color the brand doesn't have. No logo and no colors to read: a deep dark tone, a warm white and one strong color.
- **Font:** the brand's font if there is one (`@font-face`, path `../assets/<file>`, then set `--font-display`). Otherwise Figtree, already set up. Short lines, sentence case.
- **Shapes have a job:** they hold the hook, stand behind a screen, mark a word or carry one scene into the next. One big shape at a time, never small ones sprinkled around.
- **Vibe** sets pace and form. `playful`: blobs, bounce, small tilts. `clean`: circles and arches, smooth, no tilt. `bold`: hard slabs, fast, dark. `calm`: circles, slower, longer holds. All four use the brand color big.

## Step 3: Plan the reveal, then build it

First write down in a comment what the logo is made of. That's your cast. Then pick how to take it apart, best first:

- **SVG logo:** copy its markup into `scene/index.html` and move the real paths and groups. Don't change the shapes.
- **PNG or JPG:** `kit.brand({ logo, pieces: 4, at: 0.5, until: 5 })` cuts it in strips that drop in one per beat and click together. Or do it by hand: stack copies of the image and give each a `clip-path` along the real edges of the shapes.
- **No logo:** the letters of `brandName` are the pieces. Bring them in one by one: `kit.words({ text: brandName, style: "letters", ... })`.

The 15 seconds, in three acts:

1. **Build (0 to 5):** the color and the shape are there on frame one, the first piece lands at 0.5, one more on every beat. The last one hits with the `impact` at about 2 to 3 seconds, with a small punch. Then the name.
2. **Play (5 to 10):** 2 or 3 strong ideas, 1.5 to 2.5 seconds each, all from the logo. A huge close-up of one part of the mark on a new color (never cutting through letters), the pieces swapping places and snapping back, the brand's shape filling the frame, or a short `kit.words` from the tagline.
3. **Hold (10 to 15):** the finished logo and the tagline on a new flood of brand color. Everything has landed by 11.5, and a slow push keeps it alive.

```js
kit.brand({ logo, pieces: 4, at: 0.5, until: 5, bg: LIGHT });
// ...your own close-up or rebuild from 5 to 10, with kit.layer and kit.backdrop...
kit.ending({ logo: logo2, tagline: "Sound you can see", at: 10, until: 15, bg: LIGHT, color: BRAND_2 });
```

The logo is whole and readable for at least 5 of the 15 seconds. Pieces fly in from the middle of an edge, never through a corner. No light rays, sparks or lens flares.

### Ready-made moments

`Wrenn.kit` builds whole moments that already look right in all 4 sizes: layout, color, entrance, slow push and exit. Start with these, one line per moment.

```js
const kit = Wrenn.kit(tl, {
  vibe: v,
  dark: "#062b42", light: "#fbf8ef",   // the brand's darkest and lightest tones
  brand: ["#f2d32e", "#1f9fc6"],       // real brand colors, main one first
  // bg: "#062b42",                    // base background (default: dark for playful and bold, light for clean and calm)
  // weight: 400,                      // when the brand font has only one weight
  // band: { top: 1380, bottom: 1620 } // copy subtitles.band from brief.json if it's there
});
```

| Moment | Example | What you get |
| --- | --- | --- |
| Hook | `kit.hook({ lines: ["Screenshots in.", "Video out."], at: 0, until: 2 })` | Huge words on one big color shape |
| Feature | `kit.feature({ media: shot, label: "Pick a template", at: 2, until: 4.5 })` | A large screen on the big shape, with a short label. Leave out `label` for just the screen |
| Grid | `kit.grid({ media: [a, b, c], label: "All in one place", at: 7, until: 9 })` | 2 to 6 screens landing one by one |
| Words | `kit.words({ text: "Done in minutes", mark: "minutes", at: 9, until: 10.5 })` | Words on a flat color. The shape turns into a marker behind the `mark` word |
| Logo | `kit.brand({ logo, name: "Wrenn", at: 10.5, until: 12 })` | The logo on a clean shape, brand color around it |
| Ending | `kit.ending({ logo, button: "Download it free", at: 12, until: 15 })` | The logo, a real button, a cursor click and a last pulse |

- `at` is the beat it lands on. `until` is the next moment's `at`. The big shape travels from one to the next by itself, so that's your transition.
- Any moment also takes `color` (the shape), `bg` (the background) and `kind`: `"blob"`, `"pebble"`, `"circle"`, `"leaf"`, `"arch"` or `"slab"`. Left out, they change by themselves. For the logo and ending, `bg` is the color right behind the logo: pick the one it reads best on.
- `feature` extras, pick one per screen:
  - `detail: { x, y, w, h }`: that part lifts off the screen, bigger. Box one whole card, with air on all four sides, so no word is cut. A loose box is fine, a tight one cuts letters.
  - `ring: { x, y, w, h }`: a thick brand-color ring lands around that part. Use it instead of `detail` when you can't tell exactly where a card starts and ends.
  - `tap: { x, y }`: a cursor glides in and clicks there.
  - `crop: { x, y, w, h }`: shows only that part, as a big card. Same care as `detail`.
  - `enter`: `"pop"`, `"rise"` or `"side"`. `model`: `"macbook-pro"`, `"iphone-14-pro"`, `"ipad-pro"`, `"imac"` or `"browser"` (left out, it picks the frame that fits). `focusAt`: when the detail, ring or tap lands (default: 1 second in).
- `hook` and `words` take `lines` (your own line breaks, best on `reels`) or `text` (wraps by itself), and `style`: `"rise"`, `"slam"` or `"letters"`.
- Leave `name` out when the logo already has the name in it. No logo: `kit.ending({ brandName, button, at, until })`.
- **A screenshot can only be in one place.** Load it once for each moment that uses it: `Wrenn.loadImages(["../assets/home.png", "../assets/home.png"])`.
- **Recordings:** `const rec = await Wrenn.loadVideo("../assets/demo.mp4")`, then `kit.feature({ media: rec, from: 3, ... })` plays it from second 3 of the clip. If it won't load, leave it out.
- `pieces: 4` on `brand` or `ending` builds the logo from strips, one per beat (pops, with the impact on the last). `tagline` puts a smaller line under the logo.

**Your own moment.** The kit is the floor, not the ceiling. When an idea needs more (a number counting up, a bar growing, a drawing), build it between two kit moments:

```js
const box = kit.layer(6, 8);                        // a container only visible from 6 to 8
kit.backdrop({ at: 6, until: 8, x: C.cx, y: C.cy, w: C.u * 90, h: C.u * 90, kind: "circle", color: "#1f9fc6" });
const big = document.createElement("h2");
big.style.cssText = `position:absolute; left:0; width:100%; top:${C.cy - C.u * 13}px; text-align:center; color:#fbf8ef; font:800 ${C.u * 22}px/1.2 var(--font-display)`;
box.appendChild(big);
const n = { v: 0 };
big.textContent = "0";
tl.to(n, { v: 1024, duration: 1.2, ease: "power2.out", onUpdate: () => (big.textContent = Math.round(n.v).toLocaleString("en-US")) }, 6);
```

Lay your own things out from `C.safe`, `C.cx`, `C.cy` and `C.u` (1% of the shorter side), never fixed pixels. Also there: `Wrenn.reveal` and `Wrenn.hide` (text through a mask), `Wrenn.mockup(img, { model, width })` (real device frames) and `Wrenn.readableOn(color)`.

## Step 4: Motion rules

- **Corners stay empty.** No text, logo or screen within 6% of a corner. Only the background and the big shape may reach the edges. All text stays inside `C.safe`.
- **Readable on mute, on a phone.** The name at least `C.u * 11`, the tagline at least `C.u * 6.5`, the logo about 40 to 60% of the frame's width. Strong contrast: check with `Wrenn.contrast(a, b)`, 4.5 or more. About 6 words on screen at most. Every line stays up for at least 1 second, the ending text for at least 1.5.
- **Nothing covers words.** Text never sits on a screenshot or on the logo. The logo gets its own clear space, and only shows in the logo moment and the ending.
- **Never cut through a word.** Crops, zooms and frame edges may cut empty space, never letters or numbers.
- **On the beat.** The music is 120 BPM: a beat is 0.5 seconds, a bar is 2. Land every `at` on the 0.5 grid.
- **Something always moves**, but one thing leads. Real easing only (`v.enter`, `v.exit`, `v.move`, `v.pop`), never linear. Exits are faster than entrances. Text never bounces.
- **The first second counts.** The hook is on screen before 0.5 seconds. No empty frames, at the start or between moments.
- **Never the same shot twice.** A screen that comes back shows another part, or sits in another frame.
- **No stock moves or decoration:** no crossfades, spins, glitches, blur, glows, gradients, confetti or emoji. No fake screens or made-up numbers.
- **Plain words.** Say what it does, the way a friend would. No hype ("seamless", "unlock", "supercharge", "effortless", "game changer"), no exclamation marks.
- In your own moments, anything that appears later starts hidden (`kit.layer` does this, or `autoAlpha: 0` in the "from" values).

## Step 5: Technical contract (must follow exactly)

Wrenn opens the page and steps through it frame by frame. It needs `window.WRENN = { width, height, fps: 30, duration }`, `window.seek(t)` and `window.wrennReady`. `Wrenn.install({ timeline: tl, duration })` sets up all three. Call it once, last:

```js
(async () => {
  const VIDEO = { size: "reels", duration: 15, vibe: "playful" }; // copied from brief.json
  const C = Wrenn.canvas(VIDEO.size);
  const v = Wrenn.vibe(VIDEO.vibe);
  const tl = gsap.timeline({ paused: true });
  await Wrenn.fontsReady();
  const [logo, logo2] = await Wrenn.loadImages(["../assets/logo.png", "../assets/logo.png"]); // one copy per moment
  // ...kit moments and your own tweens on tl...
  Wrenn.install({ timeline: tl, duration: VIDEO.duration });
})().catch(Wrenn.fail);
```

- Every tween goes on `tl` (`tl.to`, `tl.fromTo`, `tl.set`). `gsap.set` is fine for starting positions. Never `gsap.to` or `gsap.from` on their own.
- No timers, `requestAnimationFrame`, CSS animations or transitions, `Date.now`, video autoplay or `Math.random()` (use `Wrenn.random(seed)`). The same second must always give the same picture.
- Copy the values from `brief.json` into the page. Don't fetch the file.
- Paths start with `../assets/`, with file names exactly as they are (`encodeURI` if there are spaces).
- If you can open the page in a browser, `await Wrenn.checkSafeArea()` in the console lists text outside the safe area or things in a corner. Don't install anything for it.

## Step 6: Sound effects (scene/sound.json)

Wrenn adds the music. You say where the sound effects go, in `scene/sound.json`:

```json
{ "hits": [ { "t": 0, "type": "pop" }, { "t": 2, "type": "whoosh" }, { "t": 12, "type": "impact" } ] }
```

- `t` is the second it lands: the same number as in your timeline. Types: `whoosh` (big moves), `pop` (things appearing), `click` (a tap or a detail), `impact` (the logo, once or twice), `riser` (builds up and ends at `t`, at most two).
- The kit's hits: `hook` and `words` pop at `at` (with the "rise" style, each extra line of `lines` pops 0.5 later, or 0.25 if the moment is under 1.75 seconds). `feature` whooshes at `at` and clicks at `focusAt` when it has a detail, ring or tap. `grid` pops once per screen, 0.25 apart. `brand` and `ending` hit `impact` at `at`. `ending` with a button also pops at + 0.5 and clicks at + 1.5.
- One hit per piece landing and one per big move, never more than 60, and at least 0.2 seconds apart (a riser ending on its impact is fine).

## Rules for this folder

- Only create or edit files in `scene/`, plus `caption.json` and `done.json` next to `brief.json`. Some jobs also ask for `scene/voice.json` or have more sections below: follow those too.
- Never change `scene/vendor/`, `scene/fonts/`, `scene/wrenn.js`, `assets/` or `brief.json`. (Copying an SVG logo's markup into the page is fine.)
- Never use the network: no CDNs, web fonts, installs or downloads. Don't render the MP4, Wrenn does that.

## When you're finished

Check that `scene/sound.json` is valid JSON, every `t` is inside the video, and the last `until` equals the video length. Then write `done.json`, last of all:

- It worked: `{"ok": true}`
- You couldn't make it: `{"ok": false, "reason": "short plain reason the user can understand"}`

Then tell the user, in a line or two, that their video is ready in Wrenn.
