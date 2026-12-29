# Wrenn Roadmap

"No prompts. Just render."

Check off each box as you go. Claude: read this file at the start of every session, find the first unchecked step, and remind Lian what's next.

---

## Phase 0: Setup

- [x] Create `motion-app` folder (rename to `wrenn` later if you want)
- [x] Add `CLAUDE.md` and `ROADMAP.md`
- [x] `git init` and first commit
- [x] Add project to Orca
- [x] Push to a new GitHub repo (can stay private until launch)

## Phase 0.5: Install skills and tools

Install at the repo root and COMMIT `.claude/skills` so every Orca worktree gets them. Check each repo's README for the latest install command before running.

- [x] Superpowers (senior engineer workflow: brainstorm, plan, worktrees, TDD, review). Install this FIRST
  `/plugin marketplace add obra/superpowers-marketplace`
  `/plugin install superpowers@superpowers-marketplace`
  Then restart Claude Code. Ponytail was not allowed here at first. Since v2 it is (Lian, 2026-12-29), on new and changed code only

- [x] Impeccable (design rules, anti-slop, `/impeccable audit`, `/impeccable critique`)
  `npx -y skills add pbakaus/impeccable --skill impeccable --agent claude-code`
- [x] Taste skill (premium, adjustable design direction, motion-first)
  `npx skills add https://github.com/Leonxlnx/taste-skill --skill design-taste-frontend`
- [x] Emil Kowalski skills (animation and micro-interaction craft, animation review)
  `npx skills add emilkowalski/skills --skill emil-design-eng --skill review-animations --agent claude-code`
Playwright, img2threejs, React Bits and awesome-design-md can't be set up yet (they need the app, the mascot, or `DESIGN.md` first). They're moved to the step where they're used, so Claude will remind you there.

## Phase 1: Brand

- [x] Domain: no paid domain. Use a subdomain of Lian's portfolio, `wrenn.leyanne.com` (set up later in Phase 6)
- [ ] Optional: check GitHub org/name, TikTok, IG, X handles
- [x] Collect inspo (logos, colors, motion brands you like). Saved in `inspo/INSPO.md`. Lian explains her paper sketches during development
- [ ] **Mascot, app icon and logo** (Lian makes these; Claude does NOT draw or generate them):
  - [x] Mascot: a wren inspired by the **Ibong Adarna** (the Filipino bird whose song changes its colors). Navy body, golden beak and music note, tail of 6 feathers in the 6 blob colors. Draft: `brand/mascot/mascot-transparent-draft.png`
  - [x] App icon: the bird on a cream blob inside a navy squircle. Draft: `brand/mascot/app-icon-draft.png`
  - [x] Trace both as clean SVGs (Figma or vectorizer.ai). Fixes the fringe specks around the note and tail, and gives the icon transparent corners (the draft has black corners)
  - [x] Export the app icon sizes (16, 32, 256, 512px) + `.ico` for Windows (Claude can do this once the SVG exists) Done 2026-12-19: `brand/mascot/mascot.svg`, `brand/mascot/app-icon.svg`, sizes + `.ico` in `brand/mascot/app-icon/`, app uses the new icon
  - [x] Logo draft: `brand/logo/logo-draft.png` (tail + "wrenn" + sound lines), used in the navbar. Still to trace as SVG. Plan was: [colorful tail feathers only, no bird body] + "wrenn" in navy Bubblegum Sans + [music note or the beak sound lines] after the word. Lian makes the tail-only asset (cut it from the traced mascot SVG). Until then, crop the tail from the PNG as a placeholder in the navbar
- [x] Pick brand colors: **Navy** `#023047` (text, headlines, buttons, navbar, footer). Blob colors: red `#D62828`, orange `#F77F00`, lemon `#F3DA2E`, lime `#82B51F`, sky `#8ECAE6`, teal `#219EBC`. Background: cream `#FFF8EC` or white, **decide when building**. Draft brand guide: `inspo/mocks/brand-guide.html` (gitignored)
- [x] Pick fonts (display + body): **Bubblegum Sans** (logo, headlines, blob words) + **Figtree** (descriptions, paragraphs, app UI). Self-hosted WOFF2 in `brand/fonts/` (from Fontsource, OFL license files included). No Google Fonts CDN
- [x] Write Wrenn's own `DESIGN.md` at the repo root (colors, fonts, spacing, components, do's and don'ts) so agents use exact values instead of guessing
  Optional format reference: VoltAgent/awesome-design-md (read only, no install). Do not copy another brand's design

