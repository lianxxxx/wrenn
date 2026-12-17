# Wrenn

**No prompts. Just render.**

Wrenn is a free desktop app that makes short motion graphics videos for your app or product. You give it your screenshots and your logo, pick a few options, and it makes a showreel style MP4 you can post. It uses your own Claude or ChatGPT plan to build the video. You never type a prompt or open a terminal. You just click.

![Wrenn's home screen](desktop/templates/feature-walkthrough/sample-job/assets/light-02-home.png)

## How it works

Tap. Render. Post.

1. Open Wrenn. The first time, you pick Claude or ChatGPT, and Wrenn helps you install it and sign in.
2. Pick a template, then a size (Reels, Feed, Square or YouTube), a length (15, 30 or 60 seconds) and a vibe.
3. Add your logo and screenshots (or a screen recording), your brand name and the line you want at the end. If you like, also add your brand's font files and a sentence or two about what your product does. Both are optional, but they help the video look and sound like you.
4. Click **Make my video**. Wrenn works in the background while you wait. A progress bar shows how far along it is and about how much time is left.
5. Your MP4 lands in your `Videos\Wrenn` folder, ready to post. If you switched to another window while you waited, Windows pops up a notification when it's done.

![Picking the size, length and vibe](desktop/templates/feature-walkthrough/sample-job/assets/light-04-template-options.png)

![Adding your files and details](desktop/templates/feature-walkthrough/sample-job/assets/light-05-template-upload-filled.png)

![A finished video](desktop/templates/feature-walkthrough/sample-job/assets/light-07-done-new.png)

## What you need

- **Windows.** A Mac version is planned for later.
- **A paid Claude or ChatGPT plan.** Wrenn doesn't come with its own AI. It runs Claude Code (for Claude) or Codex (for ChatGPT) on your computer, signed in to your account, so every video uses some of your own plan. If you don't have the one you picked, Wrenn can install it for you.
- **An ElevenLabs key (optional).** Only if you want a new song made just for your video. Without one, Wrenn uses its own free songs, or you can add your own song, or pick no music.

## Download and install

1. Go to the [Releases page](https://github.com/lianxxxx/wrenn/releases) and download `Wrenn-Setup.exe` from the latest release.
2. Run it.
3. Windows will probably show "Windows protected your PC". That's because the app isn't code signed yet (signing costs money every year). Click **More info**, then **Run anyway**.
4. Wrenn installs for your user only, so it won't ask for admin rights. It adds a desktop shortcut and a Start menu shortcut.

## Privacy

- Wrenn has no account, no server and no tracking. Your videos are saved on your computer.
- Your ElevenLabs key is saved encrypted on your computer, using Windows' own protection.
- Your screenshots, logo and details go to the AI you picked (Claude or ChatGPT), because it needs them to build the video. Claude Code only gets file tools, inside the folder Wrenn makes for that video. Codex runs in its own sandbox, so it can only change files in that folder.
- If you pick the ElevenLabs song option, Wrenn sends ElevenLabs a short description of the music (the vibe and the length). Your files are never sent there.

## For developers

Wrenn is open source. Lian builds it on her own as a side project, so issues and ideas are welcome.

### Repo layout

```
wrenn/
├── desktop/   the app (Electron, React, TypeScript, Vite, Tailwind)
│   ├── src/        main process, preload and screens
│   ├── templates/  video templates (instructions + starter scene)
│   └── resources/  music, sound effects and their credits
├── web/       the landing page (Next.js)
├── brand/     fonts, colors and logo drafts
└── docs/      research notes, specs and plans
```

### Run it

You need Node.js, plus Claude Code or Codex, on your computer.

```
cd desktop
npm install
npm run dev
```

### Test it

```
cd desktop
npm test
```

This builds the app and runs the Playwright tests. No test starts a real video job, so none of them use up your Claude or ChatGPT plan. See [desktop/tests/README.md](desktop/tests/README.md) for what each test covers.

### Build the installer

```
cd desktop
npm run dist
```

The installer lands in `desktop/dist/`. See [desktop/PACKAGING.md](desktop/PACKAGING.md) for what gets bundled and where the app saves things.

### How a video gets made

1. Wrenn makes a **job folder**: it copies the template, your files and a `brief.json` with your choices (size, length, vibe, brand name, ending line).
2. It runs the AI you picked in the background in that folder: Claude Code (`claude -p`, file tools only) or Codex (`codex exec`, in its sandbox). The AI reads the template's instructions (`CLAUDE.md` for Claude, the same text in `AGENTS.md` for Codex) and writes the video as a web page in `scene/index.html`, plus `scene/sound.json` for the sound effects. It writes `done.json` when it's finished.
3. Electron opens the scene and captures it frame by frame. Every scene can jump to any point in time (`seek(t)`), so the same scene always makes the same video.
4. FFmpeg turns the frames into an MP4 and mixes in the music and sound effects.

More on templates and the scene rules in [desktop/templates/README.md](desktop/templates/README.md).

## Credits

- **[motion-graphics.org](https://motion-graphics.org/)**: the templates take inspiration from this gallery of Claude-made motion graphics. No prompts were copied. Wrenn's prompts are written from scratch. Templates inspired by a creator's video on the site:
  - Logo reveal: [@tdinh_me](https://x.com/tdinh_me/status/2103704250329301409)
  - Moving words: [@finnardley](https://x.com/finnardley/status/2112859329825009856)
  - Product launch: [@twoclipping](https://x.com/twoclipping/status/2103835273813496100)
  - Explainer: [@finnardley](https://x.com/finnardley/status/2114305886420086817)
  - Showreel: [@stephanlivera](https://x.com/stephanlivera/status/2103315922098470926)
- **Music**: CC0 songs from [Free Music Archive](https://freemusicarchive.org/) by HoliznaCC0, Loyalty Freak Music, Komiku, Metre, Ondrosik, John Bartmann and Anonymous420.
- **Sound effects**: CC0 sounds by [Kenney](https://www.kenney.nl/), plus a few made for Wrenn.
- Full list of every song and sound, with links: [desktop/resources/CREDITS.md](desktop/resources/CREDITS.md).
- **[GSAP](https://gsap.com/)** 3.15.1 by GreenSock, for the animation in each video. Used under GreenSock's standard "no charge" license ([gsap.com/standard-license](https://gsap.com/standard-license)). The copyright notice stays at the top of the file.
- **[Devices.css](https://github.com/picturepan2/devices.css)** 0.2.0 by Yan Zhu, for the phone, laptop and tablet frames in the videos. MIT License (copy in `desktop/templates/feature-walkthrough/template/scene/vendor/devices.LICENSE.txt`).
- **Fonts**: [Figtree](https://github.com/erikdkennedy/figtree) by Erik Kennedy and Bubblegum Sans by Angel Koziupa and Alejandro Paul, both under the SIL Open Font License 1.1.
- **[FFmpeg](https://ffmpeg.org/)**, through [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static). The Windows build Wrenn ships is a GPL build (GPL v3). See [ffmpeg.org/legal.html](https://ffmpeg.org/legal.html).
- **[Electron](https://www.electronjs.org/)**, **[React](https://react.dev/)** and **[Tailwind CSS](https://tailwindcss.com/)** for the app.

## License

Wrenn's code is under the [MIT License](LICENSE).

The parts that come from others keep their own licenses: the songs and sound effects are CC0, the fonts are under the SIL Open Font License, GSAP is under GreenSock's standard license, Devices.css is MIT, and FFmpeg is under its own license (GPL for the build Wrenn ships).
