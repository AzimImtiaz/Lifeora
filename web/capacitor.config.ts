import type { CapacitorConfig } from '@capacitor/cli'

/** The Android app shows the same built website from inside the app; nothing is loaded from a server except the account's data. */
const config: CapacitorConfig = {
  appId: 'com.lifeora.app',
  appName: 'LIFEORA',
  webDir: 'dist',
  backgroundColor: '#0d1522',
  android: { allowMixedContent: false },
  // 'css' also hands the phone's own measures of its bars to the page; styles/app.css uses them.
  plugins: { SystemBars: { insetsHandling: 'css', initialViewportFitValueHint: 'cover' }, LocalNotifications: { smallIcon: 'ic_stat_lifeora', iconColor: '#7fd6a6' } },
}
export default config
