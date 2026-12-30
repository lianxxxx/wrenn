// "Your project folder": the window to pick it, and what the screen shows before anything is sent.
// Only a folder picked in that window counts, so the page can never point Wrenn at another one.

import { dialog, type BrowserWindow } from 'electron'
import { basename } from 'path'

import type { PickedProject } from '../preload'
import { isNetworkPath } from './edit/run'
import { scanProject } from './projectFolder'

// The folder, and the files the screen counted
const picked = new Map<string, string[]>()

/** Undefined when the user closes the window. Throws an Error with a message for the screen. */
export async function pickProject(window: BrowserWindow): Promise<PickedProject | undefined> {
  const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: 'Pick your project folder', properties: ['openDirectory'] })
  const folder = filePaths[0]
  if (canceled || !folder) return undefined
  if (isNetworkPath(folder)) throw new Error("Wrenn can't use a network folder. Copy the project to this computer first.")
  const { scan, files } = await scanProject(folder)
  picked.set(folder, files)
  return { folder, name: basename(folder), ...scan }
}

/** The files that were counted, or undefined for a folder the user didn't pick */
export function pickedFiles(folder: unknown): string[] | undefined {
  return typeof folder === 'string' ? picked.get(folder) : undefined
}
