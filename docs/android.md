# LIFEORA for Android

The Android app holds the same built app as the website, through [Capacitor](https://capacitorjs.com). It needs Android 8 or newer. The app's id is `com.lifeora.app`; it can no longer change once the app is in a store.

**Status:** a debug APK was built on 27 December 2026 and installs and starts on a phone with Android 15. Sign-in, backup and the back button have not been tried there yet.

## Build it on GitHub

Nothing has to be installed. In the repository's settings, under **Secrets and variables > Actions > Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (both are public values). Then run **Actions > Android > Run workflow**. The APK is attached to the finished run.

## Build it on this computer

1. Install JDK 21 and the Android SDK (platform 37, build tools 36), and accept the SDK's licences. Set `JAVA_HOME` and `ANDROID_HOME`.
2. Fill in `web/.env.local`, as for the website. The values are built into the app.
3. In `web/`, run `npm run android`. The result is `dist/android/LIFEORA-debug.apk`.

A debug APK is for trying the app on your own phone, not for giving to others.

## Release

`npm run android -- release` makes `LIFEORA-release-unsigned.apk`. Android installs only signed apps. To sign, make a key with `keytool` and describe it in `web/android/keystore.properties`:

```
storeFile=/path/to/lifeora.jks
storePassword=...
keyAlias=lifeora
keyPassword=...
```

Git ignores both files. **Keep the key and its passwords safe: without them, the app can never be updated.**

## Sign-in emails

Links in emails open the app through `com.lifeora.app://open/...`. These two addresses are in `supabase/config.toml` and must be applied to the project with `npx supabase config push`. Open the email on the same phone.

## What differs from the website

- Backups are saved in **Documents/LIFEORA** on the phone. CSV and other exports open the phone's share window.
- Google Drive backup is only on the website, because Google does not allow its permission window inside apps like this one.
- The classic app has no link there, as its entries exist only in the browser that made them.
- Task notifications of the browser are not available. The reminders inside LIFEORA are.
- The phone's cloud copy leaves the app out, so the sign-in stays on the phone. Entries are in the account anyway.
