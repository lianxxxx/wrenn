# Free AI option: make videos without paying for Claude or ChatGPT

Written 2026-12-19. Part of the "full features" plan (step 3). Lian approved the plan; the choices below are mine, flagged where she may want another one.

## Why

Wrenn's biggest selling point (Lian, 2026-11-27): anyone can try it for free. Today you need a paid Claude or ChatGPT plan.

## What's free right now (checked 2026-12-19)

- **OpenRouter**: free models (names end in `:free`). 20 requests a minute, 50 a day (1,000 a day after a one-time $10 top-up). One key, many models. Some free models may use your prompts for training.
- **Google Gemini (AI Studio key)**: free Flash models, but the free daily limit is small and Google doesn't publish exact numbers (one reading: 20 requests a day). Free tier prompts can be used to improve Google's products.
- Numbers come from blogs, not the official pages, so the app must handle "limit reached" errors well instead of trusting fixed numbers.

## The idea

A third AI choice next to Claude and ChatGPT: **Free (OpenRouter or Gemini)**. The user pastes a free key. Nothing to install, no terminal, no sign-in window.

Both services speak the same "OpenAI style" chat API with tool calls, so Wrenn needs one small client (plain `fetch`, no new package) with two base addresses.

## How a video gets made

Claude Code and Codex are agents: they read and write files by themselves. A plain API isn't, so Wrenn runs a small agent loop itself:

1. Wrenn sends the template's CLAUDE.md as the instructions, plus the brief, the list of files in the job folder and the user's screenshots (as pictures, when the model takes pictures).
2. The model can call 3 tools: `list_files`, `read_file`, `write_file`. They only work inside the job folder (same rule as the Codex sandbox).
3. The model writes the scene files, then calls `done`. Wrenn writes `done.json` and the job carries on as today (render, sound, look check).
4. Budget: at most 12 model calls per video, so one video fits in the 50-a-day limit a few times over.

## On the screen

- Setup: "Claude, ChatGPT or Free?" The Free card is no longer greyed out.
- Free setup: pick OpenRouter or Gemini, a link to get a key, a box to paste it, a "Check key" button.
- Clear warning, short: "Free models make simpler videos, have daily limits, and some free plans may use what you send to train their AI. Don't upload anything private."
- Settings: switch between the three, change or remove the key, pick the model.
- When the daily limit is hit: "You've used today's free videos. Try again tomorrow, or switch to Claude or ChatGPT in Settings."

## Keys

Saved like the ElevenLabs key: encrypted with Windows' own protection (`safeStorage`), never logged, never sent anywhere but the provider.

## Models

- OpenRouter: Wrenn asks OpenRouter for its model list and only shows free models that support tool calls. The best known one is marked "Best videos".
- Gemini: the current free Flash model.

## Not in this version

- Free local models on the user's own computer (Ollama): too slow and too heavy for most laptops.
- Voiceover with free models.

## Choices Lian may want to change

- Gemini included or OpenRouter only (Gemini's free limit is very small).
- The 12-call budget.
