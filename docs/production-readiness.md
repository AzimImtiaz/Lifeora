# LIFEORA production readiness

27 December 2026, branch `feat/web-foundation`.

**Not ready for the public yet.** The app and its database rules pass every local test. A live Supabase project has all 16 migrations. Its sign-in settings are applied and the setup check passes. No account exists there yet, and nothing below marked "Waiting" may be counted as working.

## Live checks

`supabase/README.md` has the steps. `npm run check:live` does most of the checking.

| Check | Locally | Live project |
|---|---|---|
| Migrations up to appearance | Pass | Applied without errors |
| Backup migration (`restore_backup`) | Pass | Applied without errors, not tried yet |
| Backup to a device and restore | Pass | Waiting |
| Backup to Google Drive | Imitated | Waiting, needs a Google client ID |
| Sign-up with a real confirmation email | Imitated | Waiting, by hand |
| Sign-in, sign-out, wrong password | Pass | Waiting |
| Password reset with a real email | Imitated | Waiting, by hand |
| Look and saved themes on a second device | Pass | Waiting |
| Look kept after signing out and in | Pass | Waiting |
| Bahnschrift saved and loaded | Pass | Waiting |
| Bahnschrift shown when installed | Pass, in Chrome on Windows | Does not depend on the server |
| Sofia Sans in all three widths without it | Pass, imitated on the same computer | Look at it once on a real phone |
| Background image: upload, show, remove | Pass, with a 12-megapixel photo | Waiting |
| Location and camera details removed from images | Pass | Happens in the browser |
| One user cannot reach another's rows or files | Pass, for every table | Waiting |

## Before the public can use it

1. **Live project:** finish the checks above.
2. **Email:** connect an SMTP provider. The built-in email reaches only your own team, two messages an hour.
3. **Hosting:** choose one with HTTPS. It must answer every address without a file with `index.html`, and `/classic/` must keep working. Then add the address to `config.toml`.
4. **Security headers:** the app sets none. Add a content security policy, `frame-ancestors 'none'`, `nosniff` and a referrer policy at the host. For Google Drive backups, the policy must allow scripts and frames from `https://accounts.google.com` and connections to `https://www.googleapis.com`.
5. **Deleting an account:** users cannot do it in the app. The database removes all rows with the account, but the files in storage must be deleted separately.
6. **Privacy policy and terms:** there are none, and the app stores health and money data.
7. **Backups:** check what your Supabase plan includes, and restore one as a test. Uploaded files are not part of a database backup. The backups people make themselves in Settings do not replace this.

## Soon after

- **Readable export:** backups are encrypted and only LIFEORA can open them. There is no export of all account data for other programs.
- **Sign-up abuse:** the app has no CAPTCHA. Review the rate limits in Supabase.
- **Error reports:** nothing tells you when a user meets an error.
- **Other browsers:** only Chrome was tested. Try Safari on an iPhone, Firefox and a real Android phone.
- **First load:** the main script is about 200 kB compressed. Loading each module when it is opened would make it smaller.
- **Not built:** screens for custom trackers, subscriptions and debts, and import of classic entries.

## Already in place

- Every table has row-level security, visitors can read nothing, and tests fail if a new table is left out.
- Files are private, at most 10 MB, and in a folder for each user.
- The build stops if a secret key is put where the public one belongs.
- Text contrast is about 4.5:1 or better in every theme, and the device's reduced-motion setting is respected.

## Automated checks

585 of 585 tests pass, as do the type check, lint and build. `npm audit` finds no known vulnerabilities in the packages.
