# LIFEORA

Your Life. Your System.

LIFEORA is one private place for study, money, tasks, tuition and anything else you want to track, with one planner for the week, month, quarter and year. An Islamic section comes with it, and fitness, food and your own trackers can be turned on in Settings. It is an Android app and a website with the same account, and each account can reach only its own data.

**[Download the Android app](https://github.com/AzimImtiaz/Lifeora/releases/latest)** (`LIFEORA-release.apk`, Android 8 or newer)

**[Open LIFEORA in your browser](https://lifeora-app.github.io)** (https://lifeora-app.github.io, nothing to install)

<p>
  <img src="docs/screenshots/1-dashboard.png" width="200" alt="Dashboard with today’s agenda" />
  <img src="docs/screenshots/2-money.png" width="200" alt="Money overview" />
  <img src="docs/screenshots/3-study.png" width="200" alt="Study overview" />
  <img src="docs/screenshots/9-islamic.png" width="200" alt="Daily amal after each prayer" />
</p>

The pictures show sample data.

## Use it in a browser

Open **https://lifeora-app.github.io** on a computer, an iPhone or any other device, and sign in or create an account. Your entries are the same as in the Android app.

The website needs a connection. The daily reminder, app lock, automatic backup and work without a connection are in the Android app only.

## Install on Android

1. On the phone, open [the latest release](https://github.com/AzimImtiaz/Lifeora/releases/latest) and download `LIFEORA-release.apk`.
2. Open the file. Android asks once to allow installs from your browser or file manager; allow it, and turn it off again afterwards if you like.
3. Tap **Install**, then open LIFEORA and create an account.

Google Play is not needed. The app looks for a new version once a day when it is opened and offers the download; you can also check under **Settings > App updates**. A new version installs over the old one without losing anything. (Up to version 1.5.0 the app does not check; get the next version from the page above.) Google Play Protect may show a notice because it does not know the app. Download LIFEORA only from this repository. Each release lists the SHA-256 checksum of its file.

## Features

| Module | What it does |
|---|---|
| Dashboard | Today's agenda, figures of every module, due bills and trackers, recent activity |
| Planner | Goals and dates for a week, month, quarter or year |
| Study | Subjects, chapters, planner, timer, exams, assignments, analytics |
| Money | Income, expenses, every month from zero, savings in cash, bank and mobile banking, bills, budgets, debts, reports |
| Tasks | Projects, milestones, subtasks, files, board, calendar, reminders, reports |
| Fitness (off until turned on) | Plans, workouts, sets, body measurements, photos, goals, reports |
| Food (off until turned on) | Diary, meal plans, foods, water, daily targets, reports |
| Tuition (can be turned off) | Students, classes, attendance, fees, payments, reports |
| Trackers (off until turned on) | Your own trackers with your own fields, goals and analytics |
| Islamic (can be turned off) | The five prayers with their times, extra prayers, daily amal with zikr, duas, Quran reading, fasting, reports |
| Personalization | Dark, light and AMOLED looks, fonts, colors, backgrounds, motion |
| Backup and restore | Encrypted copies on a device, automatic ones on Android, history, and a readable export |
| Daily reminder and app lock | On Android: one notification a day, and a lock with the phone's fingerprint or PIN |
| AI Assistant | A chat for study plans, tasks and time that can suggest entries to add, with a key of your own from Google (has a free plan), OpenAI, Anthropic or DeepSeek |
| Without a connection | The Android app works from an encrypted copy, and sends changes later: [docs/offline.md](docs/offline.md) |

Also: search across all modules (Ctrl+K), deleting all data or the account, and full use by keyboard and screen reader.

## Technology

| Language | Used for |
| --- | --- |
| **TypeScript** | The app, the AI function on the server, and the tests |
| **SQL (PL/pgSQL)** | The database, its rules for who can read what, and its functions |
| **CSS** | The design, in dark and light |

Small parts are in HTML, JavaScript and Java. The language bar on GitHub shows the three main languages only.

- **App:** React 19, TypeScript, Vite, React Router, plain CSS
- **Server:** Supabase (PostgreSQL with row-level security, sign-in, private file storage)
- **Android:** Capacitor, Android 8 or newer, targets API 37
- **Tests:** Vitest, Testing Library, and an embedded PostgreSQL (PGlite) that runs the real migrations

## Run it on your computer

Needs [Node.js](https://nodejs.org) 22 or newer.

```
git clone https://github.com/AzimImtiaz/Lifeora.git
cd Lifeora/web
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
| `VITE_CONTACT_EMAIL` | No | Address shown in the privacy policy; without it, the policy names this project |
| `VITE_GOOGLE_CLIENT_ID` | No | Google Drive backups in a browser, for your own copy |

All four end up inside the app and are public. **Never put a secret key, `service_role` key or database password there.** The build stops if it finds a secret key.

The published APK contains the project URL and publishable key of the official LIFEORA database. That is how Supabase is meant to work: the key only identifies the project, and row-level security decides what each signed-in account can reach. For your own copy of the app, use your own Supabase project.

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

`supabase/migrations/` holds the whole schema as 26 files that run in order. Never edit a migration that has been applied; add a new one. Details, security rules and Google Drive setup: [supabase/README.md](supabase/README.md).

The optional AI Assistant (Gemini, ChatGPT, Claude or DeepSeek) has its own server function and works for accounts the project's owner allows, and for anybody with a key of their own: [docs/ai.md](docs/ai.md).

## Android

[docs/android.md](docs/android.md) explains the tools, the debug APK, the signed release and the signing key.

## Backup and restore

In the app: **Settings > Backup and restore**.

- **Encrypted backup:** holds all entries, settings and files. It is encrypted on the device (AES-256-GCM, key from your password with PBKDF2). **A forgotten password cannot be recovered.**
- **Where:** a download in the browser, or **Documents/LIFEORA** on Android.
- **Restore:** the file is checked, then a preview shows what would be added. A restore only adds what is missing. It never deletes or overwrites entries, and refuses backups of another account.
- **Readable export:** JSON without encryption, for other programs.

This does not replace backups of the Supabase database by whoever runs it.

## Limitations and status

- **A limited number of sign-ups.** Emails with codes come from a Gmail account, which sends only so many a day: [docs/email.md](docs/email.md).
- Google Drive backup is off, in the Android app and on the website. The code for browsers has been tested only against an imitation.
- Working without a connection has been tried on one phone; daily reminder, app lock and automatic backup have not been checked in full on a real phone: [docs/features.md](docs/features.md). Automatic backups are made when the app is opened, not while it is closed.
- The first start needs a connection, to sign in and to make the copy. The AI Assistant always needs one.
- Entries of the classic app cannot be imported into an account yet.
- The AI Assistant needs a key of your own, unless the owner chose your account. Its chat has worked with the real Gemini and ChatGPT; Claude, DeepSeek and own keys have been tested only with imitations.
- The interface is in English only.

The full list with test results: [docs/production-readiness.md](docs/production-readiness.md).

## Folders

- `web/`: the app, its tests and the Android project. See [web/README.md](web/README.md).
- `supabase/`: schema, security rules and sign-in settings.
- `docs/`: guides and pictures.
- `index.html`, `sw.js`, `README.txt`: the original single-file app ("classic app"), served at `/classic/` on the website.

## License

The source code is public so that everyone can read and check it. No license is granted: all rights stay with the owner, and reusing or redistributing the code needs permission.
