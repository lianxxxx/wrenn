// "Your project folder": the window to pick it, and what the screen shows before anything is sent.
// Only a folder picked in that window counts, so the page can never point Wrenn at another one.

import { dialog, type BrowserWindow } from 'electron'
import { basename } from 'path'

import type { PickedProject } from '../preload'
import { isNetworkPath } from './edit/run'
import { scanProject } from './projectFolder'

const picked = new Set<string>()

/** Undefined when the user closes the window. Throws an Error with a message for the screen. */
export async function pickProject(window: BrowserWindow): Promise<PickedProject | undefined> {
  const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: 'Pick your project folder', properties: ['openDirectory'] })
  const folder = filePaths[0]
  if (canceled || !folder) return undefined
  if (isNetworkPath(folder)) throw new Error("Wrenn can't use a network folder. Copy the project to this computer first.")
  const found = await scanProject(folder)
  picked.add(folder)
  return { folder, name: basename(folder), ...found }
}

export function wasPicked(folder: unknown): folder is string {
  return typeof folder === 'string' && picked.has(folder)
}
