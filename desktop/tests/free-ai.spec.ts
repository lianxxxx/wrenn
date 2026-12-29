// The free AI (OpenRouter or Gemini): the small agent loop that runs inside Wrenn, its file tools,
// its error messages and how it picks a model. No app window. The "provider" is a fake server on
// this computer (node http on 127.0.0.1) that plays a scripted conversation, so nothing is sent
// to OpenRouter or Google and no real key is used.

import { expect, test } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'fs'
import { createServer, type IncomingMessage, type Server } from 'http'
import type { AddressInfo } from 'net'
import { tmpdir } from 'os'
import { join } from 'path'

import { FREE_ERRORS, messageForStatus } from '../src/main/ai/free/errors'
import { safeJobPath, writeJobFile } from '../src/main/ai/free/files'
import { runFreeAgent, type FreeAgentOptions } from '../src/main/ai/free/loop'
import { modelsToTry, parseOpenRouterModels, pickGeminiFlash, parseRequestsLeft } from '../src/main/ai/free/providers'

// ---------------------------------------------------------------------------
// The fake provider
// ---------------------------------------------------------------------------

type Reply = { status?: number; body: unknown; headers?: Record<string, string> }
type Seen = { url: string; auth: string; body: { model: string; messages: Message[]; tools?: unknown[] } }
type Message = { role: string; content?: unknown; tool_call_id?: string; tool_calls?: unknown[] }

// Serves the scripted replies in order (the last one again if the script runs out).
// Remembers every request it got.
async function fakeProvider(script: Reply[]): Promise<{ url: string; seen: Seen[]; close: () => Promise<void> }> {
  const seen: Seen[] = []
  const server: Server = createServer(async (req: IncomingMessage, res) => {
    let text = ''
    for await (const chunk of req) text += String(chunk)
    seen.push({ url: req.url ?? '', auth: String(req.headers.authorization ?? ''), body: JSON.parse(text || '{}') })
    const reply = script[Math.min(seen.length - 1, script.length - 1)]
    res.writeHead(reply.status ?? 200, { 'content-type': 'application/json', ...reply.headers })
    res.end(JSON.stringify(reply.body))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  return {
    url: `http://127.0.0.1:${port}/v1`,
    seen,
    close: () => new Promise((resolve) => server.close(() => resolve()))
  }
}

let callNumber = 0
// One model reply that calls tools
function toolReply(...calls: [string, Record<string, unknown>][]): Reply {
  return {
    body: {
      choices: [
        {
          message: {
            role: 'assistant',
            content: null,
            tool_calls: calls.map(([name, args]) => ({
              id: `call_${++callNumber}`,
              type: 'function',
              function: { name, arguments: JSON.stringify(args) }
            }))
          }
        }
      ]
    }
  }
}

function textReply(text: string): Reply {
  return { body: { choices: [{ message: { role: 'assistant', content: text } }] } }
}

// A job folder like the one jobs/ makes: rules, brief, starter scene and one screenshot
function makeJobFolder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'wrenn-free-'))
  writeFileSync(join(dir, 'CLAUDE.md'), '# Wrenn video job\nRULES-FROM-THE-TEMPLATE\n')
  writeFileSync(join(dir, 'brief.json'), JSON.stringify({ brandName: 'Trackr', length: '15' }))
  mkdirSync(join(dir, 'scene'))
  writeFileSync(join(dir, 'scene', 'index.html'), '<!-- starter -->')
  writeFileSync(join(dir, 'scene', 'wrenn.js'), 'window.Wrenn = {}')
  mkdirSync(join(dir, 'assets'))
  // A real (tiny) PNG header is enough: the loop only reads the bytes
  writeFileSync(join(dir, 'assets', 'shot.png'), Buffer.from('89504e470d0a1a0a', 'hex'))
  return dir
}

