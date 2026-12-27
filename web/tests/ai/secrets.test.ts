// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, it, vi } from 'vitest'

const ROOT = resolve(import.meta.dirname, '../../..')
const files = (folder: string): string[] => readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name))

it('the app contains nothing that reaches an AI service by itself', () => {
  const wrong = [...files('web/src'), join(ROOT, 'web/vite.config.ts'), join(ROOT, 'web/capacitor.config.ts'), join(ROOT, 'web/.env.example')].filter((file) => /generativelanguage|api\.openai|api\.anthropic|api\.deepseek|(GEMINI|OPENAI|ANTHROPIC|DEEPSEEK)_API_KEY|x-goog-api-key|functions\/ai\//i.test(readFileSync(file, 'utf8')))
  expect(wrong).toEqual([])
})

it('the server function takes its keys only from the server’s secrets', () => {
  // Google keys start with AIza or AQ., those of the other AI services with sk-, Supabase's secret ones with sb_secret_.
  const wrong = files('supabase').filter((file) => /\bsk-[\w-]{20}|AIza[\w-]{20}|\bAQ\.[\w-]{20}|sb_secret_\w{8}|eyJ[\w-]{20}/.test(readFileSync(file, 'utf8')))
  expect(wrong).toEqual([])
})

it('starts on the server and refuses requests without a sign-in', async () => {
  let handler: ((request: Request) => Promise<Response>) | undefined
  vi.stubGlobal('Deno', { env: { get: () => undefined }, serve: (given: typeof handler) => void (handler = given) })
  await import('../../../supabase/functions/ai/index.ts')
  expect((await handler?.(new Request('https://x.test/ai')))?.status).toBe(401)
  vi.unstubAllGlobals()
})
