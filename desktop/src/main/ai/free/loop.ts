// The free AI's agent loop. Claude Code and Codex are agents: they read and write files by
// themselves. A plain chat API isn't, so Wrenn runs a small loop instead:
//
// 1. Send the template's rules (CLAUDE.md) as the instructions, plus the brief, the list of
//    files and the user's screenshots (as pictures, when the model takes pictures).
// 2. The model answers with tool calls: list_files, read_file, write_file (files.ts: only
//    inside the job folder), and done. Wrenn runs them and sends the answers back.
// 3. done writes done.json, and the job carries on as with the other AIs (render, sound...).
// At most maxCalls model answers per run (12), so one video fits in the free daily limit.
//
// Free models are often busy and make more mistakes than paid ones, so:
// - when a model is busy or broken, the next one in the list carries on, around and around
// - before a video counts as done, checkScene opens it for real, and the model gets the errors
//   back to fix. If the AI drops out later, the last version that worked is used.
//
// Plain fetch to an "OpenAI style" chat completions address (providers.ts). The key only goes
// to that address, in the Authorization header, and is never logged.
// No electron here, so the tests can run this file directly against a fake server.

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'fs'
import { extname, join } from 'path'

import { REVIEW_PROMPT } from '../review'
import { errorForFetch, errorForStatus, FREE_ERRORS, FreeAiError } from './errors'
import { FileToolError, listJobFiles, readJobFile, writeJobFile } from './files'

export type FreeAgentModel = { id: string; images: boolean; label?: string; via?: { baseUrl: string; key: string } }

export type FreeAgentOptions = {
  // The OpenAI style API address, like https://openrouter.ai/api/v1
  baseUrl: string
  key: string
  // In the order to try them. images: does it take pictures? Then the screenshots (or the look
  // check's stills) go in as pictures.
  // label: its name for the progress screen.
  // via: this model is at another service (the user's other free key), not at baseUrl.
  models: FreeAgentModel[]
  // The job folder
  dir: string
  // true: the look check run
  review: boolean
  maxCalls: number
  onActivity: (text: string) => void
  signal?: AbortSignal
  // How long one model answer may take. Free models can be slow.
  callTimeoutMs?: number
  // Opens the scene and says what's wrong with it (render.ts). Left out: nothing is checked.
  checkScene?: () => Promise<{ broken: string[]; wrong: string[]; weak: string[] }>
  // How long to wait when every model is busy, and when to give up (tests make them short)
  roundWaitMs?: number
  maxBusyMs?: number
  // Which model answered and which was busy, for the log. Never the key or what was said.
  log?: (line: string) => void
}

// ok: the loop finished and done.json is written (it may still say ok: false with a reason).
// Otherwise message says why, in words for the screen.
export type FreeAgentResult = { ok: true } | { ok: false; message: string }

type ToolCall = { id: string; type?: string; function: { name: string; arguments: string } }
type ChatMessage = Record<string, unknown> & { role: string }

// Room for a whole scene in one answer (the smaller free models allow about this much)
const MAX_ANSWER_TOKENS = 32_000
const MAX_PICTURES = 8
const MAX_PICTURE_BYTES = 4 * 1024 * 1024
const PICTURE_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }

// The tools, in the OpenAI "function" format both providers take
const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'list_files',
      description: 'List the files in the job folder (or one folder in it), with their sizes.',
      parameters: {
        type: 'object',
        properties: { folder: { type: 'string', description: 'Optional folder, like "assets". Leave out for everything.' } }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Read a text file from the job folder, like "scene/wrenn.js".',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Path inside the job folder.' } },
        required: ['path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description: 'Write a whole file (replaces it). Only files in scene/ are allowed, like "scene/index.html" and "scene/sound.json".',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Path inside the job folder, starting with scene/.' },
          content: { type: 'string', description: 'The complete file.' }
        },
        required: ['path', 'content']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'done',
      description:
        'Call this once at the very end, after scene/index.html and scene/sound.json are complete. It writes done.json for you.',
      parameters: {
        type: 'object',
        properties: {
          ok: { type: 'boolean', description: 'true if the video is ready, false if you could not make it.' },
          reason: { type: 'string', description: 'Only when ok is false: a short plain reason the user can understand.' }
        },
        required: ['ok']
      }
    }
  }
]

