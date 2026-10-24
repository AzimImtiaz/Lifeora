LifeOS Personal Tracker — Android-friendly installable web app

CURRENT DELIVERY
This is a working mobile-friendly Progressive Web App (PWA) source package, not an APK binary.

FEATURES
- Unified dashboard and automatic daily score
- Gym, food, study, research and daily expense tracking
- Manually typed workout/session name, course/subject name, research project name and expense category (no preselected course names)
- Task planner with due dates, priority, completion checkboxes and delete/clear-completed controls
- Editable targets and budgets, charts and review history
- Local browser saving
- Export/import all LifeOS data as JSON; expense CSV export
- Optional private cloud backup/restore with Firebase Authentication + Cloud Firestore
- Optional automatic cloud backup after saved changes while signed in

HOST ON GITHUB PAGES
1. Extract this ZIP on your phone.
2. In your existing public GitHub repository, upload the CONTENTS of this folder to the repository root (index.html, manifest.webmanifest, sw.js, and firestore.rules/README as useful). Do not upload a parent folder around index.html.
3. Commit the files. Keep the repository free of personal data and Firebase service-account keys.
4. In repository Settings > Pages, choose Deploy from a branch, branch main, folder /(root), Save.
5. Wait for the Pages deployment and open the HTTPS URL on Android Chrome.
6. Chrome menu > Install app or Add to Home screen.

LOCAL + FILE BACKUP
- Saved tracker data is kept in localStorage on this browser/device.
- Review > Export all data downloads a JSON snapshot including daily entries (gym, food, study, research, sleep, habits), transactions, tasks, reviews, goals and budgets.
- Import backup restores a JSON snapshot to this device. Keep a copy somewhere safe, e.g. Google Drive.
- Browser/site-data clearing can erase local data. Export backups regularly.

OPTIONAL FIREBASE CLOUD BACKUP SETUP
A Firebase project is required; cloud backup will not work until you configure it. The Firebase web config is app configuration, not a service-account secret. Never place a service-account private key in this app or repository.

1. Open https://console.firebase.google.com/ and create a project.
2. Add a Web app in Project Overview > Add app (</>). Copy the Firebase configuration object.
3. Open Build > Authentication > Get started > Sign-in method. Enable Email/Password and save.
4. Open Build > Firestore Database > Create database. Start in production mode.
5. Open Firestore > Rules. Replace the rules with the contents of firestore.rules in this package and Publish. These rules restrict the LifeOS backup document to the signed-in user's own UID. Do NOT use allow read, write: if true.
6. In LifeOS, open Review > Cloud backup & sync. Paste the Firebase config JSON and tap Save config & connect.
7. Create an account with an email/password, or sign in to the same account on another device.
8. Tap Back up to cloud now to upload a snapshot. To move to a new phone, open the same LifeOS URL, configure the same Firebase project, sign in with the same account, then tap Restore from cloud.
9. Optional: enable “Automatically upload saved changes while signed in”. This schedules an upload after LifeOS changes are saved. Keep JSON exports as an independent backup too.

DATA SAFETY
- A cloud restore REPLACES the local LifeOS data after confirmation. Export current data first if needed.
- Cloud restore does not merge records. Use one primary device at a time if automatic cloud backup is enabled, to avoid one device overwriting another device's newer snapshot.
- The cloud config is stored in browser localStorage. Passwords are not stored by LifeOS; Firebase Authentication handles credentials.
- Keep the Firebase project's Firestore Rules restricted as supplied. Cloud data is only as private as your Firebase rules and account security.
- If the site is installed before an update, the service worker cache version is bumped so it can fetch the new app files. If an old version persists, close the app and reload the website once while online.

RUN LOCALLY
Open index.html in a modern browser. Firebase modules and PWA features require HTTPS (GitHub Pages is HTTPS by default).
