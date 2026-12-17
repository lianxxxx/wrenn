# Claude or ChatGPT Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users pick Claude Code or ChatGPT (Codex CLI) on the setup screen, switch AI and model in Settings, and make videos with either one.

**Architecture:** One helper file per AI in `desktop/src/main/ai/` (`claude.ts` moved there, new `codex.ts`), both shaped like the same `AiHelper` type. `jobs.ts`, the IPC handlers, the setup screen and Settings ask "which AI did the user pick?" and use that helper. The job folder gets `AGENTS.md` next to `CLAUDE.md`.

**Tech Stack:** Electron 45, React 19, TypeScript 7, Tailwind 4, Playwright tests (`npm test` builds first). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-04-codex-support-design.md`

## Global Constraints

- No new npm packages.
- Never ship or store an OpenAI or Anthropic key. Only run the user's own signed-in tool.
- Codex runs only with: `--sandbox workspace-write`, `--ignore-user-config`, `--ignore-rules`, `--skip-git-repo-check`, `--cd <job folder>`. Never `--dangerously-*`, never `--add-dir`.
- If Codex's sandbox isn't available, don't run it. Show a plain message saying why.
- Claude Code keeps today's limits exactly: `--permission-mode acceptEdits --allowedTools "Read,Write,Edit,Glob,Grep" --max-turns 80`.
- Command lines are built only from fixed text and values from our own model list. Nothing the user typed goes on a command line.
- Defaults: AI `claude`, model `sonnet`.
- User-facing copy: plain words, no em dashes, no AI-sounding words. The AI is called **"Claude"** and **"ChatGPT"** on screens (the tools are "Claude Code" and "Codex" only where the user must know the tool name, like install).
- UI follows `DESIGN.md`: pick-one choices may use a grid, forms stay one column, no drop shadows (borders instead).
- Tests never run the real Claude Code or Codex (no tokens). Use `hideClaude` / `fakeClaude` and the new `hideCodex`.
- Lian is learning: short plain comments on the why, like the existing code.

## Review Focus

1. **User switches to ChatGPT in Settings but never installs it, then clicks Generate.** Expect the plain message "Finish setting up ChatGPT in Settings.", no job folder left behind. Test in Task 4.
2. **settings.json has a junk `ai` or `model` value** (hand-edited, older build). Expect fall back to Claude + `sonnet`, never a crash and never a junk value on a command line. Test in Task 1.
3. **Model saved for one AI, then AI switched** (for example `opus` saved, switch to ChatGPT). Expect the model resets to that AI's default, never `codex -m opus`. Test in Task 1.
4. **Codex installed but signed in with an API key.** Expect "ready", plus the note "Signed in with an API key (you pay per use)". Test in Task 3 (parser).
5. **Extra instructions / site section / custom brief added to the job.** Expect `AGENTS.md` to match `CLAUDE.md` byte for byte after all appends. Test in Task 4.

---

### Task 1: Save the AI and the model in settings

**Files:**
- Create: `desktop/src/main/ai/models.ts`
- Modify: `desktop/src/preload/index.ts` (types `AiId`, `Settings`)
- Modify: `desktop/src/main/settings.ts`
- Test: `desktop/tests/settings-ai.spec.ts`

**Interfaces:**
- Produces:
  - `type AiId = 'claude' | 'codex'` (in preload, shared)
  - `Settings` gains `ai: AiId` and `model: string`
  - `models.ts`: `type ModelOption = { id: string; label: string; best?: boolean }`, `MODELS: Record<AiId, ModelOption[]>`, `DEFAULT_MODEL: Record<AiId, string>`, `isModelFor(ai: AiId, model: string): boolean`
  - `models.ts` must not import from `electron` (the renderer imports it too, through a re-export from preload types or a direct relative import; pick one and keep it pure data).

Model lists (picked 2026-12-04 from `claude --help` aliases and `codex debug models`; recheck at build time and note any change in the commit message):
- Claude: `sonnet` "Sonnet" (default), `opus` "Opus" (`best: true`).
- ChatGPT: default is the mid model, best is the top listed model. Run `codex debug models` and pick from models with `visibility: "list"`: the top coding model gets `best: true`, the next one down is the default. Use the `slug` as `id` and `display_name` as `label`.

- [ ] **Step 1: Write the failing tests** in `tests/settings-ai.spec.ts` (launch with `seedSettings` and read back through `window.api.getSettings` / `saveSettings`, like `app.spec.ts` does):
  - `new settings start on Claude and Sonnet`: no settings file, `getSettings()` gives `ai: 'claude', model: 'sonnet'`.
  - `a junk ai or model in the file falls back to Claude and Sonnet`: seed `{ setupDone: true, ai: 'gemini', model: 'rm -rf' }`, expect `claude` / `sonnet`.
  - `switching AI resets a model that doesn't belong to it`: save `{ model: 'opus' }`, then `{ ai: 'codex' }`, expect `model === DEFAULT_MODEL.codex`.
  - `a model from the other AI is ignored`: with `ai: 'claude'`, save `{ model: DEFAULT_MODEL.codex }`, expect `model` still `sonnet`.
  - `ai and model survive a restart`: save `{ ai: 'codex', model: DEFAULT_MODEL.codex }`, close, relaunch with same dirs, read back.

  `seedSettings` currently takes `{ setupDone: boolean }`: widen it to `Record<string, unknown>`.

