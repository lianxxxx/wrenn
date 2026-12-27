import { readdir, rm, stat } from 'fs/promises'
import { join } from 'path'

const KEEP_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Deletes the folders inside parent that are older than a week, so they don't pile up on the
 * user's computer. mayDelete can keep some by name. Errors are ignored (try again next time).
 */
export async function deleteOldFolders(parent: string, mayDelete: (name: string) => boolean = () => true): Promise<void> {
  const names = await readdir(parent).catch(() => [] as string[])
  for (const name of names) {
    if (!mayDelete(name)) continue
    const folder = join(parent, name)
    try {
      const info = await stat(folder)
      if (Date.now() - info.mtimeMs > KEEP_MS) await rm(folder, { recursive: true, force: true })
    } catch {
      // This folder is in use: try it again next time, and go on with the others
    }
  }
}
