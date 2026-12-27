# LIFEORA

Your Life. Your System.

One private place for study, money, tasks, fitness, food, tuition and anything else you want to track. It runs in the browser and as an Android app.

| Module | What it does |
|---|---|
| Dashboard | Today's agenda, figures of every module, bills and trackers that are due, recent activity |
| Study | Subjects, chapters, planner, timer, exams, assignments, analytics |
| Money | Income, expenses, recurring payments and subscriptions, budgets, savings, debts, reports |
| Tasks | Projects, milestones, subtasks, board, calendar, reminders, reports |
| Fitness | Plans, workouts, sets, body measurements, photos, goals, reports |
| Food | Diary, meal plans, foods, water, daily targets, reports |
| Tuition | Students, classes, attendance, fees, payments, reports |
| Trackers | Your own trackers with your own fields, goals and analytics |

Also: search across all modules (Ctrl+K), themes and fonts, encrypted backups on the device or in Google Drive, and a readable export.

## Start

1. Set up the database: [supabase/README.md](supabase/README.md).
2. Start the app: [web/README.md](web/README.md).
3. Build the Android app: [docs/android.md](docs/android.md).

What is left before a public launch is in [docs/production-readiness.md](docs/production-readiness.md).

## Folders

- `web/`: the app, its tests and the Android project (`web/android/`).
- `supabase/`: the PostgreSQL schema, security rules and sign-in settings.
- `index.html`, `sw.js`, `README.txt`: the original single-file app, called the classic app. It still works and is served at `/classic/`.