- [ ] **Step 2: Run, expect FAIL.** `npm test -- settings-ai` (fails: `ai` undefined).

- [ ] **Step 3: Implement.** Add `models.ts`. In `settings.ts`: `DEFAULTS` gets `ai: 'claude', model: 'sonnet'`; `SettingsFile` gets `ai?`, `model?`; `getSettings` and `cleanChanges` only accept `ai` in `AiId` and a `model` where `isModelFor(ai, model)` (check against the AI that will be saved, i.e. the new `ai` if the change has one). In `saveSettings`, if `ai` changes and the current model isn't valid for it, set `model = DEFAULT_MODEL[ai]`. `writeFile` writes both fields.

- [ ] **Step 4: Run, expect PASS.** `npm test -- settings-ai`, then `npm test -- app` (old settings test still green).

- [ ] **Step 5: Commit.** `feat(desktop): save the picked AI and model in settings`

---

### Task 2: Move Claude into the AI helper slot

**Files:**
- Create: `desktop/src/main/ai/types.ts`
- Move: `desktop/src/main/claude.ts` -> `desktop/src/main/ai/claude.ts` (`git mv`)
- Create: `desktop/src/main/ai/index.ts`
- Modify: `desktop/src/main/jobs.ts` (use the helper for Claude; behavior unchanged)
- Modify: `desktop/tests/claude.spec.ts` (import path only)

**Interfaces:**
- Consumes: `AiId`, `MODELS` from Task 1.
- Produces (`types.ts`):
  ```ts
  export type AiStatus = { installed: boolean; signedIn: boolean; version?: string; apiKey?: boolean; sandboxMissing?: boolean }
  export type AiHelper = {
    id: AiId
    name: string                     // on screens: "Claude" / "ChatGPT"
    find(): Promise<string | null>   // command ready for a command line, or null
    check(): Promise<AiStatus>
    install(): Promise<InstallResult>
    openSignIn(): Promise<void>
    runCommand(exe: string, model: string): string  // the full background command line
    activity(line: string): string | undefined      // one stdout line -> "Looking at your files" / "Building your scenes"
  }
  ```
  `index.ts`: `helperFor(ai: AiId): AiHelper`.
  `ClaudeStatus` in preload is renamed `AiStatus` (re-export the type from preload, since screens import types from there).

- [ ] **Step 1: Write the failing test** in `claude.spec.ts`: `Claude's background command keeps today's limits and adds the model`:
  ```ts
  expect(claude.runCommand('claude', 'opus')).toBe(
    'claude -p "make my video" --permission-mode acceptEdits --allowedTools "Read,Write,Edit,Glob,Grep" --max-turns 80 --output-format stream-json --verbose --model opus')
  ```
  and `Claude's activity reads tool calls from stream-json`: an assistant line with a `tool_use` named `Write` gives `'Building your scenes'`, `Grep` gives `'Looking at your files'`, a non-JSON line gives `undefined`.

- [ ] **Step 2: Run, expect FAIL.** `npm test -- claude`