## Phase 2: Design

- [x] Design tokens in code (Tailwind theme: colors, fonts, spacing, radius): `brand/tokens.css`, shared by web/ and desktop/
- [x] Install Playwright in `web/` (once `web/` is set up): `npm i -D @playwright/test` then `npx playwright install chromium`
- [x] Landing page layout: hero, how it works ("Tap. Render. Post."), demo video, download, footer. Done for now: hero, How it works, From photos to video, Made for every feed, FAQ, Download, cloud footer, Privacy and Credits pages, dark mode draft. Visuals that need real app output are placeholders (see Phase 5)
- [ ] Later (after the mascot SVG): install Python + img2threejs (needs the finished mascot). Repo: hoainho/img2threejs (Apache-2.0). Check its README for a project-only install so worktrees get it. Note: result is an approximation, best on clear, simple shapes
- [x] Landing page motion: hero entrance, blob pops, grouped scroll reveals, nav circle draw (CSS + one small component, no React Bits needed so far). The interactive 3D mascot (img2threejs) waits for the mascot SVG
- [x] Run `/impeccable critique` and Emil's animation review on the landing page (fixes committed on the `hero-gallery` branch)
- [x] App screens (real Electron app in `desktop/`, fake data, checked with a code and design review):
  - [x] Setup screen (Claude Code found / not installed / not signed in, optional voiceover key)
  - [x] Home: two ways to start (Make from a template, Edit my video) + "Your videos" list
  - [x] Template picker
  - [x] Options: platform/size, length, vibe
  - [x] Upload assets + details (brand name, ending text), one column
  - [x] Edit my video: upload + Customize (subtitles, cuts, zooms, color, size), automatic by default
  - [x] Generating / progress screen
  - [x] Done screen (preview + open folder)
- [x] Settings screen
- [x] Easier setup screens: "Install Claude Code" and "Sign in" buttons so users never see a terminal (fake for now; real in Phase 4, after Anthropic answers)

## Phase 3: Research (before building the AI part)

- [x] Research report: `docs/research/2026-11-07-phase-3.md` (answer: grey area, ask Anthropic)
- [x] Decision (Lian, 2026-11-07, final): stick with the original concept. Wrenn runs the user's own Claude Code in the background (`claude -p`), the user only clicks ("No prompts. Just render."). Wrenn is Lian's personal side project; if Anthropic ever objects, switch to the user's own API key
- [x] Pick render method: Electron's own Chromium capture + ffmpeg-static (no extra browser to download). Playwright for dev and tests. HyperFrames maybe later (Apache 2.0, not stable yet)

## Phase 4: Build v1

- [x] Render engine proof of concept: 5s HTML animation to MP4 (`desktop/engine/`, Playwright, about 29s to render)
- [ ] Sound: 3 music options for users (free CC0 songs in Wrenn as the default, ElevenLabs Music with their own key, or their own song) + sound effects on the cuts, merged into the MP4. No code-made music (Lian: sounds cheap). Plan: docs/superpowers/specs/2026-11-08-sound-design.md (Built 2026-11-08, waiting for Lian to listen.)
- [x] Check HyperFrames: does it help with sound or with the video editor later? (No for sound, we do the same with ffmpeg. Borrow its timeline ideas for the editor later. docs/research/2026-11-08-hyperframes.md)
- [x] Electron + Vite + React app shell (`desktop/`)
- [x] Playwright tests in `desktop/` (`npm test`: home, template path, music, settings, job checks, sound). See desktop/tests/README.md
- [x] Setup screen: detect Claude Code installed and signed in (real check, `desktop/src/main/claude.ts`)
- [x] First template: feature walkthrough (`desktop/templates/feature-walkthrough/`, examples Lian liked in `examples/`)
  - Source: https://motion-graphics.org/ (gallery + /prompts). Credit every creator and the site in the README and /credits. The site has no license and says prompts belong to their creators: use it for inspiration and write our own prompts, or get the creator's OK before copying a prompt word for word
- [x] Size picker + length picker
- [x] Make my video: Wrenn makes the job folder, runs Claude Code in the background, Wrenn renders the MP4 (Electron capture) into the Videos/Wrenn folder
- [x] Real "Your videos" list and saved settings (setup only once)
- [x] Landing page (`web/`)

## Phase 5: Test

