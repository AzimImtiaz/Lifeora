import { createHash } from 'node:crypto'
import { cpSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import { offlineDatabase } from './scripts/offline-database.ts'
import { readSupabaseConfig } from './src/lib/supabaseConfig.ts'

const repoRoot = resolve(import.meta.dirname, '..')
const CLASSIC_FILES: Record<string, string> = {
  'index.html': 'text/html; charset=utf-8',
  'sw.js': 'text/javascript',
  'manifest.webmanifest': 'application/manifest+json',
  'firestore.rules': 'text/plain',
}

/**
 * Serves the original single-file app from the repository root at /classic/.
 * Sharing one origin lets both apps read the same saved data.
 */
function classicApp(): Plugin {
  let outDir = ''
  return {
    name: 'syntra-classic-app',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use('/classic', (req, res, next) => {
        const name = (req.url ?? '/').split('?')[0]?.replace(/^\//, '') || 'index.html'
        const type = Object.hasOwn(CLASSIC_FILES, name) ? CLASSIC_FILES[name] : undefined
        if (!type) return next()
        res.setHeader('content-type', type)
        res.end(readFileSync(resolve(repoRoot, name)))
      })
    },
    writeBundle() {
      for (const name of Object.keys(CLASSIC_FILES)) {
        cpSync(resolve(repoRoot, name), resolve(outDir, 'classic', name))
      }
    },
  }
}

/**
 * Tells the browser which places the finished app may load from or talk to. Anything else is refused,
 * so text that somebody saved can never run as a program or send data elsewhere.
 */
function contentPolicy(supabaseUrl: string | undefined): Plugin {
  return {
    name: 'lifeora-content-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        // Browsers read every line break as \n before they compare, whatever the file has.
        const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code = '']) => `'sha256-${createHash('sha256').update(code.replace(/\r\n?/g, '\n')).digest('base64')}'`)
        const server = supabaseUrl ? new URL(supabaseUrl).origin : ''
        const policy = {
          'default-src': ["'self'"],
          // The offline database is a WebAssembly program of the app itself. This allows no other code.
          'script-src': ["'self'", "'wasm-unsafe-eval'", ...inline, 'https://accounts.google.com/gsi/client'],
          // The chosen colors and sizes are written as styles on elements.
          'style-src': ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
          'img-src': ["'self'", 'data:', 'blob:'],
          'font-src': ["'self'", 'data:'],
          'connect-src': ["'self'", server, 'https://www.googleapis.com', 'https://accounts.google.com/gsi/', 'https://api.github.com/repos/AzimImtiaz/Lifeora/'],
          'frame-src': ['https://accounts.google.com/gsi/'],
          'object-src': ["'none'"],
          'base-uri': ["'self'"],
          'form-action': ["'self'"],
        }
        const content = Object.entries(policy).map(([name, places]) => `${name} ${places.filter(Boolean).join(' ')}`).join('; ')
        // The connection is prepared while the app's own code is still being read.
        const early = server && `\n    <link rel="preconnect" href="${server}" crossorigin />`
        return html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${content}" />${early}`)
      },
    },
  }
}

export default defineConfig(({ mode }) => {
  // Stops the build if a secret key was put where the public one belongs.
  const env = loadEnv(mode, import.meta.dirname, 'VITE_SUPABASE_')
  readSupabaseConfig(env)
  const { version } = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as { version: string }
  return {
    define: { __APP_VERSION__: JSON.stringify(version) },
    worker: { format: 'es' },
    // Loads its own parts beside itself.
    optimizeDeps: { exclude: ['@electric-sql/pglite'] },
    plugins: [react(), offlineDatabase(), classicApp(), contentPolicy(env.VITE_SUPABASE_URL)],
    test: {
      environment: 'jsdom',
      setupFiles: './src/test/setup.ts',
      restoreMocks: true,
      // Screen tests type through whole forms against a real database, which is slow on a busy computer.
      testTimeout: 30_000,
    },
  }
})
