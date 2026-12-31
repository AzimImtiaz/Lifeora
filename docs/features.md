# Notes on newer features

Status on 28 December 2026. "Tested" means automated tests with an imitation of the phone, and Chrome at phone size. **None of the phone features below has run on a real phone yet.**

## Planner

One page with four views: week, month, quarter and year. Each has its own goals, which can be ticked off, and unfinished goals of the last period can be moved to this one. The week shows every day with its tasks, study plans, classes, exams, assignments, project dates and payments. The longer views sum up the shorter periods inside them.

A goal is a row in the existing `goals` table (`module` general, `metric` plan_week, plan_month, plan_quarter or plan_year), so backup, restore, offline use and deletion cover it without a database change.

## Islamic

On and first in the menu on a new device, and can be turned off under Settings > Sections to show. The code is in `web/src/islamic`.

- **Prayers:** the five prayers of a day, each with one tap for jamaat, alone or qaza; the same tap again takes it back. Extra prayers have one button each. Until Fajr the page is still about the day before, so Isha after midnight lands on the right day.
- **Times:** calculated on the device from the position of the sun (`times.ts`), so they need no connection, no location permission and no other service. The place is one of the 64 districts of Bangladesh or another city, and stays on the device. The tests compare the times with published ones: at most one minute apart, and two for Asr. A mosque can use slightly other times.
- **Islamic date:** the Umm al-Qura calendar of the device, one day later for places in Bangladesh. The sighting of the moon decides, so it can be set.
- **Amal and duas:** one page with three lists: after prayer, every day, and duas to read. Those to read are grouped by what they ask for (`needs.ts`: rizq, forgiveness, parents, sickness and so on). The Arabic text follows the named hadith collection, and the Quran text is the simple text of tanzil.net, unchanged. The meanings are our own words. When a dua is added, compare it with its source letter by letter.
- **Amal after prayer:** 44 duas and verses to tick after each of the five prayers, five more after Jumu'ah, in Bangla, with their source where one was found.
- **Daily amal:** a list of the person's own with zikr to choose from, Quran pages with the place where the reading stopped, and fasts.
- **Report:** tasbih was counted in versions 1.8 and 1.9; those totals stay in the report and the backup. a week, month or year. Days before the first mark and the day that is still running are not counted as missed.

It sends no call to prayer and has no compass for the Qibla.

## Money

Four tabs hold all pages: Overview (with Month by month and Charts), Entries (with Categories, under "Search and filter" on a phone), Bills and debts, and Budgets and savings. The addresses of the pages are the same as before.

- **Overview:** what is left this month, one button for an expense and one for income, the latest entries and where the money went. A budget that is nearly used up or over its limit gives one line here, and nowhere else.
- **Adding:** the amount, one tap on a category, save. The date is today and the payment method is cash until somebody opens that line.
- **Entries** stand under their day. A day has a total when it has more than one entry and all of them are on the screen.
- **Total savings:** the month on the overview starts at zero; what all months left together stands apart in one line. It is counted once by hand (`money_counts`). From then on it follows from income, expenses and loans in the person's own currency; savings goals do not change it. Counting again shows what is missing or extra, in the month it was noticed. An old entry that is added later explains the difference and it goes away.
- **Cash, bank and mobile banking** are kept apart from the first count that names all three. Entries and loans say where the money came from or went to (cash when nothing is said), and "Move money" moves it between them without being an expense. The three always add up to the total.
- **Month by month:** one line for each month with what it left and the savings at its end. Opened, it shows income and expenses by category, loans, what was left, and the savings before and after with any difference. What is written down on the day of a count, after it, belongs after it.

## Study

Four tabs: Overview (with the timer, the history and the reports), Planner, Exams (with assignments) and Subjects. The addresses of the pages are the same as before.

- **Overview:** the time studied today, one button to start and one to plan, today's plan, and exams and deadlines in one list with the nearest first.
- **Exams:** what is over or completed is folded at the end. The filter by subject appears when the lists are long. An assignment is completed with one tap; its other states are behind the small button.
- **Planner on a phone:** search and filters are in the list view, and stay in sight while they are in use.

## Fitness, food and trackers are optional

They are off until they are turned on in Settings, "Sections to show". Islamic and Tuition are on until they are turned off there. A section that is off is left out of the menu, dashboard, search and reminders on that device. Nothing is deleted. The choice is kept on the device (`src/sections.ts`).

## Order of sections

Settings, "Order of sections", moves each section up or down. The menu and the cards of the dashboard follow that order, and the first three are in the bar at the bottom of a phone. It is kept on the device.

## On a phone

Below 600 pixels each page starts with what is used every day (`src/components/Phone.tsx`). Search and filters are behind one button, the buttons of a line behind another, and the cards that are needed less often show only their title until they are opened. The dashboard has links that add a task or an expense, tick classes or open the timer. A wider screen shows everything at once.

## App updates

The Android app asks GitHub for the newest release once a day, when it is opened (`src/updates/`). A newer version shows a line on every page, with a link to the APK and a button to put it off, and one phone notification if notifications are allowed. While the app is closed nothing is checked. The link is fixed in the app, so the answer can only change the number. It can be turned off under Settings, App updates. The website only shows its version.

## Icon on the home screen