// Added after the template's own rules: how to work without a terminal, in few steps
function toolNotes(maxCalls: number): string {
  return `

## How you work here (read this first)

You have no terminal. You work only through 4 tools: list_files, read_file, write_file and done.
Paths are relative to the job folder, like scene/index.html. write_file always writes the whole file.
You have at most ${maxCalls} replies in total, so use few steps: call several tools in one reply when you can.
These rules, brief.json, the starter scene and scene/wrenn.js are all in this conversation already. Don't read or list files first: write the scene in your first reply.
A good plan: write scene/index.html and scene/sound.json in one reply, then call done.
When you call done, Wrenn opens your scene. If something is broken you get the errors back: fix them and call done again.
Calling done writes done.json for you, so you don't need to write it yourself.
Nobody reads your text replies: only the files count.`
}

// "assets/shot.png" -> a picture part for the chat API, or undefined if it's too big or unknown
function picturePart(dir: string, rel: string): Record<string, unknown> | undefined {
  const type = PICTURE_TYPES[extname(rel).toLowerCase()]
  if (!type) return undefined
  const full = join(dir, ...rel.split('/'))
  try {
    if (statSync(full).size > MAX_PICTURE_BYTES) return undefined
    return { type: 'image_url', image_url: { url: `data:${type};base64,${readFileSync(full).toString('base64')}` } }
  } catch {
    return undefined
  }
}

// The pictures in one folder of the job ("assets" or "review"), sorted, at most MAX_PICTURES
function picturesIn(dir: string, folder: string): string[] {
  const full = join(dir, folder)
  if (!existsSync(full)) return []
  return readdirSync(full, { withFileTypes: true })
    .filter((entry) => entry.isFile() && PICTURE_TYPES[extname(entry.name).toLowerCase()])
    .map((entry) => `${folder}/${entry.name}`)
    .sort()
    .slice(0, MAX_PICTURES)
}

function readText(dir: string, rel: string): string {
  try {
    return readJobFile(dir, rel)
  } catch {
    return '(missing)'
  }
}

// The first message: the task, the brief, the file list, and the pictures
function firstMessage(options: FreeAgentOptions, images: boolean): ChatMessage {
  const { dir, review } = options
  const parts: Record<string, unknown>[] = []
  const text = review
    ? `${REVIEW_PROMPT}\n\nWhen you're finished, call done.\n\nThe scene as it is now (scene/index.html):\n\n${readText(dir, 'scene/index.html')}`
    : `Make my video.\n\nbrief.json:\n${readText(dir, 'brief.json')}\n\nFiles in this folder:\n${listJobFiles(dir)}\n\nThe starter scene (scene/index.html):\n\n${readText(dir, 'scene/index.html')}`
  parts.push({ type: 'text', text: `${text}\n\nWrenn's helpers (scene/wrenn.js, you can't change this file):\n\n${readText(dir, 'scene/wrenn.js')}` })

  const pictures = picturesIn(dir, review ? 'review' : 'assets')
  if (images) {
    for (const rel of pictures) {
      const picture = picturePart(dir, rel)
      if (!picture) continue
      parts.push({ type: 'text', text: `Picture: ${rel}` })
      parts.push(picture)
    }
  } else if (pictures.length) {
    parts.push({
      type: 'text',
      text: `This model can't see pictures. The pictures are: ${pictures.join(', ')}. Work from their names and sizes.`
    })
  }
  return { role: 'user', content: parts }
}

