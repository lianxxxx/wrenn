# Claude or ChatGPT: design

Date: 2026-12-04. Branch: `feat/codex-support`. Research: `docs/research/2026-11-30-codex.md`.

## Why

Wrenn only works with Claude Code today. People who pay for ChatGPT but not Claude get stuck on the very first screen. Wrenn's audience (devs, vibe coders, people new to AI tools) is split between the two, so supporting both makes Wrenn usable for more of them. Later this also leads to a free option, which is the biggest selling point Lian wants.

## Goals

- First open: the setup screen asks **"Claude or ChatGPT?"** before anything else. Then the same steps as today for the one picked: install if missing, sign in, ready.
- A greyed-out third choice, **Free**, with "Coming in a future update". It can't be clicked.
- **Settings**: shows the AI in use, lets the user switch to the other one (with the same install / sign-in / ready status card as today), and lets them pick a **model**.
- **Model picker**: new users start on the mid model (Sonnet for Claude, the matching mid model for ChatGPT). The best model has a **"Best videos"** label. The model picker only lives in Settings, not on the setup screen.
- **Making a video** looks exactly the same to the user. Behind the scenes Wrenn runs whichever AI and model they picked.
- The progress screen still shows plain activity lines ("Looking at your files", "Building your scenes") for both AIs.

## Non-goals (this step)

- The real Free option (free API key or local models with Ollama). Separate step, later.
- Checking whether ChatGPT Free accounts can use Codex. Later, with the Free option.
- macOS. Windows first, like the rest of the app.
- Choosing the AI per video. One choice for the whole app, changed in Settings.

## Anti-goals (fails even if it works)

- The user sees a terminal or has to type a command (except the sign-in window that already exists for Claude, if Codex needs one too, with the same warning).
- Wrenn ships or stores an OpenAI or Anthropic key. It only runs the user's own signed-in tool.
- Codex gets more freedom than Claude Code has today: it may only read and write files inside the job folder.

## Approach

Considered:

- **A. One "AI helper" slot (picked by Lian).** Each AI gets its own small file in `desktop/src/main/` with the same jobs: find it, check status (installed / signed in / version), install, open sign-in, run a video job, stop. `jobs.ts`, the setup screen and Settings ask "which AI did the user pick?" and call that helper. Adding Free later means one more helper file.
- **B. if/else everywhere.** Faster to start, but the Claude/ChatGPT checks spread through jobs, setup and Settings, and Free would add a third branch to each. Harder for Lian to read and learn from.

Picked **A**, because Free is already planned and one clean slot is easier to follow.

## What's decided

- **Job folder:** gets both `CLAUDE.md` and `AGENTS.md` with the same text (Codex only reads `AGENTS.md`, tested on 2026-11-30). Everything that appends to `CLAUDE.md` today (site, custom brief, extra instructions) must end up in both.
- **Running Codex:** `codex exec --cd <job> --sandbox workspace-write --skip-git-repo-check --json -m <model> "make my video"` (flags checked on codex-cli 0.154.0). `--json` gives the events used for the progress lines.
- **Signed-in check for Codex:** `codex login status` prints "Logged in using ChatGPT".
- **Sign in for Codex:** `codex login`, which opens the browser.
- **Install for Codex:** OpenAI's official PowerShell installer, run hidden like the Claude one. Not tested hidden yet: test it first, and if it asks questions, fall back to npm only if Node is there, otherwise show a link to OpenAI's guide (same pattern as the Claude install error today).
- **No existing users yet** (Lian, 2026-12-04), so no migration: if settings have no AI saved, use Claude and the mid model.
- **Codex safety (Lian, 2026-12-04):** video runs ignore the user's own Codex config (`~/.codex/config.toml`: MCP servers, other providers, etc.), and Codex only gets the job folder to write in. If Codex's sandbox isn't available on that computer, Wrenn does not run it and shows a plain message saying why. The plan must include a check that writes really stay in the job folder on Windows.
- **Same safety and time limits** as Claude today: 20 minute limit, stop the whole process tree on cancel, plain error messages that name the right AI ("ChatGPT stopped before your video was ready...").
- Settings file gets two new fields: the AI (`claude` or `codex`) and the model.

## Claude's calls (Lian can change these)

- **Switching AI in Settings** saves right away. If the picked AI isn't installed or signed in, Generate shows a plain message ("Finish setting up ChatGPT in Settings") instead of failing.
- **No minimum Codex version check.** If a run fails because Codex is too old, the error tells the user to update Codex.
- **Codex signed in with an API key** (not a ChatGPT account) counts as signed in, but Settings says so: "signed in with an API key (you pay per use)".
- `openClaudeInJob` (console fallback) isn't called from any screen right now, so it stays Claude only.

## Left to the builder

- Exact model lists and which is "mid" and "best" for each AI. Check `claude --help` / `codex` docs at build time (models change often). Claude Code takes aliases (`sonnet`, `opus`), which age better than full ids. Note in the plan which model names were picked and why.
- How to turn Codex's `--json` events into the two activity lines.
- The helper's exact shape (names, types), and renaming the "claude" stage in `eta.ts` / `timings.ts` / job stages to something general like "ai" without breaking saved timing history.
- What the "Open in console" fallback (`openClaudeConsole`) does for Codex.
- UI layout of the picker on setup and in Settings, following `DESIGN.md` (pick-one choices may use a grid, forms stay one column, no shadows).
- User-facing copy, following the `/write` rules and Wrenn's voice.
