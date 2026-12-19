// Which helper runs the AI the user picked (see types.ts for the shape every helper has).

import type { AiId } from '../../preload'
import { claude } from './claude'
import { codex } from './codex'
import { free } from './free'
import type { AiHelper } from './types'

const HELPERS: Record<AiId, AiHelper> = { claude, codex, free }

export function helperFor(ai: AiId): AiHelper {
  return HELPERS[ai]
}

export type { AiHelper, AiRun } from './types'
