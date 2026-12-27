# LIFEORA production readiness

27 December 2026, branch `feat/web-foundation`.

**Not ready for the public yet.** The app and its database rules pass every local test. A live Supabase project has all 17 migrations. Its sign-in settings are applied and the setup check passes. Two test accounts passed the checks of data, backup, restore and privacy. Nothing below marked "Waiting" may be counted as working.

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
| Password reset with a real email | Imitated | Waiting, by hand |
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
2. **Email:** connect an SMTP provider. The built-in email reaches only your own team, two messages an hour.
3. **Hosting:** choose one with HTTPS. It must answer every address without a file with `index.html`, and `/classic/` must keep working. Then add the address to `config.toml`.
4. **Security headers:** the content policy is part of the build. `web/public/_headers` holds the rest for Cloudflare Pages and Netlify. On another host, set the same ones.
5. **Android:** the signed release starts on a phone with Android 15; app links and the back button work. Still to try there: backup and restore, and a link from a real email. Publishing steps are in `docs/store/submission.md`.
6. **Privacy policy:** it is in the app at `/privacy`. It needs a contact address (`VITE_CONTACT_EMAIL`), a public website, and a check for your country.
7. **Backups:** check what your Supabase plan includes, and restore one as a test. Uploaded files are not part of a database backup. The backups people make themselves in Settings do not replace this.

## Soon after

- **Sign-up abuse:** the app has no CAPTCHA. Review the rate limits in Supabase.
- **Error reports:** nothing tells you when a user meets an error.
- **Other browsers:** only Chrome and the Android app were tested. Try Safari on an iPhone and Firefox.
- **Not built:** import of classic entries, and backups that run without a person. The backup password is never stored, so the app can only remind.

## Already in place

- Every table has row-level security, visitors can read nothing, and tests fail if a new table is left out.
- Files are private, at most 10 MB, and in a folder for each user.
- The build stops if a secret key is put where the public one belongs.
- Text contrast is about 4.5:1 or better in every theme, and the device's reduced-motion setting is respected.

## Automated checks

616 of 616 tests pass, as do the type check, lint and build. `npm audit` finds no known vulnerabilities in the packages.
