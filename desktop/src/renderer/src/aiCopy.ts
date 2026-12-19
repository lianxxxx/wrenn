// The words the Setup and Settings screens use for each AI. On screens the AI is "Claude" or
// "ChatGPT". The tool's own name ("Claude Code", "Codex") only shows where the user needs it,
// like the install button.

import type { AiId, FreeProvider } from '../../preload'

export type AiCopy = {
  // On screens: "Claude" / "ChatGPT"
  name: string
  // The tool Wrenn installs and runs: "Claude Code" / "Codex"
  tool: string
  // Under the setup title, once this AI is picked
  intro: string
  // While the hidden installer runs
  installing: string
  // If the install call itself breaks (the main process sends its own message otherwise)
  installError: string
  // The maker's install guide, the fallback if the one-click install doesn't work
  guideUrl: string
  // For people who don't pay for this AI yet
  planUrl: string
  planText: string
}

export const AI_COPY: Record<AiId, AiCopy> = {
  claude: {
    name: 'Claude',
    tool: 'Claude Code',
    intro: "Wrenn uses Claude Code, an AI helper from Anthropic, to build your videos. We'll get it ready in a couple of clicks.",
    installing: 'Installing Claude Code. This takes about a minute.',
    installError: "Couldn't install Claude Code. Try again, or follow Anthropic's guide.",
    guideUrl: 'https://code.claude.com/docs/en/setup',
    planUrl: 'https://claude.ai',
    planText: 'No Claude plan yet? Get one at claude.ai'
  },
  codex: {
    name: 'ChatGPT',
    tool: 'Codex',
    intro: "Wrenn uses Codex, ChatGPT's coding helper from OpenAI, to build your videos. We'll get it ready in a couple of clicks.",
    installing: "Installing Codex, ChatGPT's coding helper. This takes about a minute.",
    installError: "Couldn't install Codex. Try again, or follow OpenAI's guide.",
    guideUrl: 'https://github.com/openai/codex',
    planUrl: 'https://chatgpt.com',
    planText: 'No ChatGPT plan yet? Get one at chatgpt.com'
  },
  // Nothing to install for the free AI: only the name and intro are used (FreeAiSetup has the rest)
  free: {
    name: 'Free',
    tool: 'Free AI',
    intro: 'Wrenn uses a free AI model with your own free key. No plan, nothing to install.',
    installing: '',
    installError: '',
    guideUrl: 'https://openrouter.ai/settings/keys',
    planUrl: 'https://openrouter.ai/settings/keys',
    planText: 'Get a free key'
  }
}

// The free AI's warning, short (from the spec)
export const FREE_WARNING =
  "Free models make simpler videos, have daily limits, and some free plans may use what you send to train their AI. Don't upload anything private."

// The two free services. keyPage: where people make a free key (same as main/ai/free.ts).
export const FREE_PROVIDER_COPY: Record<FreeProvider, { name: string; hint: string; keyPage: string; keyLink: string }> = {
  openrouter: {
    name: 'OpenRouter',
    hint: 'Many free models',
    keyPage: 'https://openrouter.ai/settings/keys',
    keyLink: 'Get a free OpenRouter key'
  },
  gemini: {
    name: 'Google Gemini',
    hint: 'Small daily limit',
    keyPage: 'https://aistudio.google.com/apikey',
    keyLink: 'Get a free Gemini key'
  }
}

// Codex signed in with an API key instead of a ChatGPT account: it works, but costs money per video
export const API_KEY_NOTE = 'Signed in with an API key (you pay per use).'

// Codex's safety sandbox didn't work on this computer, so Wrenn won't run it
export const NO_SANDBOX_NOTE = "ChatGPT can't run safely on this computer yet, so Wrenn won't use it. Pick Claude instead."
