import { cpSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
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

export default defineConfig(({ mode }) => {
  // Stops the build if a secret key was put where the public one belongs.
  readSupabaseConfig(loadEnv(mode, import.meta.dirname, 'VITE_SUPABASE_'))
  return {
    plugins: [react(), classicApp()],
    test: {
      environment: 'jsdom',
      setupFiles: './src/test/setup.ts',
      restoreMocks: true,
      // Screen tests type through whole forms against a real database, which is slow on a busy computer.
      testTimeout: 30_000,
    },
  }
})
