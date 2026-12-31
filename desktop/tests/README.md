# Wrenn tests

Playwright tests that open the real built app and click through it like a user would. Run them before every release.

## How to run

From the `desktop` folder:

```
npm test
```

This builds the app first (`electron-vite build`), then runs every test. The whole suite takes about 20 to 30 minutes, so run one file while you work (see below). Wrenn windows will pop open and close on their own while it runs: that's normal, leave them alone.

Other handy ways to run:

- `npx playwright test tests/app.spec.ts` runs one file (build first with `npx electron-vite build` if you changed code).
- `npx playwright test -g "Settings"` runs only the tests with "Settings" in the name.
- `npx playwright show-report` opens the report from the last run in your browser.

If a test fails, Playwright tries it once more. A test that passes on the second try shows as "flaky" in the report: worth a look, but not a blocker.

## Your real files are safe

- Each test gets its own fresh temp folder for settings and videos, and deletes it when done. The app is pointed there with two test-only settings, `WRENN_TEST_USER_DATA` and `WRENN_TEST_OUTPUT_DIR` (see `src/main/index.ts` and `src/main/library.ts`).
- The real Claude Code and Codex (ChatGPT) never run, so no tokens are used. The free AI never talks to OpenRouter or Google either: every test app points it at a fake server on 127.0.0.1 (`freeBaseUrl` in `helpers.ts`, test-only setting `WRENN_TEST_FREE_BASE_URL`), or at an address that goes nowhere. The startJob tests hide Claude Code from the app, just in case. `hideCodex` hides Codex the same way, and `hideClaude` / `fakeClaude` hide Codex too.
- `job.spec.ts` does start video jobs, but with a fake Claude Code (`fakeClaude` in `helpers.ts`): a tiny script that only waits and never talks to anyone. The real one is hidden from the app at the same time. Each test cancels its job.

## What each test covers

`app.spec.ts` (the screens)

- **First launch shows the setup screen.** With no settings yet, the setup screen opens on "Claude, ChatGPT or Free?" and Continue is greyed out. It never clicks Sign in.
- **Claude, ChatGPT or Free.** Three choices show, and all three can be picked. Picking ChatGPT (with Codex hidden) saves it right away and shows "Install Codex" and the chatgpt.com link. "Change" goes back to the choices.
- **Sidebar.** Moves between Home, Templates, Your videos and Settings, and marks where you are.
- **Small sidebar.** The button at the bottom makes the sidebar narrower (it says so to screen readers), and it stays small after a reload.
- **Home.** Both cards show and can be clicked, and a video placed in the videos folder shows up under "Your videos".
- **Template path.** Pick a template, then step 2: size, length and vibe can be picked, Wrenn's music is picked to start with. "Your own song" shows the song box and greys out Next until a song is added. "A new song" with no ElevenLabs key asks for the key and greys out Next. "No music" lets you go on. Step 3 shows, and "Make my video" stays greyed out with no files.
- **Voiceover.** No voice is picked to start with. "Your own voice" shows the voiceover box right below and greys out Next until a recording is added. "AI voice" with no ElevenLabs key asks for the key and greys out Next. With a key, the four voices show (Sarah picked first), another can be picked, and it stays picked after Next and Back.
- **My own prompt.** Save a template (name, prompt, credit): its card shows on the Pick screen with "Inspired by ...", it is saved in `custom-templates.json` and still there after reopening the app, picking it goes to the same steps, and Delete asks on the card first ("Keep it" or "Yes, delete"). After a delete, keyboard focus moves to My own prompt instead of the top of the page.
- **Settings.** Type an ElevenLabs key, click away, close and reopen the app: the key is still there. On disk the key is encrypted, never plain text (when Windows can encrypt).
- **Settings: switch AI.** With Codex hidden, pick ChatGPT: the status card says it's not installed, offers "Install Codex", ChatGPT's models show, and settings save `codex` with its default model. Back to Claude: Sonnet again. Free can be picked.
- **Settings: models.** Opus says "Best videos", the line about the plan's limit shows, and picking Opus saves it.
- **Settings: look check.** "Check the look before rendering" is on at first, and turning it off is saved and still off after reopening the app.

