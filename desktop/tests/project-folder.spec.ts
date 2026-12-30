// "Point to your project folder": planted secrets and tricky links must never reach the job folder.
// Plain functions, no app window. Every "secret" here is made up.

import { expect, test } from '@playwright/test'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'fs'
import { homedir, tmpdir } from 'os'
import { dirname, join, parse } from 'path'

import { copyProject, looksSecret, scanProject } from '../src/main/projectFolder'

let root: string
let project: string
let dest: string
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
// Written in pieces, so no scanner takes this test for a leak
const FAKE_KEY = ['sk', 'live', 'FAKE0fake1FAKE2fake3FAKE4'].join('_')

test.beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'wrenn-project-'))
  project = join(root, 'my-app')
  dest = join(root, 'job', 'project')
  mkdirSync(project)
})
test.afterEach(() => rmSync(root, { recursive: true, force: true }))

function put(rel: string, content: string | Buffer = 'x'): void {
  mkdirSync(dirname(join(project, rel)), { recursive: true })
  writeFileSync(join(project, rel), content)
}
async function copyAll(): ReturnType<typeof copyProject> {
  return copyProject(project, (await scanProject(project)).files, dest)
}
function copied(dir = dest, at = ''): string[] {
  if (!existsSync(join(dir, at))) return []
  return readdirSync(join(dir, at), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? copied(dir, join(at, e.name)) : [join(at, e.name).replace(/\\/g, '/')]))
    .sort()
}

test('the useful files are copied, with counts by kind, and the project is not changed', async () => {
  put('README.md', '# My app')
  put('tailwind.config.ts', 'export default {}')
  put('src/app/globals.css', ':root { --brand: #219ebc }')
  put('src/app/page.tsx', 'export default () => <h1>Hi</h1>')
  put('src/components/Card.jsx', 'export const Card = 1')
  put('src/styles/tokens.ts', 'export const blue = "#219ebc"')
  put('public/logo.svg', '<svg/>')
  put('public/hero.png', PNG)
  put('src/fonts/Brand.woff2', Buffer.from('wOF2....'))
  const before = statSync(join(project, 'README.md')).mtimeMs
  const { scan } = await scanProject(project)
  expect(scan.kinds).toEqual({ styles: 3, code: 2, images: 2, fonts: 1, readme: 1 })
  expect(scan.count).toBe(9)
  expect((await copyAll()).count).toBe(9)
  expect(copied()).toEqual([
    'README.md', 'public/hero.png', 'public/logo.svg', 'src/app/globals.css', 'src/app/page.tsx',
    'src/components/Card.jsx', 'src/fonts/Brand.woff2', 'src/styles/tokens.ts', 'tailwind.config.ts'
  ])
  expect(statSync(join(project, 'README.md')).mtimeMs).toBe(before)
})

test('secret files, databases, exports, builds and server code never get in', async () => {
  put('src/page.tsx', 'ok')
  for (const f of [
    '.env', '.env.local', '.env.production', 'env.css.env', 'server.pem', 'app.key', 'cert.crt', 'store.p12', 'id_rsa', 'dev.sqlite', 'data.db',
    'export.csv', 'customers.json', 'dump.sql', 'backup.zip', 'notes.txt', 'CLAUDE.md', 'AGENTS.md', '.npmrc',
    '.git/config.html', '.git/logo.svg', 'node_modules/x/index.html', 'node_modules/x/style.css', 'dist/index.html', 'build/a.css', '.next/a.css',
    'out/index.html', 'coverage/index.html', 'src/secrets.tsx', 'credentials/logo.svg', 'my-passwords.html', 'uploads/receipt.png', 'storage/user.jpg',
    'src/app/api/pay/page.tsx', 'server/view.html', 'src/lib/auth.ts', 'src/db/schema.ts', 'NODE_MODULES/y/a.css', 'Dist/b.css', '.vscode/a.html',
    'backups/home.html', 'exports/report.html'
  ]) put(f)
  await copyAll()
  expect(copied()).toEqual(['src/page.tsx'])
})

