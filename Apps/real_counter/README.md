# Loopless (was: Reel Counter, Ruko)

Counts reels / shorts and time spent in short-video apps (Instagram, YouTube Shorts,
Facebook, Snapchat, Moj, Josh, …). Taken out of Abhi Utility as its own app.

- [mobile/](mobile/) — the Android app (Flutter + a Kotlin accessibility service).
- [backend/](backend/) — accounts, reel-stats sync and the web dashboard (Node + Express + MySQL).

The name under the icon is **Loopless**; on the store use **Loopless Day** (an iPhone app
called "LoopLess: Reduce Screen Time" already exists, so the bare name is not free everywhere).
The package id and the code still say `reel_counter`. Logo: [branding/logo.svg](branding/logo.svg)
(the mascot inside the limit ring).

The app has five tabs and a Profile screen:

- **Today** — reels today inside a ring that fills towards your daily limit (default 90), streak, "Lock reels".
- **Focus** — for a chosen time no app's notifications come through, only calls and alarms; can be locked.
- **Blocks** — when reels are locked: Night, At my limit, N reels every few hours, your own schedules, Strict lock.
- **Battle** — you and your friends ranked by fewest reels of the day (needs an account).
- **Phone use** (on Today and Progress) — how many times the phone was unlocked, screen time, and the
  time in each app, read from Android's usage log after you allow usage access. Stays on the phone.
- **Progress** — reels per hour (Daily) or per day (Weekly), time spent, top apps, streak.
- **Profile** — account, home-screen widget, daily limit, counter size, counter face (when it turns sad and cries), apps counted, banking pause.

The first time the app is opened, a first-run flow runs once: a welcome, a few questions,
what the answers add up to per week and year, a daily limit (which also switches on the
"lock at my limit" block), and turning the counter on. The answers are
kept on the phone.

Everything is free; the app shows one small ad banner on the Battle and Progress tabs
(Google AdMob, test ids until your own are set: see mobile/lib/ads/ads.dart). Counting, blocks and the widget work without an account. Signing in
saves the daily counts and your settings (daily limit, blocks, counter look, apps counted)
to the backend: for the website, for Battle, and so that signing in on a new phone or after
a reinstall brings the settings and up to 90 days of history back.

What to do next: [PLAN.md](PLAN.md). Publishing on Google Play: [RELEASE.md](RELEASE.md).