// One model call. Throws FreeAiError with words for the screen.
async function chat(options: FreeAgentOptions, model: FreeAgentModel, messages: ChatMessage[]): Promise<ChatMessage> {
  const { baseUrl, key } = model.via ?? options
  const timeout = AbortSignal.timeout(options.callTimeoutMs ?? 240_000)
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
  let response: Response
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
        // OpenRouter shows the app's name on its activity page. No user info.
        'X-Title': 'Wrenn'
      },
      body: JSON.stringify({ model: model.id, messages, tools: TOOLS, tool_choice: 'auto', max_tokens: MAX_ANSWER_TOKENS }),
      signal
    })
  } catch (error) {
    if (options.signal?.aborted) throw new FreeAiError('Cancelled')
    throw errorForFetch(error)
  }

  let text: string
  try {
    text = await response.text()
  } catch (error) {
    if (options.signal?.aborted) throw new FreeAiError('Cancelled')
    throw errorForFetch(error)
  }
  if (!response.ok) throw errorForStatus(response.status, text)
  let json: { choices?: { message?: ChatMessage }[]; error?: { code?: unknown } }
  try {
    json = JSON.parse(text)
  } catch {
    throw new FreeAiError(FREE_ERRORS.failed, 'model')
  }
  // OpenRouter can answer 200 with an error inside (for example when the model's host is busy)
  if (json?.error) {
    const code = Number(json.error.code)
    throw errorForStatus(Number.isFinite(code) ? code : 500, JSON.stringify(json.error))
  }
  const message = json?.choices?.[0]?.message
  if (!message || typeof message !== 'object') throw new FreeAiError(FREE_ERRORS.failed, 'model')
  return { ...message, role: 'assistant' }
}

// Waits, but a cancel ends the wait right away
function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve()
    const end = (): void => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', end)
      resolve()
    }
    const timer = setTimeout(end, ms)
    signal?.addEventListener('abort', end, { once: true })
  })
}

// Free models are shared by everyone, so at busy times most of them say "too many requests" and
// one of them has room (measured 2026-12-27: 4 of 6 busy, and those answers don't count for the
// daily limit). So Wrenn goes around the whole list until one answers, for this long at most.
const MAX_BUSY_MS = 6 * 60 * 1000
// Between two rounds, when every model was busy
const ROUND_WAIT_MS = 15_000
// A model that breaks this often is left out for the rest of the run
const MAX_BREAKS = 2

// Asks the current model, and goes around to the next one when it's busy or broken.
// The conversation so far goes along, so the next model carries on where the last one stopped.
class Chat {
  private readonly models: (FreeAgentModel & { breaks: number })[]
  readonly messages: ChatMessage[]

  constructor(private readonly options: FreeAgentOptions, rules: string) {
    this.models = options.models.map((model) => ({ ...model, breaks: 0 }))
    this.messages = [{ role: 'system', content: rules + toolNotes(options.maxCalls) }, firstMessage(options, this.models[0].images)]
  }

