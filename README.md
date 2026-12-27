# LIFEORA

Your Life. Your System.

LIFEORA is one private place for study, money, tasks, fitness, food, tuition and anything else you want to track. It runs in the browser and as an Android app, and each account can reach only its own data.

**Status:** version 1.0.0, release candidate. Not published yet. See [limitations and status](#limitations-and-status).

## Features

| Module | What it does |
|---|---|
| Dashboard | Today's agenda, figures of every module, due bills and trackers, recent activity |
| Study | Subjects, chapters, planner, timer, exams, assignments, analytics |
| Money | Income, expenses, recurring payments and subscriptions, budgets, savings, debts, reports |
| Tasks | Projects, milestones, subtasks, files, board, calendar, reminders, reports |
| Fitness | Plans, workouts, sets, body measurements, photos, goals, reports |
| Food | Diary, meal plans, foods, water, daily targets, reports |
| Tuition | Students, classes, attendance, fees, payments, reports |
| Trackers | Your own trackers with your own fields, goals and analytics |
| Personalization | Dark, light and AMOLED looks, fonts, colors, backgrounds, motion |
| Backup and restore | Encrypted copies on a device or in Google Drive, and a readable export |

Also: search across all modules (Ctrl+K), account deletion, and full use by keyboard and screen reader.

## Technology

- **App:** React 19, TypeScript, Vite, React Router, plain CSS
- **Server:** Supabase (PostgreSQL with row-level security, sign-in, private file storage)
- **Android:** Capacitor, Android 8 or newer, targets API 37
- **Tests:** Vitest, Testing Library, and an embedded PostgreSQL (PGlite) that runs the real migrations

## Run it on your computer

Needs [Node.js](https://nodejs.org) 22 or newer.

```
git clone <address of this repository>
cd LIFEORA/web
npm install
npm run dev -- --host 127.0.0.1
```

Open `http://127.0.0.1:5173`. Accounts and saving need a Supabase project, described next.

| Command in `web/` | What it does |
|---|---|
| `npm test` | Runs all tests |
| `npm run typecheck`, `npm run lint` | Checks types and code quality |
| `npm run build` | Builds the website in `web/dist/` |
| `npm run check:live` | Checks a real Supabase project; changes nothing |
| `npm run android` | Builds a debug APK |

## Environment variables

Copy `web/.env.example` to `web/.env.local` and fill it in. Git ignores that file.

| Name | Needed | What it is |
|---|---|---|
| `VITE_SUPABASE_URL` | Yes | Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes | Publishable key |
| `VITE_CONTACT_EMAIL` | For a release | Address shown in the privacy policy |
| `VITE_GOOGLE_CLIENT_ID` | No | Google Drive backups on the website |

All four end up inside the app and are public. **Never put a secret key, `service_role` key or database password there.** The build stops if it finds a secret key.

## Supabase and migrations

1. Create an empty project at [supabase.com](https://supabase.com/dashboard).
2. From the top folder of this repository:

   ```
   npx supabase login
   npx supabase link
   npx supabase db push --remote --dry-run
   npx supabase db push --remote
   npx supabase config push
   ```

3. In `web/`, run `npm run check:live`.

`supabase/migrations/` holds the whole schema as 17 files that run in order. Never edit a migration that has been applied; add a new one. Details, security rules and Google Drive setup: [supabase/README.md](supabase/README.md).

## Android

[docs/android.md](docs/android.md) explains the tools, the debug APK, the signed release and the signing key. `npm run android -- release` makes the bundle for Google Play. Play Store texts, pictures and the declaration answers are in [docs/store/](docs/store/).

## Public website

[docs/website.md](docs/website.md) explains the hosting. Every change to `main` is tested, built and published automatically once the hosting account is connected.

## Backup and restore

In the app: **Settings > Backup and restore**.

- **Encrypted backup:** holds all entries, settings and files. It is encrypted on the device (AES-256-GCM, key from your password with PBKDF2). **A forgotten password cannot be recovered.**
- **Where:** a download in the browser, **Documents/LIFEORA** on Android, or Google Drive on the website.
- **Restore:** the file is checked, then a preview shows what would be added. A restore only adds what is missing. It never deletes or overwrites entries, and refuses backups of another account.
- **Readable export:** JSON without encryption, for other programs.

This does not replace backups of the Supabase database by whoever runs it.

## Limitations and status

- The website is not hosted yet, so the privacy policy has no public address, which Google Play requires.
- Sign-up emails need an SMTP provider before the public can register.
- Google Drive backup is tested only against an imitation. It is not available in the Android app.
- Daily backups are reminders, because the backup password is never stored.
- Entries of the classic app cannot be imported into an account yet.
- The interface is in English only.

The full list with test results: [docs/production-readiness.md](docs/production-readiness.md).

## Folders

- `web/`: the app, its tests and the Android project. See [web/README.md](web/README.md).
- `supabase/`: schema, security rules and sign-in settings.
- `docs/`: guides and store material.
- `index.html`, `sw.js`, `README.txt`: the original single-file app ("classic app"), served at `/classic/` on the website.

## License

No license is granted. All rights reserved by the owner.
