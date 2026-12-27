import type { Stats } from 'fs'
import { stat } from 'fs/promises'
import { basename } from 'path'

/** Size and dates of a file the user picked. Throws a plain message when it's gone (moved, deleted). */
export async function statPicked(path: string): Promise<Stats> {
  const info = await stat(path).catch(() => null)
  if (!info || !info.isFile()) throw new Error(`Wrenn can't find "${basename(path)}" anymore. Try adding it again.`)
  return info
}
