// Builds the Android app. `npm run android` makes an APK for testing; `npm run android -- release` makes the release APK.
// The result is copied to dist/android/ at the top of the repository.
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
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
run('npx', ['--no-install', 'cap', 'sync', 'android'], web)
run(windows ? '.\\gradlew.bat' : './gradlew', [release ? 'assembleRelease' : 'assembleDebug', '--console=plain'], resolve(web, 'android'))

const made = resolve(web, 'android/app/build/outputs/apk', release ? 'release' : 'debug')
const file = [release ? 'app-release.apk' : 'app-debug.apk', 'app-release-unsigned.apk'].find((name) => existsSync(resolve(made, name)))
if (!file) throw new Error(`No APK in ${made}`)
const target = resolve(web, '../dist/android')
mkdirSync(target, { recursive: true })
const name = file === 'app-debug.apk' ? 'LIFEORA-debug.apk' : file === 'app-release.apk' ? 'LIFEORA-release.apk' : 'LIFEORA-release-unsigned.apk'
copyFileSync(resolve(made, file), resolve(target, name))
globalThis.console.log(`Done: dist/android/${name}`)