test('a useful looking file with a secret inside is left out', async () => {
  put('src/ok.tsx', 'const key = process.env.API_KEY; const label = "password"; <input type="password" placeholder="Your password" />')
  put('src/ok.css', '.a { background: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ) }')
  const planted: Record<string, string> = {
    'src/a.tsx': `const stripe = "${FAKE_KEY}"`,
    'src/b.html': '-----BEGIN ' + 'RSA PRIVATE KEY-----\nabc',
    'README.md': 'DATABASE_URL=postgres://admin:hunter2@db.example.com/app',
    'src/c.vue': `const t = '${['ghp', 'Fake0Fake1Fake2Fake3Fake4Fake5Fake6Fak'].join('_')}'`,
    'src/d.jsx': 'const config = { apiKey: "Zm9vYmFyMTIzNDU2" }',
    'src/e.svelte': 'let password = "correct-horse-9"',
    'src/f.css': `/* ${['AKIA', 'FAKEFAKEFAKE1234'].join('')} */`,
    'public/logo.svg': `<svg><!-- ${FAKE_KEY} --></svg>`,
    'src/g.tsx': 'const x = "aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3zA5"',
    'src/h.tsx': 'fetch(u, { headers: { Authorization: "Bearer abcdef1234567890abcdef" } })'
  }
  for (const [f, text] of Object.entries(planted)) put(f, text)
  // The same secret saved as UTF-16 looks different byte by byte
  put('src/i.tsx', Buffer.from(`\ufeffconst s = "${FAKE_KEY}"`, 'utf16le'))
  await copyAll()
  expect(copied()).toEqual(['src/ok.css', 'src/ok.tsx'])
  expect((await scanProject(project)).scan.leftOut).toBe(Object.keys(planted).length + 1)
})

test('a file that only pretends to be a picture or a font is left out', async () => {
  put('public/real.png', PNG)
  put('public/fake.png', 'SQLite format 3 and some secrets')
  put('public/fake.jpg', '-----BEGIN PRIVATE KEY-----')
  put('fonts/fake.woff2', 'API_KEY=1')
  await copyAll()
  expect(copied()).toEqual(['public/real.png'])
})

test('links never lead out: folder links, file links and hard links', async () => {
  const outside = join(root, 'outside')
  mkdirSync(outside)
  writeFileSync(join(outside, 'page.html'), 'PRIVATE')
  put('src/page.tsx', 'ok')
  // A junction works on Windows without admin rights
  symlinkSync(outside, join(project, 'src', 'linked'), process.platform === 'win32' ? 'junction' : 'dir')
  linkSync(join(outside, 'page.html'), join(project, 'src', 'hard.html'))
  try {
    symlinkSync(join(outside, 'page.html'), join(project, 'src', 'soft.html'))
  } catch {
    // Windows only allows file links for some users
  }
  await copyAll()
  expect(copied()).toEqual(['src/page.tsx'])
  // A link that goes around in a circle doesn't hang it either
  symlinkSync(project, join(project, 'src', 'loop'), process.platform === 'win32' ? 'junction' : 'dir')
  expect((await scanProject(project)).scan.count).toBe(1)
})

test('size limits: the most useful files first, and never too many or too big', async () => {
  put('README.md', '# hi')
  put('src/app/globals.css', 'a{}')
  put('src/huge.tsx', 'x'.repeat(600_000))
  for (let i = 0; i < 300; i++) put(`src/components/C${i}.tsx`, 'ok')
  const scan = await copyAll()
  expect(scan.count).toBe(150)
  const files = copied()
  expect(files).toHaveLength(150)
  expect(files).toEqual(expect.arrayContaining(['README.md', 'src/app/globals.css']))
  expect(files).not.toContain('src/huge.tsx')
})

