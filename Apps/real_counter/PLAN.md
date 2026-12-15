# Loopless (Reel Counter) — improvement plan

Written 14 Dec 2026. Order = what to do first. Sources are at the bottom.

## Where the app is now

Done and tested: Today (limit ring, streak, Lock reels), Focus, Blocks, Battle, Progress,
Profile, home-screen widget, account + sync, web dashboard, animations throughout, the
name Loopless with its launcher icon and splash screen.

Not yet seen working on a real phone: the lock screen stopping a reel, the widget, the
limit notification (these need the accessibility service switched on, step 1), and
**focus mode** (see below).

## Focus mode (added 14 Dec 2026)

Focus tab: pick 15 min to 3 h, optionally "Lock this session" and "Lock reels too".
It is Android's Do Not Disturb with a calls-and-alarms-only policy (`Focus.kt`); the user
allows "Do Not Disturb access" once. The user's own DND settings are put back at the end.

Check on a phone before trusting it:
- A WhatsApp message during focus: no sound, no pop-up, no status-bar icon; it is in the
  shade afterwards. A phone call rings.
- The session ends by itself (alarm; can be a few minutes late when the phone sleeps), and
  after a restart.
- Locked session, then Do Not Disturb switched off from quick settings: it should come
  back on. This only works while the reel counter (accessibility service) is on, and on
  Android 15+ the system may not let an app switch its mode back on after the user
  switched it off. The lock that is certain is the in-app one: no "End focus" button.
- Samsung: One UI shows the session under Modes and Routines as a mode named Loopless.

Not done, worth adding next:
- WhatsApp / Telegram *calls* are notifications, not phone calls: they stay silent. Letting
  them through needs notification access (a listener), a bigger permission.
- "Only starred contacts can call", scheduled focus (work hours), a focus streak in
  Progress, a quick-settings tile and a home-screen shortcut to start 25 minutes.
- An emergency exit for a locked session (e.g. hold a button for 60 seconds), so nobody
  uninstalls the app to get out.

## 1. Before anyone else uses it (this week)

| What | Why |
| --- | --- |
| Turn the counter on, use Instagram / YouTube Shorts for a day | The only way to check counting, the lock screen and the widget for real |
| Deploy the backend (Hostinger, like Brain Arrow) and build the app with `--dart-define=API_URL=https://…` | Battle and sync only work over USB today |
| Privacy policy page on the website | Google Play requires it for an accessibility app |
| Release signing key (`android/key.properties`) | Release builds fall back to the debug key |

## 2. Features worth adding, best evidence first

1. **Pause before reels** (new block type). Instead of locking, show a 10-second breathing
   screen with two buttons: "I don't need this" and "Continue". The PNAS study of the app
   one sec found people closed the app 36% of the time when offered this, and opened it 37%
   less after six weeks. The option to back out did most of the work; a text message alone
   did nothing. Our lock screen already has the plumbing: this is a softer mode of it.
2. **Forgiving streaks.** Research on streaks says a missed day barely affects the habit, but
   feeling "I failed" makes people quit. Add one automatic "rest day" per week that keeps
   the streak, never notify about a broken streak, and show the month as a calendar of
   kept days (the pattern), not only the number.
3. **Friend who never synced should not win Battle.** Today 0 reels ranks first even if the
   friend has the counter off. Rank only friends who synced that day; show the rest as
   "no data".
4. **Weekly summary notification** (Monday morning): reels and time vs the week before.
   Calm wording, no guilt.
5. **Forgot password.** Needs an email service on the backend (e.g. Hostinger SMTP).
   "Change password" exists in the API but has no screen yet.
6. **Hindi.** The audience overlaps with Purnima Vatika; the text is all in a few Dart files.
7. **Battle on the website**, and a share card ("I kept my limit 7 days") for WhatsApp.

## 3. Design

Done now: dark hero card with a glowing gradient ring, a mascot that blinks and bobs,
numbers that count up, bars that grow, tabs and screens that fade, a lock screen that
fades in. Everything stands still when the phone's "Remove animations" setting is on.