`edit-filters.spec.ts` (Edit my video's ffmpeg pieces, no window)

- **Reading ffmpeg.** A video's length, size and sound (an upright phone video swaps width and height), and the pauses silencedetect finds, also one that runs to the end.
- **Cut list.** Keeps the talking with 0.15 s of padding, cuts quiet starts and ends, leaves pauses too short to matter, drops tiny clicks between pauses, and keeps the whole video when it's all quiet.
- **Talk videos.** The picture's codec is read from ffmpeg. An HEVC .mov (like an iPhone's) becomes an H.264 MP4 with BT.709 tags and its sound, only as long as needed. An H.264 video is used as it is.
- **The command.** Cuts are trimmed and joined (picture and sound together), the clean-up filters, look and size before the BT.709 step, music that starts on its beat and dips under the voice, a voiceover with or without the video's sound, no audio when there's no sound at all, and the look stills.
- **HDR clips.** A grey and an orange square saved as HDR (HLG like an iPhone, and HDR10) come out the same grey and orange in the saved edit and in a talk video.
- **Recordings with no length.** A WebM like the ones browsers make has no length in the file: Wrenn measures it.
- **Split songs.** A split song fades only at its real start and end, not at the split.

`edit-recording.spec.ts` (a browser screen recording in the editor)

- **Opens and jumps.** A WebM with no length opens in the editor, and the preview jumps to the middle.

`nudge.spec.ts` (frames the GPU fails on, no window)

- **Tries again.** A GPU error moves the time a few milliseconds and tries again, never before the start. A cancel or a broken scene is not tried again.

`edit-video.spec.ts` (Edit my video, for real)

- Makes a 6 second test video with ffmpeg (a test picture and a tone that goes quiet from 2 s to 4 s), then edits it through the bridge the screens use.
- **Reads a video.** Length, size, sound, and a still for each of the 7 looks.
- **Edits a video.** Pauses cut (it's shorter), Wrenn's music, Reels 1080x1920 in BT.709, sound in, no .part file left, and it shows in Your videos as an edit.
- **Voiceover.** Replaces the video's sound, the size is kept as it is.
- **Cancel.** Stops the edit mid-save and leaves nothing in the videos folder.
- **Bad requests.** A missing file, a text file, own music with no song, ElevenLabs, an unknown look or size, and a text file as voiceover all get a plain message.
- **The screens.** Pick a video, its length and size show, Customize shows the looks on stills from it, make it, and the Done screen opens.

`start-job.spec.ts` (the main process)

- **startJob turns down bad requests.** Sends broken requests (no brand name, "own" music with no song, unknown music, no files, a "What does it do?" or extra instructions over the limit, a picture sent as a font, a fake template, ElevenLabs with no key) and checks each gets a plain message, and that no job folder was made.
- **A deleted own template.** A request for a "My own prompt" template that is not saved gets a plain message.
- **Bad voiceover requests.** An unknown voice option, "own" with no file, a relative path, a picture or a missing file as the voiceover, and "ai" with no ElevenLabs key all get a plain message, and no job folder is made.
- **startJob takes fonts.** WOFF2, WOFF, TTF and OTF files (upper case names too) pass the check.
- **ChatGPT not set up.** With ChatGPT saved as the AI and Codex hidden, a video request gets "Finish setting up ChatGPT in Settings." and no job folder.
- **Unknown AI names.** The AI calls (`checkAi`, `installAi`, `openAiSignIn`) ignore a name that isn't `claude` or `codex`: nothing runs or installs.

`upload.spec.ts` (step 3, "Add your stuff")

- **"What does it do?" box.** The counter goes up as you type and typing stops at the limit (300, from `src/shared/limits.ts`).
- **Advanced.** "Extra instructions" is hidden until you open Advanced, counts letters, and stays open with its text after Back and Next.
- **Fonts box.** It shows with its hint, turns down a picture with a plain message, takes all four kinds of font, each file has its own x to remove it (focus moves to the next x, not the top of the page), and "Remove all" empties it.

`job.spec.ts` (starting a job, with the fake Claude Code)

- **brief.json.** "What does it do?" is saved as `about`, trimmed, and left out when it's empty or only spaces.
- **My own prompt templates.** The job folder is the feature walkthrough (rules, wrenn.js and all), with the saved prompt added to CLAUDE.md as the creative brief, before any extra instructions.
- **Extra instructions.** Typed text is added to the end of the job's CLAUDE.md as a labelled note (a closing tag in it can't end the note early), never in brief.json, and left out when blank.
- **timings.json.** With no file, a broken file or the wrong shape, the time left is the first-time guess. An older file without the music kind still loads, ElevenLabs runs don't slow down the guess for other music, and broken runs are skipped.
- **Progress bar.** "Making your video" has a progress bar with its name, 0 to 100 values and a spoken value like "0%, about 8 min left". Screen readers hear the step, not the ticking numbers. Cancel asks first ("Yes, stop"), then goes back to the upload step and says the files are still there.
- **AGENTS.md.** With a site section, a custom brief and extra instructions, the job's `AGENTS.md` (what Codex reads) is byte for byte the same as `CLAUDE.md`.
- **From the upload screen.** Types the about text, adds a picture and a font, presses "Make my video": the about text is in brief.json and the font is in the job's assets folder.