On Android the ring of the icon takes the accent color chosen under Personalization. There is one icon for each of the seven colors, and a custom color gets the nearest one. Android changes it when the app is left (`IconPlugin.java`), and some home screens need a few seconds. The start logo (Android 12 and later) and the opening screen take the same color from the next start on.

## Opening screen

The logo, the name and a turning ring show from the first moment until the first page is ready (`index.html` and `src/components/Opening.tsx`). It never holds the app back. On Android the start logo stays until this screen is drawn, for at most three seconds (`AppActivity.java`).

## Daily reminder

Settings, Daily reminder. One notification a day with numbers only, such as "3 tasks, 1 class". Each person chooses the time and what counts.

- The phone plans it itself (`web/src/reminders/`), 30 days ahead, and plans it again whenever LIFEORA opens, so nothing is sent from a server. Entries changed on another device count after the app was opened on the phone. After 30 days without opening the app, reminders stop.
- Every day has a fixed number, so planning again replaces a reminder and never adds a second one.
- It follows the clock of the phone, also after a change of time zone.
- Android may deliver it some minutes late. Exact alarms would need a special permission, which LIFEORA does not ask for.
- Browsers cannot do this while closed, so the website only says that it is part of the Android app.

## App lock

Settings, App lock. Off by default. Android's own window asks for the fingerprint, or for the PIN, pattern or password of the phone. LIFEORA learns only whether it matched and never sees a fingerprint.

- It asks when the app starts and when it comes back, at once or after the minutes the person chose.
- Without any screen lock on the phone it cannot be turned on. Whoever cannot unlock can sign out and sign in with the account's password.
- While it is on, Android hides the app's content in the list of recent apps.
- It protects against somebody holding the unlocked phone. It does not encrypt anything, and it is a setting of this phone, not of the account.

## Automatic backup

Settings, Backup and restore. On Android, every day (or every week, if chosen), soon after LIFEORA is opened or brought back to the front. The dashboard offers the daily one until it is turned on or refused, because a password has to be chosen once. Android does not let the app promise a time while it is closed.

- The file goes to **Documents/LIFEORA/Automatic**. The newest five automatic ones stay; backups made by hand are never deleted.
- The password is not stored. The phone keeps a key made from it that programs can use but not read (`web/src/backup/vault.ts`). Checked in real Chrome: the key opens nothing outside the app, cannot be exported, and what it locks opens with the password.
- The files are lost with the phone. Copy one elsewhere from time to time.
- The history lists what was made on this device, with a button to restore the ones still in the folder. A restore only adds what is missing.

## Without a connection

The Android app keeps a copy of the account, so every page works without a connection, also after the app was closed: lists, reports, search, and adding, changing and deleting everything, with photos and files. The details are in [offline.md](offline.md). It can be turned off under Settings, Without a connection. A lost connection is not announced; a bar at the top appears only when a change needs a decision.

- **Needs a connection:** the AI Assistant, signing in and up, restoring a backup, deleting all data or the account.
- **Changed on two devices:** different parts of an entry are joined. If both changed the same part, the page shows both versions and the person decides.

### Where there is no copy

New tasks, study plans, study time, assignments, money entries, meals, water and tracker entries can also be added without that copy, as on the website (`web/src/lib/waiting.ts`). They wait on the device and are sent when the connection is back, when the app opens, and every 30 seconds while it is open.

- Every entry gets its number on the device, so it is never saved twice, even when only the server's answer was lost.
- A bar at the top says how many wait. The page behind it lists them, can remove them, and has a short form that works when no other page can load.
- What the server refuses stays in the list with the reason.
- Entries belong to the account that wrote them. They stay on the device after signing out and never reach another account.
- **Not possible without a connection:** changing or deleting entries, photos and files, workouts, tuition, budgets, new subjects or categories, and everything else. The app says so and keeps what was typed.
- Entries are sent only while the app is open.

## Google Drive

The code exists and is tested against an imitation only. It needs, once:

1. a Google Cloud project with the Drive API on, and an OAuth client ID of type "Web application" (steps in [supabase/README.md](../supabase/README.md));
2. `VITE_GOOGLE_CLIENT_ID` with that ID when the website is built;
3. one real upload and restore as a test.

In the Android app it stays unavailable: Google refuses its permission window inside apps built like this one. It would need Google's own sign-in for Android as a separate piece of work.

## Delete all data

Settings, Delete all data. Empties the account and keeps it: name, currency, time zone and first day of the week stay. It asks for the account's password and for typing DELETE. Deleted are all entries, photos and files, on the server and on this device. The database deletes in one step for the signed-in person only, under the same access rules as everything else (`delete_my_data`). The number of AI requests of the day stays, so that the limit cannot be reset. Deleting the account itself is separate, on the Account page.

Backup files in Documents or Google Drive are not touched.

## Personal information

Name, photo, currency, time zone and first day of the week are saved in the account and appear on every device. The photo is made smaller on the device and kept in the private storage folder of its owner. The email address is shown but cannot be changed: that needs confirmation emails, and these do not reach everyone until an email service is connected.

## Firebase

LIFEORA does not use Firebase and does not need it. Sign-in, entries, files and server functions are all on Supabase, and the daily reminder is planned on the phone. Only the original single-file app mentions Firebase. It would be needed for one thing: notifications that a server sends to a closed app (Firebase Cloud Messaging). No feature does that today, so nothing was added.