  async ask(): Promise<ChatMessage> {
    const { options, messages, models } = this
    const roundWait = options.roundWaitMs ?? ROUND_WAIT_MS
    const giveUpAt = Date.now() + (options.maxBusyMs ?? MAX_BUSY_MS)
    // Models asked since the last wait
    let asked = 0
    for (;;) {
      const model = models[0]
      const startedAt = Date.now()
      // An answer can take a minute or two, so say who's working
      if (model.label) options.onActivity(`${model.label} is working on your video`)
      try {
        const reply = await chat(options, model, messages)
        options.log?.(`${model.id}: answered in ${Math.round((Date.now() - startedAt) / 1000)}s`)
        messages.push(reply)
        return reply
      } catch (error) {
        if (!(error instanceof FreeAiError) || options.signal?.aborted) throw error
        if (error.kind === 'stop') {
          // Today's limit is used up, or the key stopped working: every model of this service is out.
          // The user's other free key can still finish the video.
          const others = models.filter((other) => other.via?.baseUrl !== model.via?.baseUrl)
          if (!others.length) throw error
          options.log?.(`${model.id}: stop, on to the other service`)
          models.splice(0, models.length, ...others)
          asked = 0
          this.handOver()
          continue
        }
        options.log?.(`${model.id}: ${error.kind} after ${Math.round((Date.now() - startedAt) / 1000)}s`)
        if (error.kind === 'model' && model.images && !options.review) {
          // Some hosts answer, but not with pictures (NVIDIA's picture check was down on
          // 2026-12-27). Ask the same model again without them. The look check needs them, though.
          model.images = false
          this.handOver()
          continue
        }
        if (error.kind !== 'busy' && ++model.breaks >= MAX_BREAKS) {
          // The last model left: say what went wrong with it
          if (models.length === 1) throw error
          models.shift()
        } else {
          models.push(models.shift()!)
        }
        asked++
        if (asked >= models.length) {
          if (Date.now() + roundWait > giveUpAt) throw error
          options.onActivity('The free AI is busy, waiting for a spot')
          await wait(roundWait, options.signal)
          if (options.signal?.aborted) throw new FreeAiError('Cancelled')
          asked = 0
        }
        if (models[0] !== model) this.handOver()
      }
    }
  }

  // Gets the conversation ready for another model
  private handOver(): void {
    // Notes one model made for itself ("reasoning") can be turned down by another one
    for (const message of this.messages) {
      delete message.reasoning
      delete message.reasoning_details
    }
    this.messages[1] = firstMessage(this.options, this.models[0].images)
  }
}

function writeDone(dir: string, ok: boolean, reason?: string): void {
  const done = ok ? { ok: true } : { ok: false, reason: reason?.trim().slice(0, 300) || "The free AI couldn't make this video." }
  writeFileSync(join(dir, 'done.json'), JSON.stringify(done), 'utf8')
}

// Runs one tool call. Returns the answer for the model, and whether the run is finished.
function runTool(dir: string, call: ToolCall, onActivity: (text: string) => void): { answer: string; finished?: 'ready' | 'gave-up' } {
  let args: Record<string, unknown>
  try {
    args = call.function.arguments ? JSON.parse(call.function.arguments) : {}
    if (!args || typeof args !== 'object') throw new Error()
  } catch {
    return { answer: 'Error: the arguments were not valid JSON, or your reply was cut off because it was too long. Try again with a shorter file.' }
  }
  try {
    switch (call.function.name) {
      case 'list_files':
        onActivity('Looking at your files')
        return { answer: listJobFiles(dir, args.folder) }
      case 'read_file':
        onActivity('Looking at your files')
        return { answer: readJobFile(dir, args.path) }
      case 'write_file': {
        onActivity('Building your scenes')
        const written = writeJobFile(dir, args.path, args.content)
        return { answer: `Saved ${written}.` }
      }
      case 'done':
        if (args.ok === true && !existsSync(join(dir, 'scene', 'index.html'))) {
          return { answer: 'Error: scene/index.html is missing. Write it first, then call done.' }
        }
        if (args.ok !== true) writeDone(dir, false, typeof args.reason === 'string' ? args.reason : undefined)
        return { answer: 'Done.', finished: args.ok === true ? 'ready' : 'gave-up' }
      default:
        return { answer: `Error: there is no tool called ${call.function.name}.` }
    }
  } catch (error) {
    if (error instanceof FileToolError) return { answer: `Error: ${error.message}` }
    return { answer: "Error: that didn't work. Try something else." }
  }
}

