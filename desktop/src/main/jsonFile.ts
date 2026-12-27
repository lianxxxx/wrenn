// Reading and writing Wrenn's own small JSON files (settings, own templates, the saved edit, times)
// without ever losing what's in them. No Electron in here, so the tests can use it directly.

import { randomBytes } from 'crypto'
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'fs/promises'
import { dirname } from 'path'

/**
 * What's in the file. Undefined when there's no file yet, or when it isn't JSON (then a copy is
 * kept as "<name>.broken", because the next save writes over it).
 * Throws when the file is there but can't be opened right now: saving over it would lose it.
 */
export async function readJsonFile(file: string): Promise<unknown> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  try {
    return JSON.parse(text)
  } catch {
    console.warn(`${file} is broken. Starting fresh, the old one is kept as .broken`)
    await copyFile(file, `${file}.broken`)
    return undefined
  }
}

// Windows says "not permitted" for a moment when something else has the file open (a virus scan,
// or another save), so wait a little and try again
async function swapIn(temp: string, file: string): Promise<void> {
  for (let tries = 1; ; tries++) {
    try {
      return await rename(temp, file)
    } catch (error) {
      const busy = ['EPERM', 'EACCES', 'EBUSY'].includes((error as NodeJS.ErrnoException).code ?? '')
      if (!busy || tries >= 6) throw error
      await new Promise((resolve) => setTimeout(resolve, 30 * tries))
    }
  }
}

/** Writes to a temp file first, then swaps it in: if Wrenn closes halfway, the old file is still whole */
export async function writeJsonFile(file: string, data: unknown): Promise<void> {
  const temp = `${file}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(temp, JSON.stringify(data, null, 2), 'utf8')
    await swapIn(temp, file)
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined)
    throw error
  }
}
