# LIFEORA production readiness

28 December 2026, version 1.0.9.

**An early version that people can try.** The app and its database rules pass every local test, and the live project passes the setup check. It has been used by one person on one phone, so nothing here shows how it holds up with many users. Nothing below marked "Waiting" may be counted as working.

## Live checks

`supabase/README.md` has the steps. `npm run check:live` does most of the checking.

| Check | Locally | Live project |
|---|---|---|
| Migrations up to appearance | Pass | Applied without errors |
| Backup migration (`restore_backup`) | Pass | Pass |
| Entries in every table, summaries, trackers, recurring payments, search | Pass | Pass |
| Encrypted backup, loss and restore | Pass | Pass; saving the file through the screen is waiting |
| Backup to Google Drive | Imitated | Waiting, needs a Google client ID |
| Sign-up with a real confirmation email | Imitated | Pass |
| Sign-in, sign-out, wrong password | Pass | Sign-in passes, the rest is waiting |
| Password reset with a code from a real email | Imitated | Pass |
| Sign-up with a code from a real email | Imitated | Pass |
| AI Assistant with the server's keys | Imitated | Pass with Gemini and ChatGPT |
| AI Assistant with a person's own key | Imitated | Waiting |
| Reading and changing everything without a connection | Pass, also in Chrome with the server blocked | On a phone: adding a photo and sending it passes, the rest is waiting |
| Look and saved themes on a second device | Pass | Waiting |
| Look kept after signing out and in | Pass | Waiting |
| Bahnschrift saved and loaded | Pass | Waiting |
| Bahnschrift shown when installed | Pass, in Chrome on Windows | Does not depend on the server |
| Sofia Sans in all three widths without it | Pass, imitated on the same computer | Look at it once on a real phone |
| Background image: upload, show, remove | Pass, with a 12-megapixel photo | Waiting |
| Location and camera details removed from images | Pass | Happens in the browser |
| One user cannot reach another's rows or files, or restore their backup | Pass, for every table | Pass, for 53 tables; `profiles` is waiting |

## Before the public can use it

1. **Live project:** finish the checks above.
2. **Email:** done with a Gmail account, as described in [email.md](email.md). It sends a limited number a day; for many users, connect a service with your own domain.
3. **Distribution:** as an APK on GitHub, and as a website at https://lifeora-app.github.io (GitHub Pages).
4. **Security headers:** the content policy is part of the build. Other headers matter only for a website.
5. **Android:** the signed release starts on a phone with Android 15; app links and the back button work. Still to try there: backup and restore.
6. **Privacy policy:** it is in the app at `/privacy`. Set `VITE_CONTACT_EMAIL` to name a private contact, and have it checked for your country.
7. **Backups:** check what your Supabase plan includes, and restore one as a test. Uploaded files are not part of a database backup. The backups people make themselves in Settings do not replace this.

## Soon after

- **Sign-up abuse:** the app has no CAPTCHA. Review the rate limits in Supabase.
- **Error reports:** nothing tells you when a user meets an error.
- **Other browsers:** only Chrome and the Android app were tested. Try Safari on an iPhone and Firefox.
- **Not built:** import of classic entries, and backups while the app is closed.

## Already in place

- Every table has row-level security, visitors can read nothing, and tests fail if a new table is left out.
- Files are private, at most 10 MB, and in a folder for each user.
- The build stops if a secret key is put where the public one belongs.
- Text contrast is about 4.5:1 or better in every theme, and the device's reduced-motion setting is respected.

## Automated checks

942 of 942 tests pass, as do the type check, lint and build. `npm audit` finds no known vulnerabilities in the packages.
