<p align="center"><img src="icon.png" width="88" alt="LifeHub app icon"></p>

<h1 align="center">LifeHub</h1>

<p align="center">My journal, goals, friends and good memories on one line. An Android app for one person.</p>

<p align="center">
  <img src="screenshots/lock.png" width="170" alt="Lock screen drawn as a handheld pad with a thumbprint plate">
  <img src="screenshots/door.png" width="170" alt="A doorway of amber light standing in smoke above the pad">
  <img src="screenshots/timeline.png" width="170" alt="Goals as glowing threads running left to right, with one branching off in red">
  <img src="screenshots/goals.png" width="170" alt="Goals in colour blocks: daily, weekly, monthly and anytime">
  <img src="screenshots/movies.png" width="170" alt="An old monitor playing a movie from a shelf of tapes">
  <img src="screenshots/wheel.png" width="170" alt="A wheel with six parts of life scored out of 5, compared with last month">
  <img src="screenshots/people.png" width="170" alt="Friends circling around me, further out the longer it has been since we met">
  <img src="screenshots/blessings.png" width="170" alt="A 3D tree of light with one thread for each blessing">
  <img src="screenshots/year.png" width="170" alt="The year as dots, one for each day">
  <img src="screenshots/projects.png" width="170" alt="Projects as manila folders in a drawer, each with a status stamp">
</p>

<p align="center"><sub>Everything in these screenshots is made up.</sub></p>

## What it does

- The timeline runs left to right. Every goal is a few glowing threads in one bundle, and a goal I neglect turns red and branches off. Sliding sideways moves through the days, with that day's journal underneath.
- For the journal, I tap the mic, talk for a minute, and it gets tidied up. Typing and adding a picture work too. There's a nightly reminder and a home screen widget.
- Goals are daily, weekly, monthly or anytime, and the **Log** is where I tick them. The **Map** shows them by category, with the most important first and up to three in focus until the quarter ends.
- The wheel sits next to the map in Goals. Once a month, seven quick questions ask how close each part of life is to where I want it. It shows what moved since last time, and a low part can become a goal in focus.
- People puts me in the middle with friends slowly circling me. The longer since we last met, the further out they drift. Each one can have a photo.
- Blessings keeps the good things that happened. Each one is a thread in a 3D tree, and newer years reach further out. Tapping the tree opens it full screen to spin, tilt and zoom, and tapping a light shows that blessing.
- The lock screen is a wide handheld pad with a thumbprint on the right of its screen. The right thumb lights a spark that stretches into a glowing doorway. I walk through it into the app, and it shuts behind me, back down to a spark. Tapping skips the walk. It's off until I turn on **Settings > Lock with fingerprint**, and the phone's PIN works too.
- Movies keeps every film I watch as a tape. Tapping one slides it into an old monitor, which plays the poster, my rating and my one line about it.
- Projects is a drawer of case files, opened from **Settings > Projects**. It reads the version and recent changes from GitHub.

A day ends at 4am, so writing at half past midnight still counts for the day before. An entry is for today by default. If yesterday is still empty, a **Today / Yesterday** switch at the top of the journal saves it there instead.

### The monthly check-in

A card shows up on the timeline from the 1st and goes away after a week. I can also start from **Goals > Wheel** on any day.

- Six questions match the goal categories, plus one about joy. Each answer is one tap, from "Nowhere near" (1) to "Right where I want it" (5).
- Any question can be skipped. A skipped part is a gap in the wheel and never counts as the lowest.
- If I stop halfway, the answers wait until the month ends. They become a check-in only when I save.
- There is one check-in a month. Doing it again replaces that month, after telling me.
- The cream line is the check-in before this one, drawn only where something changed. Red marks the lowest part.

The idea comes from the wheel of life exercise, in the version Ali Abdaal uses.

### People and meetup suggestions

- Logging a meetup starts with just the friend I tapped. I can add others, and pick today, yesterday or any earlier day.
- A friend is either nearby or far away. The app never suggests meeting someone who is far away.
- For nearby friends, it waits until the gap is longer than usual. "Usual" comes from past meetups once there are three of them, and is about two months before that.
- There's one suggestion a week at most. It leaves the timeline after three days, or when I tap **Plan it** or **Not now**. Not now leaves that friend alone for a month.
- If there's a goal about outings with friends, a meetup can be logged there too.

### Blessings

I write or say them myself. There's a switch, off by default, that offers one line from a journal entry after I save it. That check looks for words like "laughed" or "grateful" on the phone, and nothing is added until I tap **Keep it**. One blessing shows on the timeline every Sunday.

### Getting around

Swipe left or right anywhere on a page to open the tab next to it, or tap the tab. A sideways drag on the blessings tree still turns the tree, and the rows of months and years still scroll.

### Motion

The timeline glows and moves, more so when goals have branched off. Friends circle, the tree turns, the files flick into place, tapes fly into the monitor and the lock opens a door. It pauses when the app is in the background. **Settings > Gentle motion** turns it off, and it stays off when the phone is set to remove animations. The drawing code is in `monitor.js` and `motion.js`, with no 3D library.

### How often

A goal branches off when a whole turn goes by with nothing logged.

| | Branches off after |
|---|---|
| Daily | Three missed days in a row |
| Weekly | A whole Monday to Sunday with none |
| Monthly | A whole calendar month with none |
| Anytime | Never |

Weekly and monthly goals can have a number of times to aim for. Doing fewer keeps the goal on the line, and doing more counts as extra. Daily goals ask on the timeline every day, the others only when time is running out.

### Drifting and pruning

| | What it means | Who decides |
|---|---|---|
| Drifting | A whole turn went by with nothing logged, so the goal branched off | The app |
| Planned | A day has been picked. If that day passes with nothing logged, it drifts again | Me |
| Pruned | Dropped on purpose, with a reason. The history stays and it can come back | Me, never the app |

## Where the data lives

Entries, goals, check-ins, friends, blessings, movies and photos stay on the phone and never go into this repo. A copy goes to `Documents/LifeHub` after every change, and that copy is not encrypted. The app talks to GitHub for public project info, to Wikipedia for movie posters (it sends the title I search for) and, only if you add a Gemini key in Settings, to Google for the tidy-up. Voice typing uses the phone's own speech service.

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
| `core.js` | The rules: days, streaks, drifting, check-ins, paragraphs, movies, tidying, reading backup files |
| `store.js` | Saving, photos and backups |
| `phone.js` | Voice, lock, widget, reminders, GitHub, Gemini |
| `app.js`, `styles.css` | Screens |
| `monitor.js` | Drawing the glowing timeline, and the static on the movie screen |
| `swipe.js` | Swiping between tabs |
| `native/` | Android code for voice, lock and the widget. `patch.mjs` adds it to the project Capacitor creates |
| `test.mjs` | Tests for `core.js` and the swipe: `node test.mjs` |
