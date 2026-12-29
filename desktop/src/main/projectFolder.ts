// "Point to your project folder": picks the few files that show what a product looks like (styles,
// theme settings, page and component code, logo, images, fonts, README) and copies them into a
// video's job folder. These files go to the AI, so the rule is: only what's on the list gets in,
// and anything that could hold a secret stays out, even when that leaves out a useful file.
// The user's folder is only read, never changed. No Electron in here, so the tests can use it.

import { mkdir, open, readdir, realpath, writeFile } from 'fs/promises'
import { homedir } from 'os'
import { dirname, isAbsolute, join, parse, relative, sep } from 'path'

import type { ProjectScan } from '../preload'

type ProjectKind = keyof ProjectScan['kinds']

const MAX_FILES = 150
const MAX_TOTAL_BYTES = 25 * 1024 * 1024
const MAX_TEXT_BYTES = 300 * 1024
const MAX_BINARY_BYTES = 5 * 1024 * 1024
// Looking through a huge folder stops here
const MAX_ENTRIES = 20_000
const MAX_DEPTH = 10

// Never opened, whatever is inside. Every folder that starts with a dot is skipped too.
const SKIP_FOLDERS = new Set(
  `node_modules bower_components vendor dist build out target bin obj coverage tmp temp cache logs log
   api server backend functions db database databases migrations prisma drizzle supabase seeds seeders
   data dump dumps export exports backup backups upload uploads storage private secret secrets credentials
   keys certs certificates test tests __tests__ __mocks__ e2e fixtures venv env __pycache__`.split(/\s+/)
)
const SKIP_NAMES = /secret|credential|passw|private|api[-_.]?key|service[-_.]?account|id_(rsa|ed25519|ecdsa)|(^|[-_.])env([-_.]|$)|(^|[-_.])(auth|backup|dump|export)([-_.]|$)/i

const STYLES = /\.(css|scss|sass|less)$/i
// Theme settings are often plain code files, so those go by name
const THEME = /^(tailwind\.config|theme|themes|tokens|colors|palette|typography)\.(js|ts|cjs|mjs)$/i
const CODE = /\.(tsx|jsx|vue|svelte|astro|html)$/i
const IMAGES = /\.(png|jpe?g|webp|gif|avif|svg)$/i
const FONTS = /\.(woff2?|ttf|otf)$/i
const README = /^readme(\.md|\.txt)?$/i

function kindOf(name: string): ProjectKind | undefined {
  if (README.test(name)) return 'readme'
  if (STYLES.test(name) || THEME.test(name)) return 'styles'
  if (FONTS.test(name)) return 'fonts'
  if (CODE.test(name)) return 'code'
  if (IMAGES.test(name)) return 'images'
  return undefined
}

const SECRETS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY/,
  /\b(AKIA|ASIA)[A-Z0-9]{16}\b/,
  /\b(sk|pk|rk|whsec)[-_](live|test|proj|ant|or)[-_]\S{8,}/i,
  /\bsk-[A-Za-z0-9_-]{16,}/,
  /\b(gh[pousr]_|github_pat_|glpat-|xox[a-z]-|npm_|AIza|SG\.|hf_|sbp_|re_|dop_v1_)[A-Za-z0-9_-]{16,}/,
  // A signed login token (JWT)
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  /\bBearer\s+[A-Za-z0-9._~+/-]{16,}/i,
  // An address with a user name and password in it
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"]+:[^\s/@'"]+@/i,
  // NAME_KEY=value, the way .env files are written
  /^\s*(export\s+)?[A-Z][A-Z0-9_]*(KEY|SECRET|TOKEN|PASSWORD|PASS|PWD)\s*=\s*['"]?[^\s'"<]{6,}/m
]
// password = "..." or apiKey: '...'. Only a value with a digit in it counts, so labels are fine.
const NAMED_VALUE = /(passw(or)?d|passwd|secret|token|api[-_]?key|access[-_]?key|private[-_]?key|client[-_]?secret)['"]?\s*[:=]\s*(['"`])((?=[^'"`\s]*\d)[^'"`\s]{8,})\3/i
// One long quoted mix of small letters, capitals and digits: a key nobody has a name for
const LONG_VALUE = /(['"`])((?=[^'"`]*[a-z])(?=[^'"`]*[A-Z])(?=[^'"`]*\d)[A-Za-z0-9_+/=-]{32,})\1/

export function looksSecret(text: string): boolean {
  return SECRETS.some((secret) => secret.test(text)) || NAMED_VALUE.test(text) || LONG_VALUE.test(text)
}

// The first bytes tell what a file really is, whatever its name says
function isRealBinary(name: string, bytes: Buffer): boolean {
  const start = bytes.subarray(0, 12).toString('latin1')
  if (/\.png$/i.test(name)) return start.startsWith('\x89PNG')
  if (/\.jpe?g$/i.test(name)) return start.startsWith('\xff\xd8\xff')
  if (/\.gif$/i.test(name)) return start.startsWith('GIF8')
  if (/\.webp$/i.test(name)) return start.startsWith('RIFF') && start.endsWith('WEBP')
  if (/\.avif$/i.test(name)) return start.slice(4, 8) === 'ftyp'
  if (/\.woff2?$/i.test(name)) return start.startsWith('wOF')
  return start.startsWith('OTTO') || start.startsWith('true') || start.startsWith('\x00\x01\x00\x00')
}

