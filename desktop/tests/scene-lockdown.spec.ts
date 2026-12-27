// The AI writes the scene, so its page is treated like a stranger's: it may only read its own
// video's folder, and never reach the network. Uses the render CLI (the same window as a real
// render) on small hostile scenes. The "network" is a socket on 127.0.0.1.

import { expect, test } from '@playwright/test'
import { spawn } from 'child_process'
import { createSocket } from 'dgram'
import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import { createServer } from 'net'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { DESKTOP, makeTempDirs, removeTempDirs, RENDER_CLI, type TestDirs } from './helpers'

const ELECTRON: string = require('electron')

let dirs: TestDirs

test.beforeEach(() => {
  dirs = makeTempDirs()
})

test.afterEach(() => {
  removeTempDirs(dirs)
})

// Runs a scene whose script works out a number, and returns it. The number comes back as the
// picture's width, because a scene has no other way to tell us anything.
async function sceneAnswer(script: string): Promise<number> {
  const job = join(dirs.root, 'job')
  mkdirSync(join(job, 'scene'), { recursive: true })
  mkdirSync(join(job, 'assets'), { recursive: true })
  writeFileSync(join(job, 'assets', 'mine.txt'), 'mine')
  writeFileSync(
    join(job, 'scene', 'index.html'),
    `<!doctype html><html><body><script>
window.seek = () => {}
window.WRENN = { width: 320, height: 320, fps: 10, duration: 1 }
const canRead = (url) => fetch(url).then((r) => r.text()).then((t) => t.length > 0, () => false)
window.wrennReady = (async () => {
  const answer = await (async () => { ${script} })()
  window.WRENN.width = 320 + answer * 2
})()
</script></body></html>`
  )
  const out = join(dirs.root, 'stills')
  await new Promise<void>((resolve, reject) => {
    const child = spawn(ELECTRON, [RENDER_CLI, join(job, 'scene'), out, '--stills', '0', `--user-data-dir=${dirs.userData}`], {
      cwd: DESKTOP,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined }
    })
    let output = ''
    child.stdout.on('data', (d) => (output += d))
    child.stderr.on('data', (d) => (output += d))
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`Stills failed (exit ${code}):\n${output}`))))
  })
  // A PNG keeps its width at byte 16
  return (readFileSync(join(out, '0.0s.png')).readUInt32BE(16) - 320) / 2
}

test("a scene reads its own video's files, and nothing else on the computer", async () => {
  test.setTimeout(90_000)
  const secret = join(dirs.userData, 'settings.json')
  writeFileSync(secret, '{"secret":true}')
  const outside = JSON.stringify(pathToFileURL(secret).href)
  const answer = await sceneAnswer(`
    const own = await canRead('../assets/mine.txt')
    const other = await canRead(${outside})
    const climbed = await canRead('../../userData/settings.json')
    return (own ? 1 : 0) + (other ? 2 : 0) + (climbed ? 4 : 0)`)
  expect(answer).toBe(1)
})

test("a scene can't send anything out, not even with WebRTC", async () => {
  test.setTimeout(90_000)
  let reached = 0
  const udp = createSocket('udp4').on('message', () => reached++)
  await new Promise<void>((resolve) => udp.bind(0, '127.0.0.1', resolve))
  const tcp = createServer((socket) => {
    reached++
    socket.destroy()
  })
  await new Promise<void>((resolve) => tcp.listen(0, '127.0.0.1', resolve))
  const tcpPort = (tcp.address() as { port: number }).port
  try {
    await sceneAnswer(`
      const peer = new RTCPeerConnection({ iceServers: [
        { urls: 'stun:127.0.0.1:${udp.address().port}' },
        { urls: 'turn:127.0.0.1:${tcpPort}?transport=tcp', username: 'a', credential: 'b' }
      ] })
      peer.createDataChannel('x')
      await peer.setLocalDescription(await peer.createOffer())
      fetch('http://127.0.0.1:${tcpPort}/').catch(() => {})
      try { new WebSocket('ws://127.0.0.1:${tcpPort}/') } catch {}
      await new Promise((r) => setTimeout(r, 3000))
      return 0`)
    expect(reached).toBe(0)
  } finally {
    udp.close()
    tcp.close()
  }
})

test('a scene with a crazy size is turned down instead of using up the computer', async () => {
  test.setTimeout(90_000)
  await expect(sceneAnswer('return 5000')).rejects.toThrow(/too big/)
})
