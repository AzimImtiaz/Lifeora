# How the app starts

Measured on 28 December 2026 with the finished app in Chrome at phone size, the processor slowed down four times, 600 ms for every round trip to the server, and the demo account. The app's own files are on the device, as in the Android app. Times are the middle of three starts.

| Situation | First card before | First card now | All cards before | All cards now |
|---|---|---|---|---|
| Fast connection (40 ms) | 0.7 s | 0.3 s | 0.7 s | 0.6 s |
| Slow connection | 3.0 s | 0.2 s | 3.0 s | 1.6 s |
| Slow connection, opened again after an hour | 4.1 s | 0.3 s | 4.2 s | 2.8 s |
| The sign-in refresh gets no answer | never | 0.2 s | never | when it is back |
| The settings get no answer | never | 0.2 s | never | the cards that need them wait, the others load |

"Now" is a repeat visit. On the very first visit nothing is remembered yet, so the first cards need about two round trips.

## What was wrong

1. A sign-in is valid for an hour. After that the app waited for the server to renew it before it drew anything, and that request had no time limit. On a bad connection it could wait for ever.
2. The whole Dashboard waited for one small request (currency and first day of the week) before it asked for anything else.
3. "Today" waited for all eight modules.
4. The settings were asked for three times and the week of food twice.
5. Nothing was remembered, so each visit started from an empty page.

## What happens now

- The app opens as the person this device already knows (`src/auth/client.ts`). This only decides which page is drawn. Every entry still comes from the server, which checks the sign-in itself. If the server has ended the sign-in, the sign-in page follows.
- Every card starts at once and loads, fails and is tried again on its own.
- A request ends after 15 seconds (`src/lib/steadyFetch.ts`). Reads are asked again once. Saves are never repeated by themselves, because the first one may have arrived. What failed is loaded again when the connection is back.
- What was loaded before is shown first, with a line at the top while newer entries are checked (`src/lib/saved.ts`).

## What stays on the device

Until the next visit, for at most seven days: the due tasks, today's study plan and totals, the list of trackers, the currency and the first day of the week. **Money, tuition, fitness and food are kept only while the app is open.** This is about the quick lists; the encrypted copy of the Android app is described in [offline.md](offline.md). Signing out, or signing in as somebody else, removes everything.