type Found = { rel: string; name: string; kind: ProjectKind }

// The real folder behind the picked one, or an Error with a message the screen can show
async function openProject(folder: string): Promise<string> {
  let root: string
  try {
    if (!isAbsolute(folder)) throw new Error('not a full path')
    root = await realpath(folder)
    await readdir(root)
  } catch {
    throw new Error("Wrenn couldn't open that folder. Pick it again.")
  }
  // The home folder, or anything above it, has far more in it than a project
  const home = await realpath(homedir()).catch(() => homedir())
  if (root === parse(root).root || isInside(root, home)) throw new Error('That folder is too big. Pick the folder of one project.')
  return root
}

// Is inner the same folder as outer, or somewhere in it?
function isInside(outer: string, inner: string): boolean {
  const way = relative(outer, inner)
  return way === '' || (way !== '..' && !way.startsWith('..' + sep) && !isAbsolute(way))
}

async function findFiles(root: string): Promise<Found[]> {
  const found: Found[] = []
  let entries = 0
  // Folder by folder from the top, so a huge project still gives its main files
  let level = ['']
  for (let depth = 0; depth < MAX_DEPTH && level.length; depth++) {
    const next: string[] = []
    for (const folder of level) {
      const list = await readdir(join(root, folder), { withFileTypes: true }).catch(() => [])
      for (const entry of list) {
        if (++entries > MAX_ENTRIES) return found
        const { name } = entry
        // eslint-disable-next-line no-control-regex
        if (name.startsWith('.') || /[\u0000-\u001f]/.test(name) || SKIP_NAMES.test(name)) continue
        const rel = join(folder, name)
        // Links (also Windows junctions) are neither a file nor a folder here, so they're skipped
        if (entry.isDirectory()) {
          if (!SKIP_FOLDERS.has(name.toLowerCase())) next.push(rel)
        } else if (entry.isFile()) {
          const kind = kindOf(name)
          if (kind) found.push({ rel, name, kind })
        }
      }
    }
    level = next
  }
  return found
}

// The bytes of one file, or undefined when it may not go along. What's checked here is exactly
// what gets copied: the file isn't read a second time.
async function readSafely(root: string, file: Found): Promise<Buffer | 'secret' | undefined> {
  const path = join(root, file.rel)
  const binary = file.kind === 'fonts' || (file.kind === 'images' && !/\.svg$/i.test(file.name))
  // A folder on the way could have been swapped for a link since it was listed
  if ((await realpath(path)) !== path) return undefined
  const handle = await open(path, 'r')
  try {
    const info = await handle.stat()
    // More than one name for the same file (a hard link): it may really belong somewhere else
    if (!info.isFile() || info.nlink > 1 || info.size > (binary ? MAX_BINARY_BYTES : MAX_TEXT_BYTES)) return undefined
    const bytes = await handle.readFile()
    if (binary) return isRealBinary(file.name, bytes) ? bytes : undefined
    // Zero bytes: not plain text (or UTF-16, which the check below couldn't read)
    return bytes.includes(0) || looksSecret(bytes.toString('utf8')) ? 'secret' : bytes
  } finally {
    await handle.close()
  }
}

// The most useful first, for when the limits are reached
const ORDER: ProjectKind[] = ['readme', 'styles', 'fonts', 'code', 'images']
function rank(file: Found): number {
  return /logo|brand/i.test(file.name) ? 0.5 : ORDER.indexOf(file.kind)
}

async function goThrough(folder: string, use: (rel: string, bytes: Buffer) => Promise<void>): Promise<ProjectScan> {
  const root = await openProject(folder)
  const files = (await findFiles(root)).sort((a, b) => rank(a) - rank(b))
  const scan: ProjectScan = { count: 0, bytes: 0, leftOut: 0, kinds: { styles: 0, code: 0, images: 0, fonts: 0, readme: 0 } }
  for (const file of files) {
    if (scan.count >= MAX_FILES) break
    const bytes = await readSafely(root, file).catch(() => undefined)
    if (bytes === 'secret') scan.leftOut++
    if (!Buffer.isBuffer(bytes) || scan.bytes + bytes.length > MAX_TOTAL_BYTES) continue
    await use(file.rel, bytes)
    scan.count++
    scan.bytes += bytes.length
    scan.kinds[file.kind]++
  }
  if (scan.count === 0) throw new Error('Wrenn found no files it can use in that folder. Pick the folder with your project\'s code.')
  return scan
}

/** What would go to the AI, for the screen to show first. Copies nothing. */
export function scanProject(folder: string): Promise<ProjectScan> {
  return goThrough(folder, async () => undefined)
}

/** Copies the files into the job folder, checking every one again */
export function copyProject(folder: string, dest: string): Promise<ProjectScan> {
  return goThrough(folder, async (rel, bytes) => {
    await mkdir(dirname(join(dest, rel)), { recursive: true })
    await writeFile(join(dest, rel), bytes)
  })
}
