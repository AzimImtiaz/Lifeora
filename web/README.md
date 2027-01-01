# LIFEORA web app

The new LIFEORA interface: React, TypeScript and Vite. It is being built one module at a time beside the original single-file app (the "classic app") in the repository root, which keeps working unchanged.

## Run it

Needs Node 22 or newer.

```
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app, with the classic app at `/classic/` |
| `npm test` | Runs all tests, including tests of the classic app |
| `npm run typecheck` / `npm run lint` | Checks types / code quality |
| `npm run build` | Builds `dist/`, including the classic app in `dist/classic/` |

## How it fits together

- **Data:** for now the new app only *reads* what the classic app saves in the browser (`lifeos-data-v1`). It never writes to it. Both must be served from the same address to share data. `src/data/classic.ts` validates everything it reads.
- **Accounts:** `src/auth/` has sign-up, sign-in, password reset and the profile page. They appear only when `.env.local` names a Supabase project; see `supabase/README.md`. **Study** (`src/study/`), **Money** (`src/money/`), **Tasks** (`src/tasks/`), **Fitness** (`src/fitness/`), **Food** (`src/food/`) and **Tuition** (`src/tuition/`) and **Trackers** (`src/trackers/`) store their data there. The **Dashboard** (`src/dashboard/`) reads all of them: today's plans in order of time, a card for each module, recent activity and the last 7 days. Each card loads and fails on its own. Without an account it shows classic entries, which stay at `/dashboard/classic` after signing in. `tests/db/` runs these screens against the real migrations.
- **Personalization:** `src/appearance/` has the options and their defaults (`preferences.ts`), the step that turns them into CSS variables and keeps text readable (`engine.ts`), saving (`store.ts`, `AppearanceProvider.tsx`) and the studio's parts. The page is `/settings/personalization`. Styles use the variables in `src/styles/tokens.css`, so new screens follow the user's look without extra work: use `--card`, `--accent`, `--radius-button`, `--t-hover` and so on instead of fixed values. The look is stored in the user's profile and also in this browser, where `index.html` applies it before the first paint.
- **Backup and restore:** `src/backup/`, at `/settings/backup`. One engine makes, encrypts, checks and restores every backup: `format.ts` (the encrypted file), `tables.ts` (what a backup holds), `plan.ts` (what a restore would add) and `api.ts`. A destination only moves the finished file: `device.ts` and `drive.ts`. The file is encrypted in the browser with a password that is never stored or sent. A restore adds what is missing in one database step and never changes or deletes an entry. Google Drive appears only with `VITE_GOOGLE_CLIENT_ID`; see `supabase/README.md`.
- **Live project:** `npm run check:live` checks a real Supabase project; see `supabase/README.md`. What is left before a public launch is in `docs/production-readiness.md`.
- **Fonts:** all font files come from Fontsource packages under the SIL Open Font License, and a browser downloads only the ones in use. Bahnschrift belongs to Microsoft and is **not** in this repository: the app uses the copy installed on the device, and shows Sofia Sans in the same width where there is none.
- **Search:** `src/search/` asks the database function `search_everything`.
- **Loading:** `src/routes.tsx` loads each module when it is first opened, and the rest while the app is idle.
- **Security:** the build adds a content security policy to `index.html` (see `vite.config.ts`). A new outside address must be allowed there.
- **Android:** `src/native.ts` has everything that differs in the Android app; see `docs/android.md`.
- **Modules:** `src/modules.ts` is the single list behind the navigation, routes and history pages.
- **Design:** `src/styles/tokens.css` holds every colour. Dark is the default; light overrides the same names. Icons come from Lucide. A test keeps emojis out.
- **Classic app:** the plugin in `vite.config.ts` serves and copies it from the repository root, so there is only one copy to maintain.

## Hosting

The app uses normal addresses such as `/study`, so the host must send unknown paths to `index.html`. `public/_redirects` and `public/_headers` do this on hosts that read them; elsewhere, copy the same rules. The public website is https://lifeora-app.github.io. Its finished files are in the repository `Lifeora-App/lifeora-app.github.io`. To update it: `npm run build`, copy `web/dist/` there without `_headers` and `_redirects`, copy `index.html` to `404.html` (GitHub Pages shows that file for unknown paths), keep the empty file `.nojekyll`, and push. GitHub Pages cannot send the headers in `_headers`; the content security policy is in the page itself and still applies. Its addresses for sign-in links are in `supabase/config.toml`.
