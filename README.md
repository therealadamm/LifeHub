# LifeHub

My journal, goals and projects on one line. An Android app for one person.

- Timeline: every journal entry, goal log and app release sits on one line, newest first. A goal that goes quiet branches off it.
- Journal: tap the mic, talk for a minute, and it gets tidied up. Typing and a picture work too. The Journal page shows every entry in full. There's a reminder each night and a home screen widget.
- Goals: a line map. Each category is a branch, the most important goal is its first stop, and up to three filled stops are in focus until the quarter ends.
- Projects: versions and changes are read from GitHub.

## Drifting and pruning

| | What it means | Who decides |
|---|---|---|
| Drifting | Nothing was logged for longer than the goal allows: 1 week, 2 weeks, 1 month (35 days) or never | The app |
| Planned | A day has been picked. If that day passes with nothing logged, it drifts again | Me |
| Pruned | Dropped on purpose, with a reason. The history stays and it can come back | Me, never the app |

A day ends at 4am, so writing at half past midnight still counts for the day before. Yesterday can be filled in one day late.

## Where the data lives

Not in this repo. Entries, goals and photos stay on the phone, and a copy goes to `Documents/LifeHub` after every change. That copy is not encrypted. The app talks to two places: GitHub (public project info) and, only if a Gemini key is added in Settings, Google for the tidy-up. Voice typing uses the phone's own speech service.

## Files

| File | What it does |
|---|---|
| `core.js` | The rules: days, streaks, drifting, the timeline, tidying, reading backup files |
| `store.js` | Saving, photos and backups |
| `phone.js` | Voice, lock, widget, reminders, GitHub, Gemini |
| `app.js`, `styles.css` | Screens |
| `native/` | Android code for voice, lock and the widget. `patch.mjs` adds it to the project Capacitor creates |
| `test.mjs` | Tests for `core.js`: `node test.mjs` |

Every push to `main` runs the tests, builds a signed `LifeHub.apk` and puts it in Releases. The build needs two repo secrets: `ANDROID_KEYSTORE_B64` and `ANDROID_KEYSTORE_PASSWORD`.
