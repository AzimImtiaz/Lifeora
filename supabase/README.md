# LIFEORA database

`migrations/` holds the full PostgreSQL schema. The files run in name order. Once a file has been applied to a real project, never edit it: add a new one.

## Set up your project

Use a new, empty project. If you already have one with data in it, stop and make a backup first.

1. Create a project at [supabase.com](https://supabase.com/dashboard). Choose the region closest to your users, and keep the database password in your password manager.
2. From the repository root, sign in and choose the project. Type passwords only where these commands ask for them.

   ```
   npx supabase login
   npx supabase link
   ```

3. See which migrations would run, then run them. `--remote` matters: without it, current versions of the command use a database on your own computer.

   ```
   npx supabase db push --remote --dry-run
   npx supabase db push --remote
   ```

4. Apply the sign-in settings in `config.toml`: confirmed email, passwords of at least 10 characters, a recent sign-in before a password change, and the addresses of the local app. The command shows every change and asks first.

   ```
   npx supabase config push
   ```

   When the app is hosted, add its address and the same two paths there and run this again.
5. Copy `web/.env.example` to `web/.env.local`. Fill in the Project URL and the **publishable** key, both in the project's **Connect** window. Git ignores this file.
6. In `web/`, check the setup. This changes nothing.

   ```
   npm run check:live
   ```

7. Run `npm run dev -- --host 127.0.0.1` in `web/`, open `http://127.0.0.1:5173` and create two test accounts.
8. Check accounts, syncing, every table, privacy, file storage, backup and restore with them. The passwords are not shown or stored. The first account must be empty; the test entries and files are removed at the end.

   ```
   npm run check:live -- --accounts
   ```

**Never put the secret key, `service_role` key or database password in the app, the repository or a chat.** The build stops if it finds a secret key in the public setting.

**Email:** Supabase's built-in email is for trying things out. It sends only to members of your project's team, and at most two messages an hour, so both test accounts need team addresses. Connect your own SMTP provider under **Authentication** before inviting other people.

## Google Drive backups (optional)

Backups to a phone or computer need no setup beyond the migrations. For Google Drive, the app needs a client ID. This is separate from signing in: it only allows storing files.

1. In the [Google Cloud console](https://console.cloud.google.com), create a project and enable the **Google Drive API**.
2. Under **Google Auth Platform**, set the app name and contact address, and add the scope `https://www.googleapis.com/auth/drive.file` under **Data Access**. Under **Audience**, choose **External**; while the app is in testing, add each person who may use it as a test user.
3. Create a client of the type **Web application**. Under **Authorized JavaScript origins**, add `http://127.0.0.1:5173`, `http://localhost:5173` and later the address of the hosted app. No redirect address is needed. A change can take from 5 minutes to a few hours to work.
4. Put the **client ID** in `web/.env.local` as `VITE_GOOGLE_CLIENT_ID` and restart the app. It is public. The app does not use the client secret, so do not copy it anywhere.
5. Try it with a real Google account: connect, save, restore, delete, disconnect. The automated tests only imitate Google.

## How data is kept apart

- Each table has a `user_id`, and row-level security lets signed-in users read and change only their own rows. Visitors have no access.
- References between tables include `user_id`, so a row cannot point at someone else's data.
- Views use `security_invoker`, so they follow the same rules.
- Functions run with the caller's own rights, so the same rules apply inside them. The one exception users can call is `delete_my_account`: it can delete only the caller's own account, and only within 10 minutes of typing the password. `ai_status`, `reserve_ai_request` and `finish_ai_request` also have elevated rights, but only the server function `ai` can call them.
- `ai_usage` holds counts, never words. Users can read their own rows and change nothing. See [docs/ai.md](../docs/ai.md).
- `record_recurring` adds a due payment to the transactions and moves on to the next date, both or neither. Recording the same payment twice is refused.
- Each tuition payment creates its own income entry in Money. That entry can only be changed through the payment.
- A fee can be for a month or for a number of classes. With classes, the database keeps one fee in `tuition_dues` for each completed round, due on the day of its last class; a class the student cancelled (`absent`) counts, one the teacher cancelled (`cancelled`) does not; it goes when a class is taken back. Its amount does not follow later changes of the student's fee. `students.earlier_months` holds the first days of months from before the count started, only for the history.
- Deleting a subject, plan or exam keeps the study sessions that used it.
- Deleting a project keeps its tasks and removes its milestones.
- Nutrition values are typed by the user, and an empty value means unknown, not 0. A saved food holds the values of one serving; the diary, the planner and meal plans hold totals for the quantity, so later changes to a food do not change past entries.
- Daily food and water targets are rows in `goals` with the module `food` and the period `daily`.
- An exercise with recorded sets can be archived, but not deleted.
- Files attached to tasks, progress photos and own background images are in the private storage bucket `attachments`, at most 10 MB each, in a folder named after the user's id. Only that user can read, add or delete them. Deleting a user removes the database rows but not the files, so delete that user's folder in the Supabase dashboard as well.
- The look of the app is in `profiles.appearance` and `profiles.saved_themes`. The rules of `profiles` apply: each user reads and changes only their own row.
- `restore_backup` only adds rows, all of them or none. It cannot change or delete an entry; it replaces settings only when the person chose that.
- Deleting an account deletes everything it owns.

## Adding a table

Give it `user_id`, `created_at` and `updated_at`, include `user_id` in its references, and call `private.protect_table('public.your_table')`. Then add a row for it in `web/tests/db/rows.ts`. So that backups hold it too, add it to `web/src/backup/tables.ts` and to the list in `restore_backup`, in a new migration that replaces the function. The tests fail until you do.

## Tables

| Area | Tables |
|---|---|
| Accounts | `profiles` |
| AI | `ai_usage`, and in the schema `private`: `ai_settings`, `ai_access` |
| Study | `subjects`, `chapters`, `study_topics`, `study_plans`, `study_sessions`, `study_session_topics`, `study_timers`, `exams`, `exam_chapters`, `assignments`, `research_sessions` |
| Money | `money_categories`, `transactions`, `budgets`, `subscriptions`, `savings_goals`, `savings_entries`, `debts`, `debt_payments`, `money_counts`, `money_transfers` |
| Fitness and food | `exercises`, `workout_plans`, `workout_plan_exercises`, `workouts`, `workout_sets`, `body_measurements`, `progress_photos`, `foods`, `meals`, `planned_meals`, `meal_plans`, `meal_plan_items`, `water_logs` |
| Tuition | `students`, `class_schedules`, `attendance`, `tuition_dues`, `tuition_payments` |
| Habits and tasks | `routines`, `habits`, `habit_logs`, `daily_checkins`, `projects`, `project_milestones`, `tasks`, `subtasks`, `task_attachments` |
| Custom trackers | `tracker_categories`, `trackers`, `tracker_fields`, `tracker_records` |
| Islamic | `prayers`, `tasbih_counts`, `amal`, `amal_logs`, `quran_readings`, `fasts`, `prayer_amal` |
| Goals and dashboard | `goals`, `goal_progress`, `dashboard_widgets` |
| Summaries (views) | `tracker_status`, `daily_metrics`, `monthly_money`, `student_balances`, `tuition_due_status`, `class_counts`, `tuition_income`, `money_history`, `money_flow`, `money_count_status`, `savings_status`, `chapter_progress`, `exam_status`, `study_history`, `exercise_history`, `nutrition_days`, `planned_meal_status` |
| Functions | `record_recurring`, `search_everything`, `my_files`, `delete_my_account`, `charge_monthly_fees`, `money_totals`, `money_months`, `money_places`, `budget_status`, `save_study_session`, `save_exam`, `study_totals`, `save_workout`, `save_workout_plan`, `save_food_targets`, `save_days_as_meal_plan`, `restore_backup`; for the server only: `ai_status`, `reserve_ai_request`, `finish_ai_request` |

The app no longer has Research or Habits screens. `research_sessions`, `routines`, `habits` and `habit_logs` are kept so no data is lost.

## Tests

`npm test` in `web/` runs these exact files in an embedded PostgreSQL with a small imitation of Supabase's `auth` schema. That checks the schema, rules and isolation, but not a live Supabase project. `npm run check:live` is for that.
