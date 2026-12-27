# LIFEORA database

`migrations/` holds the full PostgreSQL schema. The files run in name order. Once a file has been applied to a real project, never edit it: add a new one.

## Set up your project

1. Create a project at [supabase.com](https://supabase.com). Keep the database password in your password manager.
2. From the repository root, apply the schema. The commands ask you to sign in and for the database password; type it only there.

   ```
   npx supabase login
   npx supabase link
   npx supabase db push
   ```

3. In the dashboard, open **Authentication > URL Configuration**. Set the Site URL to `http://127.0.0.1:5173` for now, and add these redirect URLs: `http://127.0.0.1:5173/login` and `http://127.0.0.1:5173/reset-password`. Add the same three with your real address when the app is hosted.
4. In the email sign-in settings, keep **Confirm email** on, set the minimum password length to **10**, and turn on the setting that requires a recent sign-in to change a password.
5. Copy `web/.env.example` to `web/.env.local`. Fill in the Project URL and the **publishable** key from **Settings > API Keys**. Git ignores this file.
6. Run `npm run dev -- --host 127.0.0.1` in `web/` and open `http://127.0.0.1:5173`.

**Never put the secret key, `service_role` key or database password in the app, the repository or a chat.** The build stops if it finds a secret key in the public setting.

**Email:** Supabase's built-in email is for trying things out. It sends only to members of your Supabase organisation, and only a couple of messages an hour. Connect your own SMTP provider under **Authentication** before inviting other people.

## How data is kept apart

- Each table has a `user_id`, and row-level security lets signed-in users read and change only their own rows. Visitors have no access.
- References between tables include `user_id`, so a row cannot point at someone else's data.
- Views use `security_invoker`, so they follow the same rules.
- Functions run with the caller's own rights, so the same rules apply inside them.
- Each tuition payment creates its own income entry in Money. That entry can only be changed through the payment.
- Deleting a subject, plan or exam keeps the study sessions that used it.
- Deleting a project keeps its tasks and removes its milestones.
- Nutrition values are typed by the user, and an empty value means unknown, not 0. A saved food holds the values of one serving; the diary, the planner and meal plans hold totals for the quantity, so later changes to a food do not change past entries.
- Daily food and water targets are rows in `goals` with the module `food` and the period `daily`.
- An exercise with recorded sets can be archived, but not deleted.
- Files attached to tasks, progress photos and own background images are in the private storage bucket `attachments`, at most 10 MB each, in a folder named after the user's id. Only that user can read, add or delete them. Deleting a user removes the database rows but not the files, so delete that user's folder in the Supabase dashboard as well.
- The look of the app is in `profiles.appearance` and `profiles.saved_themes`. The rules of `profiles` apply: each user reads and changes only their own row.
- Deleting an account deletes everything it owns.

## Adding a table

Give it `user_id`, `created_at` and `updated_at`, include `user_id` in its references, and call `private.protect_table('public.your_table')`. Then add a row for it in `web/tests/db/isolation.test.ts`; the tests fail until you do.

## Tables

| Area | Tables |
|---|---|
| Accounts | `profiles` |
| Study | `subjects`, `chapters`, `study_topics`, `study_plans`, `study_sessions`, `study_session_topics`, `study_timers`, `exams`, `exam_chapters`, `assignments`, `research_sessions` |
| Money | `money_categories`, `transactions`, `budgets`, `subscriptions`, `savings_goals`, `savings_entries`, `debts`, `debt_payments` |
| Fitness and food | `exercises`, `workout_plans`, `workout_plan_exercises`, `workouts`, `workout_sets`, `body_measurements`, `progress_photos`, `foods`, `meals`, `planned_meals`, `meal_plans`, `meal_plan_items`, `water_logs` |
| Tuition | `students`, `class_schedules`, `attendance`, `tuition_dues`, `tuition_payments` |
| Habits and tasks | `routines`, `habits`, `habit_logs`, `daily_checkins`, `projects`, `project_milestones`, `tasks`, `subtasks`, `task_attachments` |
| Custom trackers | `tracker_categories`, `trackers`, `tracker_fields`, `tracker_records` |
| Goals and dashboard | `goals`, `goal_progress`, `dashboard_widgets` |
| Summaries (views) | `daily_metrics`, `monthly_money`, `student_balances`, `tuition_due_status`, `tuition_income`, `money_history`, `savings_status`, `chapter_progress`, `exam_status`, `study_history`, `exercise_history`, `nutrition_days`, `planned_meal_status` |
| Functions | `charge_monthly_fees`, `money_totals`, `budget_status`, `save_study_session`, `save_exam`, `study_totals`, `save_workout`, `save_workout_plan`, `save_food_targets`, `save_days_as_meal_plan` |

The app no longer has Research or Habits screens. `research_sessions`, `routines`, `habits` and `habit_logs` are kept so no data is lost.

## Tests

`npm test` in `web/` runs these exact files in an embedded PostgreSQL with a small imitation of Supabase's `auth` schema. That checks the schema, rules and isolation, but not a live Supabase project.
