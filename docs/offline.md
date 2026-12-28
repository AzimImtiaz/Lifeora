# Without a connection

The Android app keeps a copy of the account. While the server cannot be reached, the app answers its own requests from a real PostgreSQL database on the phone (PGlite, Apache License 2.0), made from the same migrations as the server's. So all rules, reports and calculations are the same, and no page needed its own offline version. The server's database did not have to change.

## The parts (`web/src/offline/`)

| File | What it does |
|---|---|
| `offline.ts` | Stands between the app and the network. Decides who answers: the server or this device |
| `engine.ts`, `worker.ts` | The database, in its own thread. Runs only while there is no connection |
| `postgrest.ts` | Understands the requests of the Supabase library. The tests use the same file |
| `kept.ts`, `store.ts` | The encrypted copy and the changes that wait |
| `sync.ts` | Sends changes, compares versions, reads the copy |
| `scripts/offline-database.ts` | Makes the empty database at every build where a migration changed |

## The copy

- All tables are read about four seconds after the start, if the last copy is older than ten minutes. After a change, only the tables it touches are read again.
- Photos and files are included, newest first, up to 200 MB.
- It is encrypted with a key that the phone lets LIFEORA use but not read out. Somebody who can open LIFEORA on the unlocked phone can see it; the app lock is for that.
- Signing out removes it. Changes that were not sent stay, encrypted, until the same person signs in again.
- Something added on another device, or in the last seconds before the connection was lost, may be missing until the next connection.

## Sending changes

1. A change is written to the phone's storage before the page says that it is saved. If the phone is full, the page says so.
2. Changes are sent in the order they were made, each on its own. Every step can be repeated, so a lost answer or a closed app leaves nothing out and nothing twice.
3. What the database adds by itself, such as the income of a tuition payment, is not sent. The server adds it.
4. Before changing or deleting, the account's version is compared. Different parts are joined. If the same part was changed, or something was deleted on one side and changed on the other, nothing is overwritten: the person decides on the page "Without a connection".
5. A file is deleted last, and only if no entry in the account still shows it.

One case is left to the person: if the connection breaks exactly while a workout, study time or exam is being saved to the server, the app cannot know whether it arrived. It shows an error instead of saving it a second time by itself.

## Tested

`tests/db/offline.test.ts` and `offline-pages.test.tsx` use the real rules on both sides. In Chrome, with the finished app, a processor slowed down four times and the server blocked, the app was opened again, used, closed and connected again. On a phone, it has to be checked by hand.