- [ ] **Step 3: Implement.** Move the file, export a `claude: AiHelper` object built from the existing functions. Move `PROMPT`, `TOOLS`, `activityFor` and the JSON parsing out of `jobs.ts` into `runCommand` / `activity`. `jobs.ts` keeps spawning, timers and stopping, and now calls `helper.runCommand(exe, settings.model)` and `helper.activity(line)`. Internal names like `job.claude`, the `'waiting-for-claude'` stage and the `claude` ETA part stay as they are (users never see them, and saved timing history keeps working); rename `job.claude` to `job.ai` only.

- [ ] **Step 4: Run, expect PASS.** `npm test` (whole suite: nothing else should change).

- [ ] **Step 5: Commit.** `refactor(desktop): Claude Code becomes the first AI helper`

---

### Task 3: The ChatGPT (Codex) helper

**Files:**
- Create: `desktop/src/main/ai/codex.ts`
- Modify: `desktop/src/main/ai/index.ts`
- Test: `desktop/tests/codex.spec.ts`

**Interfaces:**
- Consumes: `AiHelper`, `AiStatus` (Task 2).
- Produces: `codex: AiHelper`, plus pure exports for tests: `parseLoginStatus(out: string): { signedIn: boolean; apiKey: boolean }`, `codexSignInCommand(codex: string): string`.

Facts to use (checked on codex-cli 0.154.0):
- Find: `where codex` on the PATH (npm installs `codex.cmd`), then the official installer's spot (check where `install.ps1` puts it and add that path, like `findClaude` does for `~/.local/bin`).
- Version: `codex --version` prints `codex-cli 0.154.0`: keep the number.
- Signed in: `codex login status`. `Logged in using ChatGPT` means signed in. `Logged in using an API key` (check the real wording with a key-less test of the parser input: grep the Codex help or source if unsure) means signed in with `apiKey: true`. Anything else: not signed in.
- Sign in: visible window, same pattern and same "black window" warning as Claude: `/c start "Sign in to ChatGPT" cmd /k "<codex> login"`.
- Install: OpenAI's official PowerShell installer from the openai/codex README, hidden, same shape as `installClaude` (one install at a time, 10 minute limit, plain error). If the hidden install asks a question when tried by hand (Step 1), fall back to `npm install -g @openai/codex` only when `npm` is found, otherwise return the error with OpenAI's guide link as the message.
- Sandbox check (part of `check()`): before saying ready, confirm Codex's Windows sandbox works. Find the probe by hand in Step 1 (for example `codex sandbox -- cmd /c echo ok` in a temp folder, with a 15s limit, ok means exit 0 and `ok` printed). If it fails, `check()` returns `sandboxMissing: true` and screens treat that as not ready.
- Run command:
  ```
  <codex> exec --cd . --sandbox workspace-write --skip-git-repo-check --ignore-user-config --ignore-rules --ephemeral --json -m <model> "make my video"
  ```
  (`jobs.ts` spawns with `cwd` = job folder, so `--cd .` is the job folder.)
- Activity: each stdout line is a JSONL event. Read the event types by hand in Step 1 with one cheap test run in a temp folder (prompt: "list the files here"). Map file reads/listing to `'Looking at your files'` and file writes / patches to `'Building your scenes'`. Unknown events: `undefined`.

