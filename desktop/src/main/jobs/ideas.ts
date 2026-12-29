// Keeps videos different: one line about the idea of the last 5 videos made on this computer.
// The next AI run gets them in brief.json and is told to go somewhere else.
// No Electron in here, so the tests can use it.

import { readJsonFile, writeJsonFile } from '../jsonFile'
import { asUserText } from './userText'

const KEEP = 5
const MAX_LETTERS = 160

// The AI wrote it, so: one line, plain text, not too long
export function cleanIdea(value: unknown): string {
  if (typeof value !== 'string') return ''
  return asUserText(value.replace(/\s+/g, ' ')).slice(0, MAX_LETTERS).trim()
}

export function addIdea(ideas: string[], idea: string): string[] {
  return idea ? [...ideas, idea].slice(-KEEP) : ideas
}

// Never stops a video: no file, or a broken one, is just an empty list
export async function readIdeas(file: string): Promise<string[]> {
  try {
    const list = await readJsonFile(file)
    return Array.isArray(list) ? list.map(cleanIdea).filter(Boolean).slice(-KEEP) : []
  } catch (error) {
    console.error('Could not read the last ideas:', error)
    return []
  }
}

export async function saveIdea(file: string, idea: string): Promise<void> {
  if (!idea) return
  try {
    await writeJsonFile(file, addIdea(await readIdeas(file), idea))
  } catch (error) {
    console.error('Could not save the idea:', error)
  }
}