`look-check.spec.ts` (the look check, with a fake Claude Code that "makes" a video)

- The fake (`workingClaude` in `helpers.ts`) copies the small test scene and writes done.json, so Wrenn really takes stills, runs the review, renders and saves the MP4. It never talks to anyone. Slow, about 15 to 25 seconds each.
- **On.** The AI runs twice, the second run finds 6 stills in `review/`, the "checking-look" step comes before rendering, and the checked scene is what gets rendered.
- **Review goes wrong.** The second run breaks the scene and stops without done.json: the first version is put back and the video still comes out.
- **Off.** The AI runs once, no stills, straight to rendering.
- **Cancel.** Cancel while the stills are made: no second run, no video.
- **Progress screen.** "Checking how it looks" shows as its own step, and screen readers hear it when it starts.

`voice.spec.ts` (voiceover pieces, no window)

- **Reading scene/voice.json.** Good lines are kept, sorted and tidied. Lines before the start, in the last second or past the end, with a time as text, with no words or over 300 letters are skipped. Broken files give no lines. At most 30 lines and 2500 letters, so the user's credits are safe. The CLAUDE.md section asks for short spoken lines, not the screen text, nothing in the last second.
- **Placing the clips.** Each clip starts on its time, a long one pushes the next one back (never talking over each other), and clips that would start in the last second or run past the end are left out.
- **The ffmpeg commands.** The AI voice track delays each clip to its time. Music sits lower and dips under the voice, effects get quieter, a voice longer than the video fades out at the cut, and without a voice the mix is the same as before.
- **Mixing for real.** Made-up voices (a tone plus pink noise): an 8 second voice on a 4 second video is cut to the video, and the AI voice track is loud where the lines are and quiet in between.
- **ElevenLabs (fake server).** A tiny server on 127.0.0.1 stands in for ElevenLabs. The line goes with the key, the voice id and the model, and the MP3 is saved. Each line also sends the lines around it. A wrong key, no credits, an empty clip, no key and no connection give plain reasons. It stops at the first line that fails, and Cancel stops the call. The real ElevenLabs is never called.

`voice-job.spec.ts` (voiceover end to end, with the working fake Claude Code)