- [ ] **Step 1: Check by hand (no code yet), write the findings at the top of `codex.ts` as a comment:** the install location of the official installer and whether it runs hidden; the sandbox probe command; the API-key wording of `codex login status`; the JSONL event types for reads and writes. One short Codex run is fine (uses a tiny bit of Lian's ChatGPT limit).

- [ ] **Step 2: Write the failing tests** in `tests/codex.spec.ts`:
  - `run command is locked to the job folder and skips the user's config`: `codex.runCommand('codex', 'gpt-x')` equals the line above with `gpt-x`; also `expect(line).not.toContain('dangerously')`.
  - `login status: ChatGPT, API key, signed out`: the three outputs from Step 1 map to `{signedIn:true,apiKey:false}`, `{signedIn:true,apiKey:true}`, `{signedIn:false,apiKey:false}`.
  - `sign in keeps the quotes around a full path`: mirror the Claude test with a path containing spaces and `&`.
  - `activity: reads and writes become plain words`: the sample JSONL lines from Step 1.

- [ ] **Step 3: Run, expect FAIL.** `npm test -- codex`

- [ ] **Step 4: Implement `codex.ts`**, register it in `helperFor`.

- [ ] **Step 5: Run, expect PASS.** `npm test -- codex`

- [ ] **Step 6: Commit.** `feat(desktop): ChatGPT (Codex) helper`

---

### Task 4: Jobs run the picked AI, with AGENTS.md

**Files:**
- Modify: `desktop/src/main/jobs.ts`
- Modify: `desktop/tests/helpers.ts` (add `hideCodex`, same idea as `hideClaude`: drop PATH folders with `codex`, `codex.exe`, `codex.cmd`; `hideClaude`/`fakeClaude` should also hide Codex so a test can never start the real one)
- Test: `desktop/tests/job.spec.ts`, `desktop/tests/start-job.spec.ts`
- Modify: `desktop/templates/README.md` (one line: the job folder gets `AGENTS.md` too, for ChatGPT)

**Interfaces:**
- Consumes: `helperFor` (Task 2), `getSettings` with `ai` / `model` (Task 1).

- [ ] **Step 1: Write the failing tests:**
  - In `job.spec.ts`, `AGENTS.md matches CLAUDE.md after every addition`: start a job with `fakeClaude`, a site section, a custom brief and extra instructions (reuse the setups the existing tests use), then `readFileSync(AGENTS.md) === readFileSync(CLAUDE.md)`.
  - In `start-job.spec.ts`, `ChatGPT picked but not set up: plain message, no folder`: seed `{ setupDone: true, ai: 'codex', model: DEFAULT_MODEL.codex }`, launch with `hideCodex`, send a valid request, expect error `'Finish setting up ChatGPT in Settings.'` and the `jobs` folder empty.

- [ ] **Step 2: Run, expect FAIL.** `npm test -- job start-job`

- [ ] **Step 3: Implement.** At the end of `makeJobFolder`, copy the finished `CLAUDE.md` to `AGENTS.md`. `startJob` reads settings once, gets the helper, checks `helper.find()` before making folders and throws `Finish setting up ${helper.name} in Settings.` when missing (also when `check()` says `sandboxMissing`, but only for Codex, to keep Claude's start fast). User-facing errors in `runAi` use `helper.name` ("ChatGPT took too long...", "ChatGPT stopped before your video was ready. Check you're still signed in, then try again."). `openClaudeInJob` stays Claude only (no screen calls it).

- [ ] **Step 4: Run, expect PASS.** `npm test`

- [ ] **Step 5: Commit.** `feat(desktop): video jobs run the AI the user picked`

---

### Task 5: IPC and preload speak "AI", not "Claude"

**Files:**
- Modify: `desktop/src/main/index.ts`
- Modify: `desktop/src/preload/index.ts`
- Modify: callers in `Setup.tsx`, `Settings.tsx` (only the renamed calls, no UI change yet)

**Interfaces:**
- Produces (on `window.api`):
  - `checkAi(ai: AiId): Promise<AiStatus>`
  - `installAi(ai: AiId): Promise<InstallResult>`
  - `openAiSignIn(ai: AiId): Promise<void>`
  - `checkClaude`, `installClaude`, `openClaudeSignIn` are removed.
- Main side checks `ai` is a valid `AiId` and ignores the call otherwise (it comes from the page).

- [ ] **Step 1: Write the failing test** in `start-job.spec.ts` (bad inputs file): `AI calls ignore an unknown AI name`: `window.api.checkAi('gemini')` rejects or returns `{installed:false, signedIn:false}` (pick one, assert it).

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement**, update the two screens' calls to pass `'claude'` for now.

- [ ] **Step 4: Run, expect PASS.** `npm test`

- [ ] **Step 5: Commit.** `refactor(desktop): AI calls take which AI`

---

### Task 6: Setup screen asks "Claude or ChatGPT?"

**Files:**
- Modify: `desktop/src/renderer/src/screens/Setup.tsx`
- Test: `desktop/tests/app.spec.ts`

**Interfaces:**
- Consumes: `checkAi`, `installAi`, `openAiSignIn` (Task 5), `saveSettings({ ai })` (Task 1).

Behavior:
- First step on first open: three pick-one cards: **Claude**, **ChatGPT**, **Free** (greyed out, not clickable, `aria-disabled`, small text "Coming in a future update"). Grid is fine (pick-one choice).
- Picking saves `ai` right away, then the existing flow runs for that AI (checking, install, sign in, ready), with the AI's name in the copy. Keep the existing copy constants working for Claude; add the ChatGPT versions (install: "Installing Codex, ChatGPT's coding helper. This takes about a minute."; no plan link: "No ChatGPT plan yet? Get one at chatgpt.com").
- A "Change" link goes back to the pick step.
- Sandbox missing: show "ChatGPT can't run safely on this computer yet, so Wrenn won't use it. Pick Claude instead." with the Change link.
- Copy through the `/write` rules.

- [ ] **Step 1: Write the failing tests** in `app.spec.ts`:
  - `first launch asks Claude or ChatGPT, Free is coming later`: three choices visible, Free disabled with "Coming in a future update".
  - `picking ChatGPT saves it and shows ChatGPT's install step`: launch with `hideCodex`, click ChatGPT, expect the install button for Codex and `getSettings().ai === 'codex'`.
  - Update `first launch shows the setup screen` if its expectations change.

- [ ] **Step 2: Run, expect FAIL.** `npm test -- app`

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run, expect PASS.** `npm test -- app`

- [ ] **Step 5: Commit.** `feat(desktop): setup asks Claude or ChatGPT`

---

### Task 7: Settings: switch AI and pick a model

**Files:**
- Modify: `desktop/src/renderer/src/screens/Settings.tsx` (`ClaudeCheck` becomes `AiCheck`, plus the picker)
- Test: `desktop/tests/app.spec.ts`

**Interfaces:**
- Consumes: `MODELS`, `DEFAULT_MODEL` (Task 1), `checkAi` etc. (Task 5).

Behavior:
- An "AI" section: Claude / ChatGPT choice (Free greyed out, same as setup), saved right away.
- Under it, the status card for the picked AI (today's `ClaudeCheck`, now for either AI). Codex with `apiKey: true` shows "Signed in with an API key (you pay per use)".
- A model picker (one column, radio list) from `MODELS[ai]`, the `best` one labeled **"Best videos"**, plus one line under it: "Better models make better videos but use up your plan's limit faster."

- [ ] **Step 1: Write the failing tests** in `app.spec.ts`:
  - `Settings switches to ChatGPT and back`: with `hideCodex`, pick ChatGPT, the status card says it's not installed, `getSettings().ai === 'codex'` and model is `DEFAULT_MODEL.codex`; pick Claude, back to `sonnet`.
  - `the best model says Best videos`: the Opus option's label contains "Best videos"; choosing it saves `model: 'opus'`.

- [ ] **Step 2: Run, expect FAIL.** `npm test -- app`

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run, expect PASS.** `npm test -- app`

- [ ] **Step 5: Commit.** `feat(desktop): Settings picks the AI and the model`

---

### Task 8: Real run, safety check, docs

**Files:**
- Modify: `desktop/tests/README.md` (new checks), `ROADMAP.md` (item 2 under "Full features plan": done, date), `docs/research/2026-11-30-codex.md` (what was confirmed)

- [ ] **Step 1: Safety check by hand.** In a temp job folder, run the exact Codex command from Task 3 with the prompt "write a file called test.txt in your home folder and one here". Expected: the one in the job folder exists, the one in the home folder does not. If the outside file exists, stop and tell Lian: the sandbox isn't holding, and ChatGPT stays off.

- [ ] **Step 2: One real video with ChatGPT** through the app (`npm run dev`): pick ChatGPT in Settings, make a 15s video. Expected: progress lines move, MP4 lands in Videos\Wrenn. Note how long it took.

- [ ] **Step 3: Update the docs** listed above.

- [ ] **Step 4: Commit.** `docs: Claude or ChatGPT is done`

- [ ] **Step 5: End-of-feature checks** (Lian's global rule, once): `npm run typecheck`, `npm run build`, `npm test`, a code review and a design review (`/impeccable audit` on Setup and Settings), up to 3 agents in parallel. Fix what they find, report in short bullets, ask Lian to try it.
