// Builds the Android app. `npm run android` makes an APK for testing; `npm run android -- release` makes the
// release bundle for Google Play and a release APK. They are signed when LIFEORA_SIGNING names the signing file; see docs/android.md.
// The result is copied to dist/android/ at the top of the repository.
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { env, argv, exit, platform } from 'node:process'

const web = resolve(import.meta.dirname, '..')
const release = argv.includes('release')
const { JAVA_HOME, ANDROID_HOME, ANDROID_SDK_ROOT } = env
const missing = [!JAVA_HOME && 'JAVA_HOME (JDK 21)', !(ANDROID_HOME || ANDROID_SDK_ROOT) && 'ANDROID_HOME (Android SDK)'].filter(Boolean)
if (missing.length) {
  globalThis.console.error(`Not set: ${missing.join(', ')}. docs/android.md explains how to install these tools.`)
  exit(1)
}

const windows = platform === 'win32'
function run(command, args, cwd) {
  const { status } = spawnSync(command, args, { cwd, stdio: 'inherit', shell: windows })
  if (status) exit(status)
}
run('npm', ['run', 'build'], web)
// Only a website has entries of the classic app, and only a web host reads these two files.
for (const name of ['classic', '_headers', '_redirects']) rmSync(resolve(web, 'dist', name), { recursive: true, force: true })
run('npx', ['--no-install', 'cap', 'sync', 'android'], web)
run(windows ? '.\\gradlew.bat' : './gradlew', [...(release ? ['bundleRelease', 'assembleRelease'] : ['assembleDebug']), '--console=plain'], resolve(web, 'android'))

const outputs = resolve(web, 'android/app/build/outputs')
const target = resolve(web, '../dist/android')
mkdirSync(target, { recursive: true })
const signed = existsSync(resolve(outputs, 'apk/release/app-release.apk')) ? '' : '-unsigned'
const made = release
  ? { 'bundle/release/app-release.aab': `LIFEORA-release${signed}.aab`, [`apk/release/app-release${signed}.apk`]: `LIFEORA-release${signed}.apk` }
  : { 'apk/debug/app-debug.apk': 'LIFEORA-debug.apk' }
for (const [from, to] of Object.entries(made)) {
  copyFileSync(resolve(outputs, from), resolve(target, to))
  globalThis.console.log(`Done: dist/android/${to}`)
}
