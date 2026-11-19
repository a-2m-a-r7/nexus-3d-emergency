import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

// Read only the project file, on the trusted server. New keys take effect on
// the next request, including when the service was started without --env-file.
export function aiConfig(env = process.env, file = new URL('../.env', import.meta.url)) {
  let local = {}
  try { local = parseEnv(readFileSync(file, 'utf8')) } catch { /* Optional configuration. */ }
  return {
    key: env.OPENAI_API_KEY?.trim() || local.OPENAI_API_KEY?.trim() || '',
    model: env.OPENAI_MODEL?.trim() || local.OPENAI_MODEL?.trim() || 'gpt-4.1-mini',
  }
}
