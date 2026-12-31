# LIFEORA for Android

The Android app holds the same built app as the website, through [Capacitor](https://capacitorjs.com). It needs Android 8 or newer. The app's id is `com.lifeora.app`; phones treat another id as another app.

**Status:** the signed release 1.0.9 was built on 28 December 2026 and installed over earlier versions on a phone with Android 15. Signing up and resetting a password with a code, the AI Assistant with Gemini and ChatGPT, and adding a photo without a connection have worked there. Backup and restore have not been tried on a phone yet.

## Build it on GitHub

Nothing has to be installed. In the repository's settings, under **Secrets and variables > Actions > Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (both are public values). Then run **Actions > Android > Run workflow**. The APK is attached to the finished run.

## Build it on this computer

1. Install JDK 21 and the Android SDK (platform 37, build tools 36), and accept the SDK's licences. Set `JAVA_HOME` and `ANDROID_HOME`.
2. Fill in `web/.env.local`, as for the website. The values are built into the app.
3. In `web/`, run `npm run android`. The result is `dist/android/LIFEORA-debug.apk`.

A debug APK is for trying the app on your own phone, not for giving to others.

## Release

`npm run android -- release` makes `LIFEORA-release.apk`, which is attached to the releases on GitHub, and `LIFEORA-release.aab`, a bundle for app stores. Phones install only the APK.

Both are signed when the environment variable `LIFEORA_SIGNING` names a `keystore.properties` file outside this project:

```
storeFile=lifeora-upload.jks
storePassword=...
keyAlias=lifeora-upload
keyPassword=...
```

`storeFile` is relative to that file. Without the variable, the results are called `-unsigned`. Git ignores keys and this file. **Keep copies of the signing folder in two safe places, and never share it.** **Phones accept an update only if it is signed with the same key.** If it is lost, everyone has to uninstall the app before installing a new version.

A phone refuses to replace a debug version with a release version. Uninstall the first one; entries are in the account, and backups stay in Documents/LIFEORA.

## Publish a new version

1. Raise `versionCode` by 1 and set `versionName` in `web/android/app/build.gradle`.
2. Build the release and try it on a phone.
3. Create a release on GitHub with the tag `v` plus the version, and attach the APK with its SHA-256 checksum. Never attach the key. The update check in the app needs exactly this: a tag such as `v1.6.0`, a file named `LIFEORA-release.apk`, and a release that is neither a draft nor a pre-release.

## Sign-in emails

People enter the code from the email in the app, so they can read the email on any device. Versions before 1.0.7 do not ask for a code and need the link in the same email. Those links open the app through `com.lifeora.app://open/...`. These two addresses are in `supabase/config.toml` and must be applied to the project with `npx supabase config push`. Open the email on the same phone.

## What differs from the website

- Backups are saved in **Documents/LIFEORA** on the phone. CSV and other exports open the phone's share window.
- Google Drive backup is only on the website, because Google does not allow its permission window inside apps like this one.
- The classic app has no link there, as its entries exist only in the browser that made them.
- Task notifications of the browser are not available. The reminders inside LIFEORA are, and the daily reminder of the phone.
- Daily reminder, app lock and automatic backup exist only here: [features.md](features.md).
- The phone's cloud copy leaves the app out, so the sign-in stays on the phone. Entries are in the account anyway.