Next:
- Onboarding: three screens (what it counts, pick a limit, turn it on) instead of the card.
- A small celebration when a day ends within the limit (the mascot, not confetti).
- Mascot moods on the lock screen and in the widget.
- Keep it calm: wellbeing-app guidance is to reduce strain, not add engagement tricks.
  No red warning cards, no countdown timers, no "you'll lose your streak!" copy.

## 4. Google Play risks to settle before publishing

- The app must show its own disclosure and get consent before the accessibility settings
  (done), and the Play Console declaration needs a short video of that flow.
- **Check this one:** Play's 2026 update prohibits accessibility use that lets an app
  "autonomously initiate, plan, and execute actions". Blocks press Back for the user.
  That is a fixed, user-configured reaction, not an agent, but read the current policy
  text and, if in doubt, ship the `play` flavor with the lock screen only (no Back press).
- The `play` flavor already leaves out the banking auto-resume permissions.
- Focus mode uses `ACCESS_NOTIFICATION_POLICY` (Do Not Disturb access). Play has no
  declaration form for it; say in the listing and the privacy policy what it is used for.
- The name: Loopless is free on Google Play, but "LoopLess: Reduce Screen Time" exists on the iPhone App Store. Publish as "Loopless Day" and check trademarks before spending on branding.
  Search Play itself and the trademark register before publishing. Close in sound to Roku.

## Ads (added 15 Dec 2026)

One 320x50 AdMob banner above the tab bar on Battle and Progress (`lib/ads/ads.dart`).
It runs on Google's test ids. Before publishing:
- Create the app in AdMob; put the app id in `android/gradle.properties`
  (`admobAppId=ca-app-pub-…~…`) and build with `--dart-define=AD_BANNER_ID=ca-app-pub-…/…`.
- In AdMob → Privacy & messaging, create the European consent message (the app already
  asks for it at start).
- Play Console: tick "Contains ads"; Data safety: advertising id and device identifiers,
  shared with Google for advertising. Say the same in the privacy policy.
- Never put an ad on the lock screen, the floating counter or the widget (Play's
  disruptive-ads policy), and no "watch an ad to unlock reels".

## 5. Quality

- 35 automated app tests (every screen at two phone sizes, three data states), 12 Kotlin
  tests and 19 backend tests run without a phone. `test/account_live_test.dart` runs the
  whole account flow, including settings and history restore, against a running backend.
- Known gaps from the 14 Dec 2026 review, not fixed:
  - Two phones on one account overwrite each other's day (the last one to sync wins), and
    settings follow the phone that synced last.
  - Friend codes cannot be changed (a friend request has to be accepted, so a leaked code only lets people ask).
  - The streak stops at 90 because the phone keeps 90 days.
  - A restored day has totals but no reels-per-hour chart (hours are not saved to the account).
  - `.env.example` ships with `NODE_ENV=development`, which skips the check on `JWT_SECRET`:
    set `NODE_ENV=production` on the server.
- Missing: tests for reel detection and the lock rules in Kotlin. Reel detection depends on
  Instagram's and YouTube's screens, which change: re-check after their big updates.
- Add crash reporting before a public release.

## Sources

- [Directing smartphone use through the self-nudge app one sec (PNAS)](https://pmc.ncbi.nlm.nih.gov/articles/PMC9974409)
- [Designing a streak system: the UX and psychology of streaks (Smashing Magazine)](https://smashingmagazine.com/2026/02/designing-streak-system-ux-psychology/)
- [Streaks are about losing: a study of 859 streak designs (Mobbin)](https://mobbin.com/blog/streaks-are-about-losing-a-study-of-859-streak-designs)
- [Consumer streaks are motivating; the key is keeping them alive (INSEAD)](https://knowledge.insead.edu/marketing/consumer-streaks-are-motivating-key-keeping-them-alive)
- [Designing for distressed users (Smashing Magazine)](https://smashingmagazine.com/2026/07/designing-distressed-users-mental-health-apps-ui/)
- [4 UX principles that put people first (Google Play)](https://medium.com/googleplaydev/4-ux-principles-that-put-people-first-b0eb899d9668)
- [Use of the AccessibilityService API (Google Play help)](https://support.google.com/googleplay/android-developer/answer/10964491)
- [Custom implicit animations with TweenAnimationBuilder (Flutter)](https://flutter.dev/blog/custom-implicit-animations-in-flutter-with-tweenanimationbuilder)
