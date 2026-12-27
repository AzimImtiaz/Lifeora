# Publishing LIFEORA on Google Play

Only the owner of the developer account can do these steps.

## Before the first upload

1. **Host the website** with HTTPS (`npm run build` in `web/`, then publish `web/dist/`). Google needs the public addresses `/privacy` and `/delete-account`.
2. **Set `VITE_CONTACT_EMAIL`** in `web/.env.local` and build the release again. Without it, the privacy policy names no address.
3. **Read the privacy policy** and have it checked for your country. It describes the app, but it is not legal advice.
4. **Connect an SMTP provider** in Supabase. Without one, only your own team can sign up.
5. **Allow the app's links:** `npx supabase config push`, after adding the website's address in `supabase/config.toml`.
6. **Back up the signing folder** in two safe places.
7. **Decide on the package name** `com.lifeora.app`. It can never change after the first upload.

## In the Play Console

1. Create a developer account at [play.google.com/console](https://play.google.com/console). Google charges a one-time fee and checks your identity.
2. Create the app **LIFEORA**, and keep **Play App Signing** on.
3. Fill in the listing from [listing.md](listing.md) and the forms from [declarations.md](declarations.md).
4. Upload `LIFEORA-release.aab` to **Internal testing** and try it on your phone.
5. Start a **Closed test**. Personal accounts created after 13 November 2023 need at least 12 testers, opted in for 14 days in a row, before they may apply for production. [Google's rules](https://support.google.com/googleplay/android-developer/answer/14151465)
6. Apply for production access, then release.

## Every update

Raise `versionCode` by 1 in `web/android/app/build.gradle`, and `versionName` for people to see. Google refuses a version code that was used before.
