import { expect, it } from 'vitest'
import { readSupabaseConfig } from './supabaseConfig'

const read = (url?: string, key?: string) => readSupabaseConfig({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key })
const jwt = (role: string) => `e30.${btoa(JSON.stringify({ role })).replace(/=/g, '')}.sig`
const URL = 'https://project.supabase.co'

it('accepts public keys, and treats missing settings as accounts being off', () => {
  expect(read()).toBeNull()
  expect(read('', ' ')).toBeNull()
  expect(read(URL, 'sb_publishable_abc')).toEqual({ url: URL, key: 'sb_publishable_abc' })
  expect(read(URL, jwt('anon'))).not.toBeNull()
})

it('refuses secret keys without repeating them', () => {
  expect(() => read(URL, 'sb_secret_abc')).toThrow(/SECRET key/)
  expect(() => read(URL, jwt('service_role'))).toThrow(/SECRET key/)
  expect(() => read(URL, 'sb_secret_abc')).not.toThrow(/sb_secret_abc/)
})

it('refuses half-finished or insecure settings', () => {
  expect(() => read(URL)).toThrow(/Set both/)
  expect(() => read('http://project.supabase.co', 'sb_publishable_abc')).toThrow(/https/)
  expect(read('http://127.0.0.1:54321', 'sb_publishable_abc')).not.toBeNull()
})
