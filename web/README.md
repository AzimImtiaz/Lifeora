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
- **Accounts:** `src/auth/` has sign-up, sign-in, password reset and the profile page. They appear only when `.env.local` names a Supabase project; see `supabase/README.md`. **Study** (`src/study/`), **Money** (`src/money/`), **Tasks** (`src/tasks/`), **Fitness** (`src/fitness/`), **Food** (`src/food/`) and **Tuition** (`src/tuition/`) store their data there. The **Dashboard** (`src/dashboard/`) reads all of them: today's plans in order of time, a card for each module, recent activity and the last 7 days. Each card loads and fails on its own. Without an account it shows classic entries, which stay at `/dashboard/classic` after signing in. `tests/db/` runs these screens against the real migrations.
- **Modules:** `src/modules.ts` is the single list behind the navigation, routes and history pages.
- **Design:** `src/styles/tokens.css` holds every colour. Dark is the default; light overrides the same names. Icons come from Lucide. A test keeps emojis out.
- **Classic app:** the plugin in `vite.config.ts` serves and copies it from the repository root, so there is only one copy to maintain.

## Hosting

The app uses normal addresses such as `/study`, so the host must send unknown paths to `index.html`. It is not deployed yet.
