# Answers for the Play Console

These follow from what the app does today. The wording of the forms changes, so read each question. You give these answers in your own name.

## Data safety

- Does the app collect user data? **Yes.** Is all of it encrypted in transit? **Yes.** Can people ask for deletion? **Yes**, in the app and at `https://<your website>/delete-account`.
- Is data shared with third parties? **No.** Supabase stores it on your behalf, which Google treats as a service provider. Backups go only where the person sends them.

| Data | Collected | Required | Purpose |
|---|---|---|---|
| Email address, user ID | Yes | Yes | Account, app functions |
| Name | Yes | No | App functions |
| Health info, fitness info | Yes | No | App functions |
| Other financial info (expenses, budgets, debts) | Yes | No | App functions |
| Photos | Yes | No | App functions |
| Files and docs | Yes | No | App functions |
| Other user-generated content (tasks, study, trackers, students) | Yes | No | App functions |
| Location, contacts, messages, calendar, audio, web history | No | | |
| App activity, crash logs, diagnostics, advertising ID | No | | |

The sign-in service also records internet addresses for security. Check in the form whether Google wants this listed under device or other IDs.

## Other declarations

| Topic | Answer |
|---|---|
| Ads | None |
| App access | Everything is behind a sign-in: give Google a test account with sample data. Never your own |
| Target audience | 13 or older. Not made for children |
| Content rating | No violence, gambling, or contact between users. People cannot see each other's content |
| Health apps | Yes: activity and fitness, nutrition and weight. Not a medical device |
| Financial features | Personal budgeting only: no loans, payments, trading or bank connection |
| Government app, news app | No |
| Permissions | Internet. Storage only on Android 10 and older, to save backups |
