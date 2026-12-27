import type { CapacitorConfig } from '@capacitor/cli'

/** The Android app shows the same built website from inside the app; nothing is loaded from a server except the account's data. */
const config: CapacitorConfig = {
  appId: 'com.lifeora.app',
  appName: 'LIFEORA',
  webDir: 'dist',
  backgroundColor: '#0d1522',
  android: { allowMixedContent: false },
  plugins: { SystemBars: { insetsHandling: 'native', initialViewportFitValueHint: 'cover' } },
}
export default config
