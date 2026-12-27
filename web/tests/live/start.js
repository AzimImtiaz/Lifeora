// Vite understands the app's own files, plain Node does not.
import { resolve } from 'node:path'
import { runnerImport } from 'vite'

await runnerImport(resolve(import.meta.dirname, 'run.ts'), { root: resolve(import.meta.dirname, '../..'), configFile: false, logLevel: 'error' })