test('not a project folder: a plain message', async () => {
  await expect(scanProject(homedir())).rejects.toThrow(/whole computer|one project/i)
  await expect(scanProject(parse(root).root)).rejects.toThrow(/one project/i)
  await expect(scanProject(dirname(homedir()))).rejects.toThrow(/one project/i)
  if (existsSync(join(homedir(), 'Downloads'))) await expect(scanProject(join(homedir(), 'Downloads'))).rejects.toThrow(/one project/i)
  await expect(scanProject(join(root, 'gone'))).rejects.toThrow(/couldn't open/i)
  await expect(scanProject('relative/path')).rejects.toThrow(/couldn't open/i)
  put('data.csv')
  await expect(scanProject(project)).rejects.toThrow(/no files/i)
})

test('looksSecret: normal code is fine', () => {
  for (const ok of [
    'const token = useToken()', 'password: string', 'const secret = process.env.SECRET!', '<label>API key</label>', 'apiKey={settings.apiKey}',
    '"flex items-center justify-between rounded-lg"', 'import x from "@/components/dashboard/very-long-component-name-here"', '--token-size: 12px', 'password: "password"'
  ]) expect(looksSecret(ok), ok).toBe(false)
})

test('looksSecret: keys and passwords in the ways people really write them', () => {
  for (const secret of [
    "'sb_secret_abcdefghijklmnop'", '"GOCSPX-abcdefghijklmnopqrst"', 'fetch("https://hooks.slack.com/services/T0/B0/xyz")',
    'https://discord.com/api/webhooks/123/abc', 'Authorization: "Basic dXNlcjpwYXNzd29yZA=="', 'redis://:hunter2@cache.example.com',
    'const k = "9f8e7d6c5b4a39281706f5e4d3c2b1a0"', 'const API_KEY: string = "abcd1234efgh"', '<Login password={"Hunter2024!"} />',
    'password = "correcthorsebattery"', 'const bot = "123456789:AAFakeFakeFakeFakeFakeFakeFakeFake123"'
  ]) expect(looksSecret(secret), secret).toBe(true)
  for (const line of ['api_key: 9f8e7d6c5b', '- **DB_PASSWORD**: hunter2222', 'db_password=hunter22']) expect(looksSecret(line, true), line).toBe(true)
  for (const fine of [
    'NEXT_PUBLIC_API_KEY=your_api_key_here', 'class="sk-folding-cube-animation-wrapper"', '<input password="current-password">',
    'integrity="sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8KabcD"', 'title: "Basic information about account"'
  ]) expect(looksSecret(fine, true), fine).toBe(false)
})

test('looksSecret: a strange file never makes Wrenn hang', () => {
  for (const piece of ['\n', 'a-', '-eyJ', ' ', 'password:', '"', '"a', 'Basic ', 'sk-a', 'A_', 'http://', 'x', '1:', 'your_']) {
    const text = piece.repeat(Math.ceil(300_000 / piece.length))
    const start = Date.now()
    looksSecret(text, true)
    expect(Date.now() - start, JSON.stringify(piece)).toBeLessThan(1500)
  }
})

test('pages and pictures about real people, and old copies, stay out. The screens that show them go in', async () => {
  for (const f of [
    'src/customers.html', 'customers/list.svg', 'invoices/inv1.html', 'reports/q3.html', 'src/recovery-codes.html', 'src/seedphrase.html',
    'scans/passport.svg', 'node_modules.old/x.css', 'old backup/x.html', 'playwright-report/index.html', 'storybook-static/a.css', 'htmlcov/a.html'
  ]) put(f)
  put('src/app/customers/page.tsx')
  put('src/components/reports/ReportChart.tsx')
  await copyAll()
  expect(copied()).toEqual(['src/app/customers/page.tsx', 'src/components/reports/ReportChart.tsx'])
})

test('many logos leave room for the app, and a file added after the count is not copied', async () => {
  for (let i = 0; i < 200; i++) put(`public/logo-${i}.svg`, '<svg/>')
  put('src/page.tsx')
  put('src/app.css')
  const { scan, files } = await scanProject(project)
  expect(scan.kinds).toMatchObject({ code: 1, styles: 1 })
  put('src/new.tsx')
  await copyProject(project, files, dest)
  expect(copied()).not.toContain('src/new.tsx')
  expect(copied()).toContain('src/page.tsx')
})
