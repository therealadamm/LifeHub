<p align="center"><img src="icon.png" width="88" alt="LifeHub app icon"></p>

<h1 align="center">LifeHub</h1>

<p align="center">My journal, goals and projects on one line. An Android app for one person.</p>

<p align="center">
  <img src="screenshots/timeline.png" width="170" alt="Timeline with journal entries, a release and a goal branching off">
  <img src="screenshots/goals.png" width="170" alt="Goals drawn as a line map by category">
  <img src="screenshots/wheel.png" width="170" alt="A wheel with six parts of life scored out of 5, compared with last month">
  <img src="screenshots/year.png" width="170" alt="The year as dots, one for each day">
  <img src="screenshots/projects.png" width="170" alt="Project list with versions and recent changes">
</p>

<p align="center"><sub>Everything in these screenshots is made up.</sub></p>

## What it does

- The timeline puts every journal entry, goal log and app release on one line, newest first. A goal that goes quiet branches off it.
- For the journal, I tap the mic, talk for a minute, and it gets tidied up. Typing and adding a picture work too. There's a nightly reminder and a home screen widget.
- Goals are a line map. Each category is a branch, the most important goal is its first stop, and up to three can be in focus until the quarter ends.
- The wheel sits next to the map in Goals. Once a month, seven quick questions ask how close each part of life is to where I want it. It shows what moved since last time, and a low part can become a goal in focus.
- Projects reads versions and recent changes from GitHub.

A day ends at 4am, so writing at half past midnight still counts for the day before. An entry is for today by default. If yesterday is still empty, a **Today / Yesterday** switch at the top of the journal saves it there instead.

### The monthly check-in

A card shows up on the timeline from the 1st and goes away after a week. I can also start from **Goals > Wheel** on any day.

- Six questions match the goal categories, plus one about joy. Each answer is one tap, from "Nowhere near" (1) to "Right where I want it" (5).
- Any question can be skipped. A skipped part is a gap in the wheel and never counts as the lowest.
- If I stop halfway, the answers wait until the month ends. They become a check-in only when I save.
- There is one check-in a month. Doing it again replaces that month, after telling me.
- The cream line is the check-in before this one, drawn only where something changed. Red marks the lowest part.

The idea comes from the wheel of life exercise, in the version Ali Abdaal uses.

### Drifting and pruning

| | What it means | Who decides |
|---|---|---|
| Drifting | Nothing was logged for longer than the goal allows: 1 week, 2 weeks, 1 month (35 days) or never | The app |
| Planned | A day has been picked. If that day passes with nothing logged, it drifts again | Me |
| Pruned | Dropped on purpose, with a reason. The history stays and it can come back | Me, never the app |

## Where the data lives

Entries, goals, check-ins and photos stay on the phone and never go into this repo. A copy goes to `Documents/LifeHub` after every change, and that copy is not encrypted. The app talks to GitHub for public project info and, only if you add a Gemini key in Settings, to Google for the tidy-up. Voice typing uses the phone's own speech service.

## Make your own copy

You need a free GitHub account. Don't install the APK from my Releases page if you plan to build your own: the two are signed with different keys, so yours won't install over mine.

### 1. Fork it

Tap **Fork** at the top of this page. Then open the **Actions** tab in your fork and turn workflows on.

On an iPhone, skip the APK steps. Go to **Settings > Pages**, deploy from the `main` branch and the `/ (root)` folder, then open `https://<your-username>.github.io/LifeHub/` in Safari and add it to your home screen. The reminders, the widget and the fingerprint lock are Android only, and voice depends on the browser. Your data stays in that browser, so send yourself a backup from Settings now and then.

### 2. Make a signing key (Android)

Android only updates an app when the new version is signed with the same key, so you make one key and keep it. On a computer with Java, or in a GitHub Codespace, run:

```bash
keytool -genkeypair -keystore release.jks -alias app -keyalg RSA -keysize 2048 -validity 10000 -storetype PKCS12
base64 < release.jks
```

It asks you to pick a password. Don't use spaces in it. The second command prints a long block of text.

### 3. Add two secrets

In your fork, go to **Settings > Secrets and variables > Actions > New repository secret** and add:

| Name | Value |
|---|---|
| `ANDROID_KEYSTORE_B64` | The long block of text |
| `ANDROID_KEYSTORE_PASSWORD` | The password you picked |

Keep `release.jks` and the password somewhere safe and out of the repo. If you lose them, you can't update the app without uninstalling it, and that deletes its data.

### 4. Build and install

Go to **Actions > Android APK > Run workflow**. When it finishes, `LifeHub.apk` is under **Releases** in your fork. Open that page on your phone and install it. After this, every push to `main` builds a new version.

### 5. Make it yours

| To change | Edit |
|---|---|
| The GitHub account that Projects reads | `OWNER` in `phone.js` |
| The starting project list | `EMPTY` in `core.js`, or edit projects inside the app |
| Goal categories | `AREAS` in `core.js`, and their check-in questions in `ASK` |
| The date the line starts | `LINE_START` in `core.js`. The tests and a few labels assume 2027, so run `node test.mjs` after |


## Files

| File | What it does |
|---|---|
| `core.js` | The rules: days, streaks, drifting, check-ins, the timeline, tidying, reading backup files |
| `store.js` | Saving, photos and backups |
| `phone.js` | Voice, lock, widget, reminders, GitHub, Gemini |
| `app.js`, `styles.css` | Screens |
| `native/` | Android code for voice, lock and the widget. `patch.mjs` adds it to the project Capacitor creates |
| `test.mjs` | Tests for `core.js`: `node test.mjs` |