function options(dir: string, url: string, extra: Partial<FreeAgentOptions> = {}): FreeAgentOptions {
  return {
    baseUrl: url,
    key: 'test-key-123',
    models: [{ id: 'some/model:free', images: true }],
    roundWaitMs: 1,
    maxBusyMs: 200,
    dir,
    review: false,
    maxCalls: 12,
    onActivity: () => undefined,
    ...extra
  }
}

// ---------------------------------------------------------------------------
// The agent loop
// ---------------------------------------------------------------------------

test('a scripted conversation writes the scene, calls done, and done.json says ok', async () => {
  const dir = makeJobFolder()
  const provider = await fakeProvider([
    toolReply(['list_files', {}], ['read_file', { path: 'scene/wrenn.js' }]),
    toolReply(
      ['write_file', { path: 'scene/index.html', content: '<html>my video</html>' }],
      ['write_file', { path: 'scene/sound.json', content: '{ "hits": [] }' }]
    ),
    toolReply(['done', { ok: true }])
  ])
  const activity: string[] = []
  try {
    const result = await runFreeAgent(options(dir, provider.url, { onActivity: (text) => activity.push(text) }))
    expect(result).toEqual({ ok: true })

    expect(readFileSync(join(dir, 'scene', 'index.html'), 'utf8')).toBe('<html>my video</html>')
    expect(readFileSync(join(dir, 'scene', 'sound.json'), 'utf8')).toBe('{ "hits": [] }')
    expect(JSON.parse(readFileSync(join(dir, 'done.json'), 'utf8'))).toEqual({ ok: true })
    expect(activity).toEqual(['Looking at your files', 'Building your scenes'])

    // 3 model calls, each to chat/completions with the key and the model
    expect(provider.seen).toHaveLength(3)
    for (const request of provider.seen) {
      expect(request.url).toBe('/v1/chat/completions')
      expect(request.auth).toBe('Bearer test-key-123')
      expect(request.body.model).toBe('some/model:free')
      expect(request.body.tools).toHaveLength(4)
    }

    // The first call: the template rules as instructions, the brief and the screenshot as a picture
    const first = provider.seen[0].body.messages
    expect(first[0].role).toBe('system')
    expect(String(first[0].content)).toContain('RULES-FROM-THE-TEMPLATE')
    const user = JSON.stringify(first[1].content)
    expect(user).toContain('Trackr')
    expect(user).toContain('assets/shot.png')
    expect(user).toContain('data:image/png;base64,')

    // The second call got the answers of both tools back
    const second = provider.seen[1].body.messages
    const toolAnswers = second.filter((m) => m.role === 'tool')
    expect(toolAnswers).toHaveLength(2)
    expect(String(toolAnswers[0].content)).toContain('scene/wrenn.js')
    expect(String(toolAnswers[1].content)).toContain('window.Wrenn = {}')
  } finally {
    await provider.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a model without pictures gets no pictures, only their names', async () => {
  const dir = makeJobFolder()
  const provider = await fakeProvider([
    toolReply(['write_file', { path: 'scene/index.html', content: 'x' }]),
    toolReply(['done', { ok: true }])
  ])
  try {
    await runFreeAgent(options(dir, provider.url, { models: [{ id: 'blind/model:free', images: false }] }))
    const user = JSON.stringify(provider.seen[0].body.messages[1].content)
    expect(user).toContain('assets/shot.png')
    expect(user).not.toContain('data:image')
  } finally {
    await provider.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('done with ok false passes the reason on in done.json', async () => {
  const dir = makeJobFolder()
  const provider = await fakeProvider([toolReply(['done', { ok: false, reason: 'Your logo file is empty.' }])])
  try {
    expect(await runFreeAgent(options(dir, provider.url))).toEqual({ ok: true })
    expect(JSON.parse(readFileSync(join(dir, 'done.json'), 'utf8'))).toEqual({ ok: false, reason: 'Your logo file is empty.' })
  } finally {
    await provider.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a reply with no tool calls after the scene is written counts as done', async () => {
  const dir = makeJobFolder()
  const provider = await fakeProvider([
    toolReply(['write_file', { path: 'scene/index.html', content: 'x' }]),
    textReply('Your video is ready.')
  ])
  try {
    expect(await runFreeAgent(options(dir, provider.url))).toEqual({ ok: true })
    expect(JSON.parse(readFileSync(join(dir, 'done.json'), 'utf8'))).toEqual({ ok: true })
  } finally {
    await provider.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the loop stops after 12 model calls', async () => {
  const dir = makeJobFolder()
  const provider = await fakeProvider([toolReply(['list_files', {}])])
  try {
    const result = await runFreeAgent(options(dir, provider.url))
    expect(result).toEqual({ ok: false, message: FREE_ERRORS.outOfSteps })
    expect(provider.seen).toHaveLength(12)
    expect(existsSync(join(dir, 'done.json'))).toBe(false)
  } finally {
    await provider.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the look check run sends the stills and the review prompt', async () => {
  const dir = makeJobFolder()
  mkdirSync(join(dir, 'review'))
  writeFileSync(join(dir, 'review', 'still-01.5s.png'), Buffer.from('89504e47', 'hex'))
  const provider = await fakeProvider([toolReply(['done', { ok: true }])])
  try {
    await runFreeAgent(options(dir, provider.url, { review: true }))
    const user = JSON.stringify(provider.seen[0].body.messages[1].content)
    expect(user).toContain('Look at the pictures in review/')
    expect(user).toContain('review/still-01.5s.png')
    expect(user).toContain('data:image/png;base64,')
    // The current scene comes along, so the model doesn't need a step to read it
    expect(user).toContain('<!-- starter -->')
  } finally {
    await provider.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a cancel stops the loop', async () => {
  const dir = makeJobFolder()
  const provider = await fakeProvider([toolReply(['list_files', {}])])
  const abort = new AbortController()
  try {
    const result = await runFreeAgent(
      options(dir, provider.url, { signal: abort.signal, onActivity: () => abort.abort() })
    )
    expect(result.ok).toBe(false)
    expect(provider.seen.length).toBeLessThanOrEqual(2)
  } finally {
    await provider.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

for (const [status, body, expected] of [
  [429, { error: { message: 'Rate limit exceeded: free-models-per-day' } }, FREE_ERRORS.limit],
  [429, { error: { message: 'Rate limit exceeded: free-models-per-min' } }, FREE_ERRORS.busy],
  [402, { error: { message: 'Insufficient credits' } }, FREE_ERRORS.limit],
  [404, { error: { message: 'No endpoints found matching your data policy' } }, FREE_ERRORS.privacy],
  [401, { error: { message: 'No auth credentials found' } }, FREE_ERRORS.badKey],
  [403, { error: { message: 'Forbidden' } }, FREE_ERRORS.badKey],
  [400, [{ error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } }], FREE_ERRORS.badKey],
  [500, { error: { message: 'oops' } }, FREE_ERRORS.failed]
] as [number, unknown, string][]) {
  test(`HTTP ${status} from the provider says: ${expected.slice(0, 40)}...`, async () => {
    const dir = makeJobFolder()
    const provider = await fakeProvider([{ status, body }])
    try {
      expect(await runFreeAgent(options(dir, provider.url))).toEqual({ ok: false, message: expected })
      expect(existsSync(join(dir, 'done.json'))).toBe(false)
    } finally {
      await provider.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
}

const BUSY: Reply = { status: 429, body: { error: { message: 'Provider returned error: temporarily rate-limited' } } }
const WRITE = (content: string): Reply => toolReply(['write_file', { path: 'scene/index.html', content }])
const DONE = toolReply(['done', { ok: true }])

// Runs a script against the loop and cleans up. look: read files before the folder is gone.
async function runScript(
  script: Reply[],
  extra: Partial<FreeAgentOptions>,
  look: (result: Awaited<ReturnType<typeof runFreeAgent>>, seen: Seen[], dir: string) => void
): Promise<void> {
  const dir = makeJobFolder()
  const provider = await fakeProvider(script)
  try {
    look(await runFreeAgent(options(dir, provider.url, extra)), provider.seen, dir)
  } finally {
    await provider.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

test('a busy model is asked again, and the video still gets made', async () => {
  await runScript([BUSY, WRITE('x'), BUSY, DONE], {}, (result, seen) => {
    expect(result).toEqual({ ok: true })
    expect(seen).toHaveLength(4)
  })
})

test('a busy model hands over to the next one, with the work so far', async () => {
  const models = [
    { id: 'first/sees:free', images: true },
    { id: 'second/blind:free', images: false }
  ]
  await runScript([WRITE('x'), BUSY, DONE], { models }, (result, seen) => {
    expect(result).toEqual({ ok: true })
    expect(seen.map((s) => s.body.model)).toEqual(['first/sees:free', 'first/sees:free', 'second/blind:free'])
    const last = seen[2].body.messages
    // The first model's file is in the conversation, but no pictures: this one can't see them
    expect(last.some((m) => m.role === 'tool' && String(m.content).includes('Saved scene/index.html'))).toBe(true)
    expect(JSON.stringify(last)).not.toContain('data:image')
  })
})

test('every model busy: Wrenn goes around until one has room, and says it is waiting', async () => {
  const models = ['a/a:free', 'b/b:free', 'c/c:free'].map((id) => ({ id, images: true }))
  const activity: string[] = []
  await runScript([BUSY, BUSY, BUSY, BUSY, WRITE('x'), DONE], { models, maxBusyMs: 10_000, onActivity: (text) => activity.push(text) }, (result, seen) => {
    expect(result).toEqual({ ok: true })
    // Once a model answers, it stays on the job
    expect(seen.map((s) => s.body.model[0]).join('')).toBe('abcabb')
    expect(activity).toContain('The free AI is busy, waiting for a spot')
  })
})

test('the screen hears which model is working', async () => {
  const models = [{ id: 'a/a:free', images: true, label: 'Alpha' }, { id: 'b/b:free', images: true, label: 'Beta' }]
  const activity: string[] = []
  await runScript([BUSY, WRITE('x'), DONE], { models, onActivity: (text) => activity.push(text) }, (result) => {
    expect(result).toEqual({ ok: true })
    expect(activity.slice(0, 2)).toEqual(['Alpha is working on your video', 'Beta is working on your video'])
  })
})

test('a model that fails on pictures is asked again without them', async () => {
  const noPictures: Reply = { status: 503, body: { error: { message: 'content safety screening is temporarily unavailable' } } }
  await runScript([noPictures, WRITE('x'), DONE], {}, (result, seen) => {
    expect(result).toEqual({ ok: true })
    expect(JSON.stringify(seen[0].body.messages)).toContain('data:image')
    expect(JSON.stringify(seen[1].body.messages)).not.toContain('data:image')
    expect(JSON.stringify(seen[1].body.messages)).toContain('assets/shot.png')
  })
})

test('a model that keeps breaking is left out', async () => {
  const models = ['a/a:free', 'b/b:free'].map((id) => ({ id, images: false }))
  const broken: Reply = { status: 404, body: { error: { message: 'Not found' } } }
  await runScript([broken, BUSY, broken, BUSY, BUSY, WRITE('x'), DONE], { models, maxBusyMs: 10_000 }, (result, seen) => {
    expect(result).toEqual({ ok: true })
    expect(seen.map((s) => s.body.model[0]).join('')).toBe('ababbbb')
  })
})

test('the daily limit is used up: the other service finishes, with its own key', async () => {
  const other = await fakeProvider([WRITE('x'), DONE])
  const models = [
    { id: 'a/a:free', images: true },
    { id: 'b/b:free', images: true },
    { id: 'gemini-flash', images: true, via: { baseUrl: other.url, key: 'the-other-key' } }
  ]
  const limit: Reply = { status: 429, body: { error: { message: 'Rate limit exceeded: free-models-per-day' } } }
  try {
    await runScript([limit], { models }, (result, seen) => {
      expect(result).toEqual({ ok: true })
      // The second model of the full service isn't even asked
      expect(seen).toHaveLength(1)
      expect(other.seen.map((s) => s.body.model)).toEqual(['gemini-flash', 'gemini-flash'])
      expect(JSON.stringify(other.seen.map((s) => s.auth))).toContain('the-other-key')
      expect(JSON.stringify(seen)).not.toContain('the-other-key')
    })
  } finally {
    await other.close()
  }
})

test('the daily limit stops right away: no retry, no other model', async () => {
  const models = [
    { id: 'a/a:free', images: true },
    { id: 'b/b:free', images: true }
  ]
  const limit: Reply = { status: 429, body: { error: { message: 'Rate limit exceeded: free-models-per-day' } } }
  await runScript([limit], { models }, (result, seen) => {
    expect(result).toEqual({ ok: false, message: FREE_ERRORS.limit })
    expect(seen).toHaveLength(1)
  })
})

test('a broken scene goes back to the model with the error, and only a fixed one is done', async () => {
  let checks = 0
  const checkScene: FreeAgentOptions['checkScene'] = async () =>
    ++checks === 1 ? { broken: ['Uncaught SyntaxError: oops (line 12)'], wrong: [], weak: [] } : { broken: [], wrong: [], weak: [] }
  await runScript([WRITE('broken'), DONE, WRITE('fixed'), DONE], { checkScene }, (result, seen, dir) => {
    expect(result).toEqual({ ok: true })
    expect(JSON.stringify(seen[2].body.messages)).toContain('oops (line 12)')
    expect(readFileSync(join(dir, 'scene', 'index.html'), 'utf8')).toBe('fixed')
  })
})

test('looks that are wrong are sent back once, not forever', async () => {
  const checkScene: FreeAgentOptions['checkScene'] = async () => ({ broken: [], wrong: [], weak: ['The frame at 5.0s is empty.'] })
  await runScript([WRITE('x'), DONE, DONE], { checkScene }, (result, seen) => {
    expect(result).toEqual({ ok: true })
    expect(seen).toHaveLength(3)
  })
})

test('the limit hits while fixing: the last scene that worked is still the video', async () => {
  const checkScene = (dir: string): FreeAgentOptions['checkScene'] => async () =>
    readFileSync(join(dir, 'scene', 'index.html'), 'utf8') === 'works'
      ? { broken: [], wrong: [], weak: ['Text in a corner.'] }
      : { broken: ['broken now'], wrong: [], weak: [] }
  const dir = makeJobFolder()
  const provider = await fakeProvider([WRITE('works'), DONE, WRITE('worse'), { status: 402, body: {} }])
  try {
    expect(await runFreeAgent(options(dir, provider.url, { checkScene: checkScene(dir) }))).toEqual({ ok: true })
    expect(readFileSync(join(dir, 'scene', 'index.html'), 'utf8')).toBe('works')
    expect(JSON.parse(readFileSync(join(dir, 'done.json'), 'utf8'))).toEqual({ ok: true })
  } finally {
    await provider.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the wrong length is sent back, but a video that never gets it right is still a video', async () => {
  const checkScene: FreeAgentOptions['checkScene'] = async () => ({ broken: [], wrong: ['The duration is 8 seconds'], weak: [] })
  await runScript([WRITE('x'), DONE], { checkScene, maxCalls: 4 }, (result, seen) => {
    expect(result).toEqual({ ok: true })
    expect(seen).toHaveLength(4)
    expect(JSON.stringify(seen[2].body.messages)).toContain('The duration is 8 seconds')
  })
})

test('an error inside a 200 answer (OpenRouter does this) is read too', async () => {
  const dir = makeJobFolder()
  const provider = await fakeProvider([{ body: { error: { code: 429, message: 'Rate limit exceeded: free-models-per-day' } } }])
  try {
    expect(await runFreeAgent(options(dir, provider.url))).toEqual({ ok: false, message: FREE_ERRORS.limit })
  } finally {
    await provider.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('no network says so', async () => {
  const dir = makeJobFolder()
  // A port nobody listens on
  const provider = await fakeProvider([textReply('x')])
  const url = provider.url
  await provider.close()
  try {
    expect(await runFreeAgent(options(dir, url))).toEqual({ ok: false, message: FREE_ERRORS.offline })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('error messages never hold the key', () => {
  for (const status of [400, 401, 403, 404, 429, 500, 502]) {
    expect(messageForStatus(status, 'key test-key-123 is bad')).not.toContain('test-key-123')
  }
})

// ---------------------------------------------------------------------------
// File tools: only inside the job folder
// ---------------------------------------------------------------------------

test('paths outside the job folder are turned down', () => {
  const dir = makeJobFolder()
  try {
    for (const bad of ['../evil.txt', 'scene/../../evil.txt', '/etc/passwd', 'C:/Windows/evil.txt', 'C:evil.txt', '\\\\server\\share\\x', '', 'scene/\0x']) {
      expect(() => safeJobPath(dir, bad), bad).toThrow()
    }
    expect(safeJobPath(dir, 'scene/index.html')).toBe(join(dir, 'scene', 'index.html'))
    expect(safeJobPath(dir, './brief.json')).toBe(join(dir, 'brief.json'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a link that points out of the job folder is turned down', () => {
  const dir = makeJobFolder()
  const outside = mkdtempSync(join(tmpdir(), 'wrenn-outside-'))
  try {
    // A junction works on Windows without admin rights; elsewhere it's a normal folder link
    symlinkSync(outside, join(dir, 'scene', 'escape'), 'junction')
    expect(() => safeJobPath(dir, 'scene/escape/x.txt')).toThrow()
    expect(() => writeJobFile(dir, 'scene/escape/x.txt', 'hi')).toThrow()
    expect(existsSync(join(outside, 'x.txt'))).toBe(false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  }
})

test('writes only go to scene/ and done.json, and never to the parts Wrenn needs', () => {
  const dir = makeJobFolder()
  try {
    for (const bad of ['brief.json', 'CLAUDE.md', 'assets/shot.png', 'scene/wrenn.js', 'scene/vendor/gsap.min.js', 'scene/fonts/x.woff2', 'other.txt', 'scene/Wrenn.js', 'scene/wrenn.js.', 'scene/VENDOR/gsap.min.js', 'scene/Fonts /x.woff2']) {
      expect(() => writeJobFile(dir, bad, 'x'), bad).toThrow()
    }
    writeJobFile(dir, 'scene/parts/extra.css', 'body {}')
    expect(readFileSync(join(dir, 'scene', 'parts', 'extra.css'), 'utf8')).toBe('body {}')
    // The post caption goes next to done.json
    writeJobFile(dir, 'caption.json', '{}')
    expect(readFileSync(join(dir, 'caption.json'), 'utf8')).toBe('{}')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the model gets a plain error back for a bad path, and nothing is written', async () => {
  const dir = makeJobFolder()
  const provider = await fakeProvider([
    toolReply(['write_file', { path: '../evil.txt', content: 'x' }], ['read_file', { path: '../../secret' }]),
    toolReply(['done', { ok: true }])
  ])
  try {
    await runFreeAgent(options(dir, provider.url))
    expect(existsSync(join(dir, '..', 'evil.txt'))).toBe(false)
    const answers = provider.seen[1].body.messages.filter((m) => m.role === 'tool')
    expect(answers.every((m) => String(m.content).startsWith('Error'))).toBe(true)
  } finally {
    await provider.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('done is refused until scene/index.html exists', async () => {
  const dir = makeJobFolder()
  rmSync(join(dir, 'scene', 'index.html'))
  const provider = await fakeProvider([
    toolReply(['done', { ok: true }]),
    toolReply(['write_file', { path: 'scene/index.html', content: 'x' }]),
    toolReply(['done', { ok: true }])
  ])
  try {
    expect(await runFreeAgent(options(dir, provider.url))).toEqual({ ok: true })
    expect(provider.seen).toHaveLength(3)
    const first = provider.seen[1].body.messages.filter((m) => m.role === 'tool')
    expect(String(first[0].content)).toContain('Error')
  } finally {
    await provider.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------

test('OpenRouter: only free models that can use tools, the best one marked', () => {
  const models = parseOpenRouterModels({
    data: [
      { id: 'paid/model', name: 'Paid', supported_parameters: ['tools'], architecture: { input_modalities: ['text'] } },
      { id: 'notools/model:free', name: 'No tools', supported_parameters: ['temperature'] },
      { id: 'small/model:free', name: 'Small: Model (free)', supported_parameters: ['tools', 'tool_choice'], architecture: { input_modalities: ['text', 'image'] } },
      { id: 'qwen/qwen3-coder:free', name: 'Qwen: Qwen3 Coder (free)', supported_parameters: ['tools'], architecture: { input_modalities: ['text'] } },
      { id: 'bad id; rm -rf:free', name: 'Junk', supported_parameters: ['tools'] }
    ]
  })
  expect(models.map((m) => m.id)).toEqual(['qwen/qwen3-coder:free', 'small/model:free'])
  expect(models[0]).toEqual({ id: 'qwen/qwen3-coder:free', label: 'Qwen3 Coder', best: true, images: false })
  expect(models[1]).toEqual({ id: 'small/model:free', label: 'Model', images: true })
  expect(parseOpenRouterModels('junk')).toEqual([])
})

test('the models to try: the pick first, then good ones, and only ones that see for the look check', () => {
  const model = (id: string, images: boolean): { id: string; label: string; images: boolean } => ({ id, label: id, images })
  const all = [model('best/sees:free', true), model('good/blind:free', false), model('x/tiny-1.7b:free', true), model('last/sees:free', true)]
  const ids = (wanted: string, needImages: boolean): string[] => modelsToTry(all, wanted, needImages).map((m) => m.id)
  expect(ids('', false)).toEqual(['best/sees:free', 'good/blind:free', 'last/sees:free'])
  expect(ids('good/blind:free', false)).toEqual(['good/blind:free', 'best/sees:free', 'last/sees:free'])
  expect(ids('good/blind:free', true)).toEqual(['best/sees:free', 'last/sees:free'])
  // A tiny model only runs when the user picks it
  expect(ids('x/tiny-1.7b:free', false)[0]).toBe('x/tiny-1.7b:free')
})

test('OpenRouter: the free requests left today', () => {
  const info = (daily: unknown): unknown => ({ data: { free_model_daily_requests: daily } })
  expect(parseRequestsLeft(info({ used: 7, limit: 50, remaining: 43 }))).toEqual({ left: 43, limit: 50 })
  expect(parseRequestsLeft(info({ limit: 50, remaining: -2 }))).toEqual({ left: 0, limit: 50 })
  expect(parseRequestsLeft(info(undefined))).toBeUndefined()
  expect(parseRequestsLeft({})).toBeUndefined()
})

test('Gemini: picks the newest plain Flash model', () => {
  expect(
    pickGeminiFlash([
      'models/gemini-2.0-flash',
      'models/gemini-2.5-flash',
      'models/gemini-2.5-flash-lite',
      'models/gemini-2.5-flash-preview-tts',
      'models/gemini-2.5-pro',
      'models/gemini-2.5-flash-image'
    ])
  ).toBe('gemini-2.5-flash')
  // No plain one: any Flash that isn't for speech or pictures
  expect(pickGeminiFlash(['models/gemini-3-flash-preview', 'models/gemini-2.5-flash-preview-tts'])).toBe('gemini-3-flash-preview')
  expect(pickGeminiFlash(['models/gemini-2.5-pro'])).toBeUndefined()
})
