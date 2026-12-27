/**
 * Runs the live data check inside the app's own page, for whoever is signed in there. The development server offers it at
 * /tests/live/page.ts; it is not part of the built app. So no password has to be typed anywhere but in the app.
 */
import { createAuthClient } from '../../src/auth/client.ts'
import { readSupabaseConfig } from '../../src/lib/supabaseConfig.ts'
import type { Report } from './checks.ts'
import { checkData, checkFeatures, checkIntruder, removeData, type Made, type Session } from './data.ts'

async function signedIn(): Promise<Session> {
  const config = readSupabaseConfig(import.meta.env as unknown as Record<string, string | undefined>)
  if (!config) throw new Error('No project is set up.')
  const client = await createAuthClient(config, { auth: { autoRefreshToken: false } })
  const { data, error } = await client.auth.getUser()
  if (error) throw new Error('Nobody is signed in here.')
  return { client, id: data.user.id }
}
type Written = Omit<Made, 'backup'> & { backup?: { text: string; password: string } }
const write = async ({ backup, ...made }: Made): Promise<Written> => ({ ...made, backup: backup && { text: btoa(String.fromCharCode(...new Uint8Array(await backup.blob.arrayBuffer()))), password: backup.password } })
const read = ({ backup, ...made }: Written): Made => ({ ...made, backup: backup && { blob: new Blob([Uint8Array.from(atob(backup.text), (letter) => letter.charCodeAt(0))]), password: backup.password } })

/** `made` is what the first account's page returned, as text to hand to the second account's page. */
export async function run(part: 'data' | 'features' | 'intruder' | 'remove', made?: Written) {
  const lines: string[] = []
  const report: Report = (name, outcome, detail) => lines.push(`${outcome.toUpperCase()} ${name}${detail ? `: ${detail}` : ''}`)
  const session = await signedIn()
  if (part === 'data') {
    const result = await checkData(session, report)
    return { lines, made: result && (await write(result)) }
  }
  if (!made) throw new Error('Nothing to check.')
  if (part === 'features') await checkFeatures(session, read(made), report)
  else if (part === 'intruder') await checkIntruder(session, read(made), report)
  else await removeData(session, read(made), report)
  return { lines }
}