- [x] Make 3 real videos with it (Trackr 2026-11-20, G-Track 2026-11-24, Wrenn's own landing page 2026-11-26)
- [ ] Replace the landing page placeholders with real Wrenn output: hero visual (gallery idea, inspo 11), the demo video. Done 2026-11-24: "From photos to video" plays the G-Track and Trackr videos in iPhone and MacBook mockups; the 4 size frames are labeled outlines
- [x] Test on a fresh Windows laptop (no Node, no dev tools). Done 2026-11-26 by Claude on the installed app: no Node or Git on the PATH, a brand new user, with and without Claude Code, made a video, uninstalled cleanly
- [x] Ask 2 to 3 non-techy friends to try it, watch where they get stuck. Done 2026-11-26 as a first-time-user walkthrough by Claude instead
- [x] Fix the top issues (5 fixes 2026-11-26; the bigger ones are in "From the first-time user walkthrough" under Later)

## Phase 6: Package + Deploy

- [x] Package app with electron-builder (Windows `.exe` first, Mac later). `npm run dist`, see desktop/PACKAGING.md
- [x] Unsigned for v1: "More info, Run anyway" note on the landing page and in the README. Code signing maybe later
- [x] Auto updates via GitHub Releases (electron-updater). Repo must be public for it to work
- [x] Upload installer to GitHub Releases (v0.1.0, 2026-11-26)
- [x] Deploy landing page to Vercel, connect domain (live 2026-11-24 at https://wrenn.leyanne.com, Cloudflare CNAME, DNS only)
- [x] Download button points to latest GitHub Release (`web/src/lib/links.ts`, installer is always `Wrenn-Setup.exe`)
- [x] README: setup guide, screenshots, credits to prompt sources, license (MIT), ElevenLabs terms note

## Phase 7: Launch (optional, when ready)

Lian (2026-11-24): no big launch for now. Let people find it through SEO (Google Search Console + the sitemap). If people find it, great; either way it goes on her CV and portfolio as a side project. The steps below are for later, if she wants to.

- [ ] Make the launch video WITH Wrenn (dogfooding)
- [x] Make repo public
- [x] Footer: point "GitHub" and "Report a problem" to the public repo and its Issues page (they are "#" until then, in `web/src/components/site-footer.tsx`)
- [x] Review the Privacy page (`/privacy`) once Phase 3 confirms how Wrenn runs Claude Code, and the Credits page (`/credits`) so every font, library, prompt source and asset is listed
- [ ] Post on TikTok, X, Reddit, Product Hunt, Facebook dev groups (PH)
- [ ] Collect feedback, plan v2

## Plan after launch

Lian (2026-11-26): after the installer is on GitHub Releases, add one new feature a week (new templates and the ideas in "Later").

Release v1 first, then improve with the features below (Lian, 2026-11-08).

## Later

- Known bug (found 2026-12-19, safety net added 2026-12-24: a frame that fails is tried again, first at the exact time, then 2 to 5 ms to the side. With 5 renders at once the GPU failed 9 times in 20 runs and the second try saved all of them. The stubborn kind, where the same moment keeps failing, did not show up that day): taking a frame sometimes fails with "UnknownVizError" from Chromium, mostly near the end of a scene when GPU layers (will-change, GSAP transforms) shrink to almost nothing. The test scene fails at 4.5 to 4.9 s most of the time; without will-change it drops to about 1 in 6. Turning off GPU drawing (app.disableHardwareAcceleration) lowered it but did not fix it, and retrying with a fresh window fails again at the same frame. It can break the look check stills and real renders

- Done 2026-12-25 (branch fix/iphone-recordings): on the template path, an iPhone screen recording (HEVC or HDR .mov) added in step 3 was copied as it is, and could show as a black box in the video. Now Wrenn makes an MP4 of it before the AI starts, with a "Getting your files ready" step (how far it is, Cancel works). Lian: try a real iPhone recording

- v2: more templates (promo, product showcase, testimonial, stats, tips), export all sizes at once, ElevenLabs
- v3: edit mode (user's own video + Whisper), local TTS (Kokoro)
- Done 2026-12-27 (branch feat/free-ai-2): a big improvement pass. Free AI tried for real with Lian's OpenRouter key: two whole videos finished (about 9 and 12 minutes, because the free models were busy). It goes around the free models until one has room, can switch to the other free key, opens the scene before it's done, and gets the logo's real colors. Fixed a bug in every template: a screenshot used in two moments went white in the first one. Also: "See a sample" on 6 templates, a question before closing mid-video, safer AI runs, the editor's last change is kept, keyboard fixes in Settings and the editor, big files split, ESLint, checks on GitHub. Lian: try the editor, make one Claude or ChatGPT video (the prompts changed), read docs/marketing/launch-posts.md, then decide on releasing 0.3.0
- Mobile version (Lian, 2026-12-27), not planned in detail yet. Claude Code and ChatGPT (Codex) run on a computer, so a phone app would use the free AI option. To check first: can a phone render the MP4 fast enough, or does it send the job to Wrenn on the user's computer?
- Lian's feature list (2026-11-07), after v1 is final:
  - Done 2026-12-19 (branch feat/mac-build), not tried on a real Mac yet: macOS version: same Electron code, built by GitHub Actions on a Mac (can't build it on Windows). Shared on GitHub only, unsigned, so the README needs a 'how to open on Mac' guide (Privacy & Security, Open Anyway). Signing ($99/yr) not needed
  - Done 2026-11-28 (branch feat/first-user-fixes): Sidebar in the app: Home, templates, your videos, settings
  - Done 2026-12-17 (branch feat/codex-support): Choose the AI: Claude Code or GPT (Codex CLI), plus a model picker (for example Opus). Same Option B flow: the user runs it themselves
  - Who it's for (Lian, 2026-11-27): devs, people new to Claude, and vibe coders who want a promo video for what they built. Goal: full features, everything ready. The biggest selling point: a free LLM option included somewhere, so nobody has to pay to try it
  - Template order (Lian, 2026-11-27): replace the 3 Coming soon cards (Product launch, Before and after, Customer love) with 1. Logo reveal, 2. Kinetic typography, 3. Product launch, 4. Product explainer, 5. Showreel. First versions all on 2026-11-27
  - Full features plan (Lian, 2026-11-27). Suggested order:
    1. Done 2026-11-28 (branch feat/first-user-fixes): one-click Install; sign-in warns about the black window instead of hiding it (hiding could block the code paste). Easy install + sign-in for Claude Code: a one-click Install button (Wrenn runs the installer hidden) and a Sign in button that opens the browser. No terminal, no black window
    2. Done 2026-12-04, tried in the app by hand 2026-12-17: a 30 second Reels video with GPT-6-Astra worked from start to finish, about 6.5 minutes (branch feat/codex-support): Claude or ChatGPT. Setup asks "Claude or ChatGPT?" first (Free greyed out, coming later), Settings switches the AI and picks the model ("Best videos" on the best one). Codex runs in the background like Claude Code, with its sandbox (only the job folder), ignoring the user's own Codex config. Job folders get AGENTS.md next to CLAUDE.md. Spec: docs/superpowers/specs/2026-12-04-codex-support-design.md. Research: docs/research/2026-11-30-codex.md
    3. Done 2026-12-19 (branch feat/free-ai), not tried with a real key yet: Free is the third choice in Setup and Settings. Pick OpenRouter or Gemini, paste a free key, Check key (saved encrypted). Wrenn runs a small agent loop itself (at most 12 model calls, file tools only inside the job folder). OpenRouter lists its free models that can use tools; Gemini uses its newest Flash. The look check runs only with models that can see pictures. Spec: docs/superpowers/specs/2026-12-19-free-ai-design.md. Was: Free LLM option: the user pastes a free API key (for example Gemini or OpenRouter free models), Wrenn calls the API directly, nothing to install. Warn users clearly: free models make weaker videos, have daily limits, and some free tiers use your data for training. Check the current free tiers before building
    4. Then the new templates (logo reveal, kinetic typography, product launch, explainer, showreel), inspired by motion-graphics.org. Write Wrenn's own prompts, credit each creator in the README, /credits and the template card ("Inspired by @creator")
  - Done 2026-11-28 (branch feat/first-user-fixes): Optional prompt box, hidden under 'Advanced' so 'No prompts. Just render.' stays true for most people
  - Done 2026-11-28 (branch feat/first-user-fixes): Your own templates (Lian, 2026-11-26): a 'My own prompt' card on the Pick a template screen, next to Feature walkthrough. Users paste a prompt they like (for example one they found on TikTok), name it, and it's saved as their own template to reuse with the same size, length, vibe and upload steps. Credit the source when it came from someone else
  - Done 2026-11-28 (branch feat/first-user-fixes): Make a video from a link (Lian, 2026-11-26): no files needed, the user just pastes their website's URL. Wrenn opens it in a hidden window (Electron can do this, no new package), takes phone and desktop screenshots of each section in light mode, and grabs the logo, the fonts and the colors from the page, the same way the Wrenn, Trackr and G-Track samples were made by hand. Then it carries on like a normal upload. Only public pages; for pages behind a login the user still uploads screenshots
- From the first-time user walkthrough (2026-11-26), bigger than a quick fix:
  - Done 2026-11-28 (branch feat/first-user-fixes): Installing Claude Code still means a terminal (the guide is a page of commands). A guided step in Wrenn, or a one-click install
  - Done 2026-11-28 (branch feat/first-user-fixes): (warning added) Sign in opens a black console window. Warn first ("A black window opens, that's normal") or hide it
  - Done 2026-11-28 (branch feat/first-user-fixes): Cancel has no "are you sure?" and no message after. Add a confirm, then "Stopped. Your files are still here."
  - Done 2026-11-28 (branch feat/first-user-fixes): Upload screen: remove one file (an x on each) and show thumbnails, not only "Remove all"
  - Done 2026-11-28 (branch feat/first-user-fixes): Settings: show Claude Code's status (ready / sign in again)
  - Done 2026-11-28 (branch feat/first-user-fixes): Progress can say "Almost done" too early; make the wording follow the bar
  - Done 2026-11-28 (branch feat/first-user-fixes): Dark mode: the "Edit my video" coming-soon card looks muddy at 60% opacity
  - Edit my video, part 1 done 2026-12-19 (branch feat/edit-video, spec docs/superpowers/specs/2026-12-19-edit-my-video-part-1.md): upload one video, Wrenn cuts the long pauses, cleans up the sound, adds music on the beat that dips under the voice, mixes in your own voiceover, 7 color looks with stills from your video, keep the size or reframe, real progress and Cancel. All local with ffmpeg, no new package. Part 2: subtitles (needs Whisper, a new package Lian must OK first), punch-in zooms on key moments, AI voiceover (ElevenLabs, later local TTS), then the timeline editor below
  - Video editor with a timeline (layout like CapCut, Wrenn's own design): cut and trim, music track, voiceover, volume. Start simple, no effects, masks or stickers at first. Built 2026-12-19 (branch feat/timeline-editor, spec docs/superpowers/specs/2026-12-19-edit-my-video-part-2.md), waiting for Lian to try it: after the upload, an editor with a preview (play, playhead, jumps over the cuts) and 3 tracks (Video, Voice, Music and sound). Split (S), pick and delete (Delete), drag the ends to trim, Cut pauses fills in Wrenn's cuts to fix by hand. Upload or record a voiceover, add Wrenn's songs by vibe, your own song or a sound effect, move and trim them, volume per track, music dips under the voice (switch). Clean sound, color and size in the side panel, with a spot saved for Subtitles. Done 2026-12-20: undo and redo, keep the edit after a page switch or closing the app, "Edit this video" for template videos, text on screen (Text tab), Before and after, "All 4 sizes" (one video per size). Zoom on the timeline done 2026-12-19. Done 2026-12-24: Split also cuts the picked sound, HDR clips keep their colors, WebM recordings with no length open. Lian: try a real iPhone HDR clip
  - Subtitles, built 2026-12-19 (branch feat/subtitles), waiting for Lian to try them: Whisper base (multilingual, about 80 MB, downloaded once into Wrenn's folder, then offline) writes down the talk on the user's computer with Transformers.js. Short lines (2 to 6 words), burned in by ffmpeg with Figtree Bold, about 4.5% of the height, Plain or Box, any color (brand color first when Wrenn knows it), Low (above the TikTok and Reels buttons) or Middle. In the editor: a Subtitles switch in the side panel, off by default. New template "Talk + subtitles": upload a video of you talking or just your voice, Wrenn writes it down first (transcript.json), the AI builds clean scenes cut to the speech, Wrenn burns the subtitles in, "Add a little motion" adds small zooms and key words. Still to do: try it on a real talking video and a non-English talk, Intel Macs (no speech engine for them yet), fonts for scripts Figtree doesn't have (Japanese, Arabic and so on)
- Music made for the video (Lian, 2026-11-20, after comparing with the Moondance showreel): A (default) Claude Code composes the music in code for each video, 120 BPM, every hit and section change on the video's own cuts (how Moondance was made). B (with an ElevenLabs key) send ElevenLabs Music a composition plan with sections timed to the scene changes. Plan together with the voiceover. NEXT (Lian, 2026-11-27, after the 5 new templates): the free songs and ElevenLabs songs both feel flat. She wants modern beat music that hits on the cuts, synced to the video. The videos themselves are ok, only the music needs work. Done 2026-12-19 (branch feat/beat-sync): the music was never on the beat (the scenes are built for 120 BPM, the songs were 68 to 142 BPM and started anywhere). Now every song (Wrenn's, your own, ElevenLabs) starts on its first beat and is stretched to 120 BPM, and Wrenn picks songs that fit. Still to do: Lian listens to a new video, then maybe swap in more modern beat songs
- Done 2026-11-21: Waiting screen (Lian, 2026-11-20): a real progress bar with an estimated time left, instead of only a spinner (base it on how long past videos took per length). Plus a Windows notification when the video is done, so people can leave Wrenn while waiting
- Done 2026-11-21: Fonts upload (Lian, 2026-11-20, making the Trackr sample): add a "Fonts (optional)" field on the upload screen (.woff2, .woff, .ttf, .otf). The template already uses fonts from assets/, only the screen is missing it
- Done 2026-11-21: "What does your app do?" box (optional, one or two sentences): gives Claude Code the context a repo would give, so videos feel more like the TikTok showreel prompt
- Voiceover (Lian, 2026-11-19, after testing 2 videos): the videos feel like they're missing a voice. Two options for the user: record or upload their own voiceover, or let AI write the script and read it (ElevenLabs with their own key, local TTS later). Upload your own is done for Edit my video (2026-12-19). Done for the template path 2026-12-19 (branch feat/voiceover): step 2 has a Voiceover choice. "Your own voice" uploads a recording (its length goes in brief.json, the music dips under it, a long one fades out at the end). "AI voice" (ElevenLabs key needed, 4 voices to pick from): the AI writes scene/voice.json with short timed lines in the same run as the scenes, Wrenn reads each line with ElevenLabs after rendering ("Recording the voice" step), places them and mixes them in. If ElevenLabs fails, the video still finishes with a short note. Lian: try one real AI voice video with your key (the tests only use a fake ElevenLabs). Done 2026-12-20: "Add subtitles" (on by default) burns in subtitles of the voiceover, own voice or AI voice. Done 2026-12-24: record your voice right in step 2. Done 2026-12-25 (branch feat/editor-ai-voice): AI voice in the editor's Voice tab: type what it says, pick one of the 4 voices, the clip lands at the playhead. Lian: try it with your real ElevenLabs key (the tests use a fake one). Still to do: local TTS
- "Made with Wrenn" watermark (Lian, 2026-12-04): like CapCut's, free advertising for Wrenn. Users can turn it off, with a short guide showing how. Not in a corner (video rules: corners stay empty, TikTok/Reels cover them): a small "Made with Wrenn" on the last second, under the ending text. Done 2026-12-19 (branch feat/watermark): on by default (Claude's pick, Lian can change it), switch in Settings, label centered low on the last second. 2026-12-20: now the Wrenn logo on a cream pill, with the same switch in the editor's More tab
- Better looking videos (2026-12-17, after the ChatGPT test): the video worked but looked plain (the same phone shot 3 times, barely any zoom, an almost empty opening). Idea: before the final render, Wrenn takes a few still frames and shows them to the AI so it can fix what looks bad. Helps Claude, ChatGPT and the free models. Costs more time and more of the user's plan. Done 2026-12-19 (branch feat/look-check)
- Done 2026-12-19 (branch feat/edit-video): Color presets for real videos (Lian, 2026-12-18): for "Edit my video", one-tap color looks like the free filters in Snapseed, for the user's own footage (not the animated videos). Built from ffmpeg filters (Natural, Warm, Cool, Punchy, Film, B&W, None by default), each shown on a still from the user's video. Lian: try them on real footage and say which to tune
- Done 2026-12-18 (branch fix/video-color): Video colors (2026-12-17): the saved MP4 doesn't say which color format it uses, so some players may show the colors slightly off. Convert to bt709 and label it when encoding (desktop/src/main/render/render.ts)
- Done 2026-12-22 (branch feat/five-features, merged), waiting for Lian to try them: Five features (Lian, 2026-12-21), plan: docs/superpowers/plans/2026-12-21-five-features.md. In this order:
  1. Phone app overlay: a switch on the preview that shows what the TikTok and Reels buttons cover
  2. Post caption: the AI also writes the caption, hashtags and first comment (TikTok, IG, X), with Copy buttons on the Done screen
  3. Launch pack: a README GIF or WebP, an OG image and Product Hunt sizes next to the MP4
  4. "What's new" from a GitHub Release: paste a release link in step 3, Wrenn reads the notes
  5. Demo recording: Wrenn scrolls through your site with a fake cursor (it never really clicks) and saves a clean screen recording