export async function runFreeAgent(options: FreeAgentOptions): Promise<FreeAgentResult> {
  const { dir, maxCalls } = options
  // Only tell the screen when the activity changes
  let lastActivity = ''
  const onActivity = (text: string): void => {
    if (text === lastActivity) return
    lastActivity = text
    options.onActivity(text)
  }
  let rules = ''
  try {
    rules = readFileSync(join(dir, 'CLAUDE.md'), 'utf8')
  } catch {
    // Every job folder has it. Without it the tool notes still say what to do.
  }
  const chatting = new Chat(options, rules)
  const { messages } = chatting
  const scenes = new SceneKeeper(options)
  let wroteScene = false
  let nudged = false

  try {
    for (let call = 1; call <= maxCalls; call++) {
      if (options.signal?.aborted) return { ok: false, message: 'Cancelled' }
      const reply = await chatting.ask()
      const calls = Array.isArray(reply.tool_calls) ? (reply.tool_calls as ToolCall[]) : []

      if (calls.length === 0) {
        // Weaker models often just say "it's ready" instead of calling done
        if (wroteScene) {
          const problems = await scenes.problems()
          if (!problems) return finishOk(dir)
          messages.push({ role: 'user', content: problems })
          continue
        }
        if (nudged) return { ok: false, message: FREE_ERRORS.outOfSteps }
        nudged = true
        messages.push({ role: 'user', content: 'Use the tools: write scene/index.html and scene/sound.json with write_file, then call done.' })
        continue
      }

      for (const toolCall of calls) {
        if (options.signal?.aborted) return { ok: false, message: 'Cancelled' }
        const { answer, finished } = runTool(dir, toolCall, onActivity)
        if (toolCall.function?.name === 'write_file' && answer.startsWith('Saved scene/')) wroteScene = true
        if (finished === 'gave-up') return { ok: true }
        const problems = finished ? await scenes.problems() : ''
        if (finished && !problems) return finishOk(dir)
        messages.push({ role: 'tool', tool_call_id: toolCall.id, content: problems || answer })
      }
    }
  } catch (error) {
    if (options.signal?.aborted) return { ok: false, message: 'Cancelled' }
    // The AI dropped out (daily limit, no internet...), but a scene that works is still a video
    if (wroteScene && (await scenes.useWorkingScene())) return finishOk(dir)
    return { ok: false, message: error instanceof FreeAiError ? error.message : FREE_ERRORS.failed }
  }
  if (options.signal?.aborted) return { ok: false, message: 'Cancelled' }
  if (wroteScene && (await scenes.useWorkingScene())) return finishOk(dir)
  return { ok: false, message: FREE_ERRORS.outOfSteps }
}

function finishOk(dir: string): FreeAgentResult {
  writeDone(dir, true)
  return { ok: true }
}

// Checks the scene when the AI says it's done, and remembers the last one that worked
class SceneKeeper {
  private working: string | undefined
  // Looks are only sent back once: a small thing in a corner must not use up every step
  private toldWeak = false

  constructor(private readonly options: FreeAgentOptions) {}

  private get file(): string {
    return join(this.options.dir, 'scene', 'index.html')
  }

  // What the AI must fix, or '' when the scene is good enough
  async problems(): Promise<string> {
    if (!this.options.checkScene) return ''
    const { broken, wrong, weak } = await this.options.checkScene()
    if (!broken.length) this.working = readFileSync(this.file, 'utf8')
    const mustFix = [...broken, ...wrong]
    if (mustFix.length) {
      return `Error: Wrenn opened your scene and it's not right yet. Fix this, write the file again, then call done:\n- ${mustFix.join('\n- ')}`
    }
    if (!weak.length || this.toldWeak) return ''
    this.toldWeak = true
    return `Your scene works, but these look wrong. Fix them, write the file again, then call done:\n- ${weak.join('\n- ')}`
  }

  // Leaves a scene that works in the folder, if there is one: the newest, or the last that passed
  async useWorkingScene(): Promise<boolean> {
    if (!this.options.checkScene) return false
    try {
      const { broken } = await this.options.checkScene()
      if (!broken.length) return true
    } catch {
      return false
    }
    if (this.working === undefined) return false
    writeFileSync(this.file, this.working, 'utf8')
    return true
  }
}