- **Own voiceover.** An 8 second recording on the 5 second test scene: copied to `voice/own.wav`, its length is in `brief.json`, CLAUDE.md and AGENTS.md get the voiceover section, and the video's sound is as long as the picture.
- **Recording in step 2.** With a pretend microphone: Record it now, Stop, listen to it, and the video uses it, with its length in `brief.json`.
- **AI voice from the screens.** Picks AI voice and George, makes the video: "Recording the voice" shows, the fake ElevenLabs (`elevenLabsUrl` in `helpers.ts`, the test-only `WRENN_TEST_ELEVENLABS_URL`, 127.0.0.1 only) gets the AI's two lines in order with the key and George's voice, and the video is done with no note.
- **ElevenLabs says no.** The fake answers 401: the voice step still runs between rendering and the sound, it stops after the first line, the video still comes out, and the Done note is one short line without the key.

`stills.spec.ts` (still pictures, no app window)

- **Stills.** The render CLI's `--stills` saves one PNG per time, at the scene's size.
- **Times.** A 30 second video gets 6 times, inside the video, sorted and evenly spread. Broken lengths give none.

`app-safety.spec.ts` (Wrenn's own safety rules, in the real app)

- **Who may ask.** Another page with Wrenn's bridge gets turned down by the main process.
- **Permissions.** Microphone and full screen work. The camera, reading the clipboard and location are a no.
- **One Wrenn at a time.** A second one closes itself, shows the first window, and leaves the first one's half-made videos alone. (Tests use their own settings folder, so they never clash with your open Wrenn.)
- **A page that crashes** is loaded again, and the reason is in `errors.log` in the settings folder.
- **Planted programs** (Windows). A `claude.cmd` left in the job folder never runs in place of the real one. Closing the window in the middle of that render closes Wrenn.
- **No videos folder.** A plain message before the AI starts.

`scene-lockdown.spec.ts` (what the AI's scene may touch, no app window)

- **Files.** A hostile scene can read its own video's folder, but not another file on the computer.
- **Network.** WebRTC, WebSocket and web requests to a socket on 127.0.0.1 never arrive.
- **Crazy sizes.** A scene that says it's 10,000 px wide is turned down.

`eta.spec.ts` (the time left, no window)

- **Progress math.** The guess per part comes from past videos (or a first-time guess), ElevenLabs songs are timed apart from other music, the AI voice has its own part between rendering and the sound, a part that runs long never says zero, rendering uses the real frame speed, the screen never steps back, and the time left reads as "About 3 min left" or "Almost done".
- **Never backward.** Over a whole video with wobbly guesses, the bar never goes back, the time left never goes up, and it never says 100% before it's done. Missing or broken numbers are ignored. "Almost done" starts at 45 seconds left, and only once the bar is at 90% or more.

`notify.spec.ts` (the "video finished" notification, no window)

- **When and what.** Notifies only when Wrenn isn't in front (another app, or minimized), never with no window, and says "Your video is ready" or "Your video didn't finish" in plain words. No real notification is shown.

`beats.spec.ts` (the music beat, no window)

- **Finds the beat.** Made-up click tracks at 90, 100, 120 and 128 BPM: the right speed and first beat are found. Silence and very short clips have no beat.
- **Stretch to 120 BPM.** Songs close to 120 BPM (or half or double) are stretched onto it, songs too far away are left as they are.

`watermark.spec.ts` (the Wrenn logo, no window)

- **Last second only.** The label is hidden until the last second, then fades in. Stills of the test scene are the same with and without it at 1 s, and different at 4.9 s.

`sound.spec.ts` (the sound engine, no window)

- **Render CLI adds music.** Renders the small test scene (`src/main/render/test-scene`) to an MP4 with Wrenn's playful music, the same way `npm run render` does. Then checks with ffmpeg: the video has sound, the sound is as long as the picture, and it's still loud a second before the end (so the music doesn't run out early). This one is slow, about 15 to 30 seconds.

`free-ai.spec.ts` (the free AI's agent loop, no window)

- The "provider" is a fake server on 127.0.0.1 that plays a scripted conversation. No real key, nothing sent anywhere.
- **A whole run.** The model lists files, reads wrenn.js, writes the scene and sound.json, and calls done: the files are written, done.json says ok, every call has the key and the model, the first call has the template rules, the brief and the screenshot as a picture. A model that can't see pictures only gets their names. done with ok false passes the reason on. A reply with no tool calls after the scene is written counts as done. The loop stops after 12 calls. The look check run sends the stills and the review prompt. Cancel stops it.
- **Errors.** 429 says the daily limit is used up, 401, 403 and Google's 400 "API key not valid" say the key is wrong, 500 says try again, an error inside a 200 answer is read too, no server says no internet. The messages never hold the key.
- **File tools.** Full paths, "..", drive letters and links (junctions) out of the folder are turned down. Writes only go to scene/, caption.json and done.json, never to brief.json, assets, wrenn.js, vendor or fonts. The model gets a plain error back and nothing is written. done is refused until scene/index.html exists.
- **Busy models.** A busy model is asked again, then the next free model carries on with the work so far. The daily limit stops right away.
- **Scene check.** "done" only counts once the scene opens without errors, at the right size and length. Errors go back to the model, looks (an empty frame, text in a corner) only once. If the AI drops out later, the last scene that worked is used.
- **Models.** OpenRouter: only free models (":free") that can use tools, junk ids dropped, the best known one first with "Best videos". Gemini: the newest plain Flash, else another Flash that isn't for speech or pictures.

`free-app.spec.ts` (the free AI in the app, with a fake OpenRouter on 127.0.0.1)

- **Setup.** Free can be picked: the warning, OpenRouter picked first, the key link. A bad key gets "Wrenn couldn't use your free key..." and Continue stays greyed out. A good key says "Your key works", Continue goes Home, settings.json has the key encrypted (never plain text, when Windows can encrypt) and it's still there after a restart.
- **Gemini.** Its own key box and link. Check key with no real network says Wrenn can't reach the free AI.
- **Settings.** Free shows "Key saved." and Remove key, "Pick for me" and the free models (no paid ones, the best one marked), and a picked model is saved.
- **A whole video.** The fake model writes the starter scene and calls done: the MP4 comes out. Its first try has a script error, which goes back to it. It can't see pictures, so the look check goes to a free model that can.
- **Daily limit.** A 429 stops the video with the daily limit message, and no video.
- **No key.** A video request says "Finish setting up Free AI in Settings."

`site-grab.spec.ts` ("Grab from my site", with a fake Claude Code)

- **Grabs a site.** The test serves its own tiny website on this computer (127.0.0.1, never the internet). Wrenn is allowed to open it only because of a test-only setting, `WRENN_TEST_ALLOW_LOCAL_SITES` (`allowLocalSites` in `helpers.ts`). The font sits behind a redirect, so downloads must follow it. The link box keeps keyboard focus while Wrenn looks. Checks the desktop and phone screenshots, the logo and the font file show in the upload boxes, the colors and font names show, one screenshot can be removed, and then the files reach the job folder and the colors and fonts reach `brief.json`.
- **Bad links.** A `file:` link and a page that isn't there both get a plain message, and nothing is left behind.
- **Pages on this computer.** Without the test setting, a 127.0.0.1 link is turned down.

`claude.spec.ts` (the Claude helper's command lines, no window)

- **Background command.** Keeps today's limits (file tools only, 80 turns) and adds the model picked in Settings.
- **Progress lines.** Claude Code's tool calls become "Looking at your files" and "Building your scenes".
- **Sign in after a one-click install.** Right after a hidden install, Claude Code is found by its full path (in quotes). The command line keeps those quotes, also for Windows user names with brackets or &, and plain `claude` from the PATH works too. Only the text is checked: no window opens and nothing signs in.

`settings-ai.spec.ts` (which AI and model, through the bridge)

- **Defaults.** New settings are Claude and Sonnet. A junk AI or model in settings.json (hand-edited, older Wrenn) falls back to them, so junk never reaches a command line.
- **Switching.** Switching AI resets a model that belongs to the other one (Opus never goes to ChatGPT), a model from the other AI is ignored, and both survive a restart.

- **A key that can't be opened** right now (a locked keychain) stays in the file when another setting changes.

`json-file.spec.ts` (Wrenn's own small files, no window)

- **Never lost.** Files are written whole with no temp files left, a broken one is kept as `.broken`, and one that can't be opened is an error instead of an empty list.
- **Full drive.** Recognized from Node and from ffmpeg.
- **The error log** holds no API keys and no user name.

`codex.spec.ts` (the ChatGPT helper, no window)

- **Run command.** Locked to the job folder with Codex's sandbox, skips the user's own Codex config and rules, never has `dangerously` or `--add-dir` in it.
- **Login status.** "Logged in using ChatGPT", "Logged in using an API key" and "Not logged in" are read right (the API key one says so on screen).
- **Sign in.** The command line keeps the quotes around a full path, like Claude's.
- **Progress lines.** Codex's JSON events become "Looking at your files" and "Building your scenes".

`subtitles.spec.ts` (subtitles, no window)

- **Words into lines.** Hand-made word timings: a sentence end, a comma or a pause starts a new line, at most 6 words and 32 letters, a lone word joins the line before or takes its last word, lines stay up a little after the last word without overlapping the next.
- **Times after cuts.** Words in cut parts are dropped, the rest move to where they play on the editor's timeline.
- **The .ass file.** Times, colors (&HAABBGGRR), safe text, size about 4.5% of the height, Low sits 22% up on tall videos (above TikTok and Reels buttons), Plain has an outline, Box a solid box, file paths escaped for ffmpeg.
- **The editor export.** The subtitles filter goes after the size and look, before the color conversion.
- **Burning in.** Real ffmpeg on a made-up dark video: white words show in the low band while a line is on, corners stay empty, the sound is kept, and Wrenn's own Figtree Bold is the font used.
- **Speech to text** (skipped unless `WRENN_TEST_MODELS_DIR` points at a folder that has the speech model, Windows only). Windows' own speech voice says two sentences, Whisper writes them down: English, the right words, in order, with times. Cancel stops a long talk in under half a second while the test's own thread keeps ticking (Whisper runs in its own thread, built into `out/main/transcribe-worker.js`), and the next file still works. A file over 30 minutes is cut there and marked `cut`.

`speech-model.spec.ts` (the speech model download, no window)

- A tiny server on 127.0.0.1 stands in for Hugging Face with two small made-up files. Every file is checked with its SHA-256: a broken one is deleted and downloaded again, one that never passes gives the plain "couldn't get the speech model" message and leaves nothing behind, and a broken file already on disk is found and replaced. Two callers at once share one download. One caller cancelling doesn't stop the other, the last one cancelling stops it.

`edit-ai-voice.spec.ts` (the AI voice in the editor, with a fake ElevenLabs)

- **Make a voice.** Type a line, pick George: ElevenLabs gets the right voice and text, the clip lands on the Voice track, and one Undo takes it off.
- **A real file.** The MP3 is saved in the jobs folder, like a recording.
- **ElevenLabs says no.** A short reason shows, and the typed text stays.
- **No key.** The panel links to Settings.
- **Bad requests.** Empty, not text or too long: a plain message, and ElevenLabs is never called.

`recordings.spec.ts` (iPhone recordings on the template path, with a fake Claude Code)

- **Converted first.** An HEVC .mov becomes an H.264 MP4 before the AI starts, under a free name. MP4 (H.264) and WebM recordings stay exactly as they are and skip the step.
- **A broken recording.** Plain message with the file's name, and no job folder left behind.
- **Cancel.** Stops the converting, and the AI never starts.
- **The screen.** Shows "Getting your files ready", also after it's done.

`talk-job.spec.ts` ("Talk + subtitles", with a fake Claude Code)

- **The screens.** The card shows, step 2 has no Voiceover choice and says the video is as long as the talk, step 3 asks for the talk, shows the subtitle choices without a switch and "Add a little motion" off.
- **Checks.** No talk file, a picture as the talk, or a file in a network folder (`\\server\share`) gets a plain message.
- **Cleanup.** With a stand-in speech model (right sizes, marked checked) and a silent talk, the job fails with "couldn't hear any talk" and its folder is deleted.
- **Writing down the talk** and **a whole job** (both need `WRENN_TEST_MODELS_DIR`, like above). transcript.json has the words and lines, brief.json gets `talk`, `subtitles.band` and `motion`, then the AI starts. The whole job renders, burns the subtitles in and uses the talk as the sound.

To run the speech tests, download the model once by turning on subtitles in the app, then point the tests at the app's own models folder, for example `WRENN_TEST_MODELS_DIR=%APPDATA%\wrenn\models`.

`safe-zones.spec.ts` (Phone view)

- **The outline.** Every box stays inside the frame. Reels has the buttons column and the caption, square and wide videos get nothing.
- **Done and the editor.** The "Phone view" switch shows and hides the outline on a tall video. A YouTube video has no switch.

`caption.spec.ts` (the text to post with the video)

- **Checking caption.json.** A good file is kept and hashtags get a "#" and lose their spaces. A broken or empty file gives nothing. Long text is cut to each app's limit (X counts the hashtags too), at most 5 hashtags, no repeats, no odd characters.
- **A whole job** with the working fake Claude Code: CLAUDE.md and AGENTS.md ask for caption.json, the caption is kept with the video, and on the Done screen Copy puts it on the clipboard. The X tab shows its own text.

`launch-pack.spec.ts` (README GIF and share pictures)

- **The plan.** The loop comes from the middle and never shows the last second (the Wrenn mark). Four files, the pictures are 1200x630 and 1270x760, no added text, and the GIF uses its own colors (palettegen).
- **For real** on a tall test video: all four files, the right sizes, all under 10 MB. A file that isn't a video gets a plain message.
- **Done.** "Make launch pack" saves the folder next to the video, and the folder doesn't show up as a video.

`github-release.spec.ts` ("GitHub release", with a fake GitHub API on 127.0.0.1)

- **Endless notes** are cut, so they can't freeze Wrenn.
- **Links.** Release, repo, `.git` and `/releases` links are understood. Other sites, logins in the link and odd paths are turned down.
- **Release notes** become a few short plain lines: no headings, pictures, HTML, link addresses, "by @name" credits or "New Contributors".
- **The API.** The latest release, a tagged one, not found, and rate limited ("GitHub is busy"). The real GitHub is never called: `WRENN_TEST_GITHUB_API` points the app at the fake (or at an address that goes nowhere).
- **Step 3.** Paste a link, Read release shows the version and changes, and "Don't use this release" clears it.
- In `job.spec.ts`: the release goes in brief.json (cleaned) and adds the "What's new" section to CLAUDE.md and AGENTS.md.

`site-demo.spec.ts` ("Record a demo")

- **The path.** Starts at the top, ends at the bottom, never scrolls back or past the end. Long pages are cut, short pages still make a few seconds. The cursor stays away from the corners and edges, taps a button it visits, and the same time always gives the same frame.
- **For real** on a test page served on 127.0.0.1 (with a fake cookie banner): Record a demo adds the video, and it's an H.264 MP4 of 1280x800 and 6 to 20 seconds.
- **Private addresses** (192.168.x.x) get "Wrenn can only open public websites".

`edit-safety.spec.ts` (the editor keeps your work safe at odd moments; slow answers come from stand-ins)

- **Leaving the editor** while Wrenn finds the pauses, or while a video is being read: the late answer never replaces newer cuts.
- **Record.** Clicked twice it turns on one microphone, and leaving before it starts turns it off again.
- **A sound added at the very end** goes to the start, not past the video where nobody hears it.
- **Undo** works while a side panel pick has keyboard focus, and says "Nothing to undo." when that's so.
- **Text** stays on screen at the playhead, and emptied text gets words back.
- **Trimming** refits the timeline right away. A video the preview can't play says so.

`screens.spec.ts` (the screens around the editor)

- **A broken screen** shows "Something went wrong", and the sidebar and Reload still work. A damaged saved edit is dropped.
- **Your videos** reads the folder again each time, so a deleted video leaves the list. A folder that won't open gets a message.
- **Edit this video.** Going somewhere else while it opens doesn't pull you back. It asks before replacing an unfinished edit.
- **Nothing typed is lost.** "Make another" only clears the path the video came from, "My own prompt" keeps its text, and a brand name typed while a release is read stays.
- **Caught before the start.** A HEIC photo, more than 25 files, and a link that isn't one.

`keyboard.spec.ts` (Wrenn with only the keyboard, with stand-ins for the AI checks)

- **Settings.** Check key, Remove key, Install and Sign in keep the focus where you were, and Shift+Tab never stops behind the top bar.
- **Editor.** Undo, Redo, Delete, Cut pauses, zoom, folding the panel, full screen, deleting a piece or text, and a save that can't start all keep the focus. The side panel tabs use the arrow keys, and the same note twice is read out twice.

## The other files, in one line each

Making a video:

- `quick-start.spec.ts`: "Make it for me", by mouse and by keyboard, the moving samples on Home and the pictures on the waiting screen.
- `suggest.spec.ts`: the rules behind its guess (template, size, length, vibe, brand name).
- `ideas-first.spec.ts`: three ideas first: picking one, 3 new ones, skipping, and ideas that go wrong.
- `fix.spec.ts`: "Fix this": only the asked scene changes, and every version stays.
- `showreel-brief.spec.ts`: the instructions the AI gets, under 700 words, and the pictures it looks at.
- `project-folder.spec.ts` and `project-job.spec.ts`: a project folder, with planted secrets that must never get in.
- `site-safety.spec.ts`: which website addresses Wrenn opens, and cleaning a logo that is code.
- `main-colors.spec.ts`: the colors read from a logo.
- `kit.spec.ts` and `color.spec.ts`: a screenshot used in two moments, and brand colors that stay the same in the MP4.
- `ai-json.spec.ts`: the files the AI writes, in every format Windows tools use.

Sound and subtitles:

- `song-map.spec.ts`: the beats, the big hit and the ending of a song, and every song is in the credits.
- `voice-subtitles.spec.ts`: subtitles of a voiceover, on any template.

The editor:

- `timeline.spec.ts`: split, delete, trim and move, without a window.
- `edit-timeline.spec.ts`: the same in the real editor, up to the saved video.
- `edit-text.spec.ts`: text on the video.
- `edit-undo.spec.ts`: undo and redo.
- `edit-keep.spec.ts`: an unfinished edit is still there after closing Wrenn.
- `edit-sizes.spec.ts`: one edit saved in all 4 sizes.
- `edit-template.spec.ts` and `edit-before-after.spec.ts`: "Edit this video", and switching between the original and the edit.
- `edit-watermark.spec.ts`: the Wrenn logo on edited videos.

Small helpers (no window, very fast):

- `mac.spec.ts`: where Mac tools live and how Sign in opens.
- `file-name.spec.ts`, `user-input.spec.ts`, `save-queue.spec.ts` and `old-folders.spec.ts`: file names, typed text, saves in order, and the clean-up of old job folders.
