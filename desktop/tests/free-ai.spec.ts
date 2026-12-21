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
import { parseOpenRouterModels, pickGeminiFlash } from '../src/main/ai/free/providers'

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

// A job folder like the one jobs.ts makes: rules, brief, starter scene and one screenshot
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
    model: 'some/model:free',
    images: true,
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
    await runFreeAgent(options(dir, provider.url, { images: false }))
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

test('an error inside a 200 answer (OpenRouter does this) is read too', async () => {
  const dir = makeJobFolder()
  const provider = await fakeProvider([{ body: { error: { code: 429, message: 'Rate limit exceeded' } } }])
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
