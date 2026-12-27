// Opens a published website and checks that its pages, files and security headers are right. Signs in nowhere.
// npm run check:site -- https://address
import { createHash } from 'node:crypto'
import { argv, exit } from 'node:process'

const site = new globalThis.URL(argv[2] ?? 'missing address').origin
let failed = 0
async function check(name, work) {
  let problem
  try {
    problem = await work()
  } catch (error) {
    problem = String(error)
  }
  if (problem) failed++
  globalThis.console.log(`${problem ? 'FAIL' : 'PASS'} ${name}${problem ? `: ${problem}` : ''}`)
}
const get = (path) => globalThis.fetch(site + path, { redirect: 'manual' })

let home = ''
for (const path of ['/', '/login', '/signup', '/study', '/money/recurring', '/trackers', '/settings/backup', '/privacy', '/delete-account'])
  await check(`${path} opens directly`, async () => {
    const answer = await get(path)
    const text = await answer.text()
    if (path === '/') home = text
    return answer.status !== 200 ? `status ${answer.status}` : !text.includes('<div id="root">') && 'not the app'
  })
await check('The scripts and styles load', async () => {
  const files = [...home.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(([, file]) => file)
  if (!files.length) return 'none found'
  for (const file of files) {
    const answer = await get(file)
    if (answer.status !== 200 || (answer.headers.get('content-type') ?? '').includes('html')) return file
  }
})
await check('The page holds a content security policy', () => !/Content-Security-Policy" content="default-src 'self'/.test(home) && 'missing')
await check('The policy allows the page’s own inline script', () => {
  const [, code = ''] = /<script>([\s\S]*?)<\/script>/.exec(home) ?? []
  return !home.includes(createHash('sha256').update(code.replace(/\r\n?/g, '\n')).digest('base64')) && 'the browser would block it'
})
await check('It is connected to a database', () => !/connect-src[^;]*https:\/\/[a-z0-9]+\.supabase\.co/.test(home) && !site.includes('127.0.0.1') && 'no project in the policy')
await check('The security headers are set', async () => {
  const { headers } = await get('/')
  return ['x-frame-options', 'x-content-type-options', 'referrer-policy', 'permissions-policy', 'strict-transport-security'].filter((name) => !headers.has(name)).join(', ')
})
await check('Private files are not published', async () => {
  for (const path of ['/.env', '/.env.local', '/package.json', '/_headers', '/wrangler.jsonc']) {
    const answer = await get(path)
    if (answer.status === 200 && !(await answer.text()).includes('<div id="root">')) return path
  }
})
exit(failed ? 1 : 0)
