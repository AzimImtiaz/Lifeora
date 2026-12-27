/**
 * Checks a real Supabase project. `npm run check:live` looks at the setup and changes nothing;
 * `npm run check:live -- --accounts` also signs in with two test accounts. Passwords are typed here, never shown and never stored.
 */
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { readSupabaseConfig } from '../../src/lib/supabaseConfig.ts'
import { checkAccounts, checkSetup, type Login, type Report, type Target } from './checks.ts'

function ask(question: string, hidden = false) {
  process.stdout.write(question)
  return new Promise<string>((done) => {
    const { stdin } = process
    let typed = ''
    stdin.setRawMode(true)
    stdin.setEncoding('utf8')
    stdin.resume()
    const read = (keys: string) => {
      for (const key of keys) {
        if (key === '\u0003') process.exit(130)
        if (key === '\r' || key === '\n') {
          stdin.off('data', read)
          stdin.setRawMode(false)
          stdin.pause()
          process.stdout.write('\n')
          return done(typed)
        }
        if (key === '\b' || key === '\u007f') {
          if (typed && !hidden) process.stdout.write('\b \b')
          typed = typed.slice(0, -1)
        } else if (key >= ' ') {
          typed += key
          if (!hidden) process.stdout.write(key)
        }
      }
    }
    stdin.on('data', read)
  })
}
async function login(title: string): Promise<Login> {
  return { email: (await ask(`${title}, email: `)).trim(), password: await ask(`${title}, password (not shown): `, true) }
}

const file = resolve(import.meta.dirname, '../../.env.local')
if (existsSync(file)) process.loadEnvFile(file)
const config = readSupabaseConfig(process.env)
if (!config) {
  console.error('web/.env.local has no project yet. Follow supabase/README.md first.')
  process.exit(1)
}
const target: Target = { ...config, fetch, connect: () => Promise.resolve(createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false } })) }
const count = { pass: 0, fail: 0, unclear: 0 }
const report: Report = (name, outcome, detail) => {
  count[outcome]++
  console.log(`${{ pass: 'PASS   ', fail: 'FAIL   ', unclear: 'UNCLEAR' }[outcome]} ${name}${detail ? `\n        ${detail}` : ''}`)
}
try {
  await checkSetup(target, report)
  if (process.argv.includes('--accounts')) {
    if (!process.stdin.isTTY) throw new Error('Run this in a terminal, so the passwords can be typed.')
    console.log('\nUse two test accounts, not your own.')
    const logins: [Login, Login] = [await login('First account'), await login('Second account')]
    await checkAccounts(target, logins, report)
  }
} catch (error) {
  report('The check could finish', 'fail', error instanceof Error ? error.message : String(error))
}
console.log(`\n${count.pass} passed, ${count.fail} failed, ${count.unclear} unclear`)
process.exitCode = count.fail || count.unclear ? 1 : 0
