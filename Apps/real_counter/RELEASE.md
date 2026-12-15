# Loopless — Google Play release checklist

What is ready is ticked. The open boxes need your Google account, your signing key or a
decision from you. Text to paste into the Play Console is in sections 5–8.

## 1. Decide before the first upload

- [x] **App id:** `com.abhi.reel_counter` (decided 14 Dec 2026; it can never change after
      the first upload, and it shows in the Play link).
- [ ] **Listing name.** "Loopless Day" (an iPhone app "LoopLess: Reduce Screen Time"
      exists). Search Play and the trademark register once more before paying for branding.
- [ ] **Contact email** shown on the Play listing and on the privacy page.

## 2. Backend (live at https://loopless.purnimas.in)

- [x] Accounts, sync, settings, friends, friend requests.
- [x] Pages Play asks for: `/privacy`, `/terms`, `/delete-account` (`backend/src/routes/legal.js`).
- [x] **Push the backend** (`backend/` is its own repo, `reel-counter-backend`). Hostinger
      deploys on push. Done 14 Dec 2026, pages checked live.
- [ ] Support email is `info@purnimas.com` (the default in `backend/src/config.js`; also the
      contact email for the Play listing). **Push the backend once more** so the pages show it.
      `DEVELOPER_NAME` in hPanel is optional (adds a name before the email).
- [ ] Check `https://loopless.purnimas.in/privacy` and `/delete-account` open.

## 3. Signing key (once)

```sh
keytool -genkey -v -keystore ~/loopless-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

Then create `mobile/android/key.properties` (git-ignored):

```
storeFile=/Users/<you>/loopless-upload.jks
storePassword=…
keyAlias=upload
keyPassword=…
```

- [x] Done 14 Dec 2026: keystore `~/loopless-upload.jks` (alias `upload`, valid to 2054),
      random password stored only in `mobile/android/key.properties`. Certificate SHA-256
      `04:35:80:23:82:45:DB:EA:…:6A:59:03:6B`. The signed bundle was built and verified.

**Back up the keystore file and its password.** With Play App Signing a lost upload key
can be reset by Google, but it takes days.

## 4. Build

```sh
cd mobile
flutter build appbundle --flavor play --release
# -> build/app/outputs/bundle/playRelease/app-play-release.aab
```

- [x] The `play` flavor builds in release mode (checked 14 Dec 2026, version 1.0.0 (1),
      target SDK 36). Permissions in it: Internet, usage access, notifications, Do Not
      Disturb access, boot completed. No `WRITE_SECURE_SETTINGS`, no foreground service.
- [ ] Not yet run on a phone as a **release** build. Before uploading, install
      `flutter build apk --flavor play --release` on a phone and go through: first-run
      flow with sound, counting in Instagram and YouTube Shorts, a lock, sign in, widget.
- For every later upload raise the number after `+` in `mobile/pubspec.yaml` (`version: 1.0.1+2`).

## 5. Play Console: create the app

Developer account: https://play.google.com/console (one-time US$25).

- [ ] Create app → name **Loopless Day**, language English, **App**, **Free**.
- [ ] **A personal account created after 13 Nov 2023 must first run a closed test with at
      least 12 testers opted in for 14 days in a row**, then apply for production access.
      Plan about three weeks. An organization account is exempt.

### Store listing

**Short description** (80 characters max):

> Count the reels you watch. Set a daily limit. Lock them when you reach it.

**Full description:**

> Loopless counts every reel and short you watch, and helps you stop at the number you choose.
>
> • SEE YOUR NUMBER — a small counter sits on top of Instagram Reels, YouTube Shorts, Facebook, Snapchat and other short-video apps and goes up by one with every swipe.
> • SET A DAILY LIMIT — pick how many reels a day feels right. A face on the counter turns sad as you get close, and cries when you go over.
> • LOCK REELS — at your limit, at night, on a schedule you set, or for the next 30 minutes. Only reels are locked; the rest of the app keeps working.
> • FOCUS — silence notifications for a set time, calls still come through.
> • PROGRESS — reels per hour and per day, time spent, your top apps, and a streak for days within your limit.
> • PHONE USE — how often you unlocked your phone and how long you spent in each app.
> • HOME-SCREEN WIDGET — today's count and what is left.
> • SCROLL BATTLE — add friends and see who watched the fewest reels today.
>
> Free. No ads. Works without an account; an account only adds backup of your counts and settings, and Scroll Battle.
>
> ACCESSIBILITY SERVICE
> Loopless uses the Android Accessibility Service API to notice when you scroll to the next reel in the apps you choose, so it can count reels and time, and to show a lock screen over reels and leave them when you have locked them. It does not read your messages, passwords or anything you type, and nothing it sees is sent anywhere. The service is off until you agree in the app and switch it on in Android's settings.
>
> Loopless is not affiliated with Instagram, YouTube, Facebook, Snapchat or TikTok.

- [x] **Icon** 512×512: `branding/play-icon-512.png`
- [x] **Feature graphic** 1024×500: `branding/play-feature-1024x500.png`
- [ ] **Phone screenshots** (2–8, portrait): Today with a count, the counter over a reel,
      the lock screen, Progress, Blocks, the first-run "reels a year" screen.
- Category: **Health & Fitness** (or Productivity). Tags: digital wellbeing.

## 6. App content → Accessibility declaration

Loopless is **not** an accessibility tool (`isAccessibilityTool` stays unset), so Play
needs the declaration, the in-app disclosure (done: shown before every trip to the
accessibility settings, with "Agree" / "No thanks"), and a video.

**What the API is used for (paste):**

> Core feature: digital wellbeing. The app counts the short videos ("reels") a user watches and lets the user lock them.
> 1. Counting: the service listens for scroll events (TYPE_VIEW_SCROLLED) of the vertical video pager, and reads the YouTube Shorts progress bar, only in the short-video apps the user selected. From this it stores two numbers per app and day: reels watched and seconds spent.
> 2. Blocking: when the user has locked reels (a schedule, the daily limit, a focus session, or a manual lock they started), the service shows the app's own lock screen over the reels and performs the Back action to leave the reels page. This is a fixed rule the user configured; the app takes no other actions and makes no decisions on the user's behalf.
> The service does not read text content, messages or passwords, does not record the screen, and does not send what it observes off the device.

**Video (about 60 s, unlisted YouTube link):** open the app → the disclosure dialog →
"Agree" → Android's accessibility settings → switch on "Loopless counter" → open YouTube
Shorts, swipe three times, show the counter going up → back in Loopless tap "Lock reels" →
open Shorts again, show the lock screen.

- [ ] **Check the wording of the current policy** before submitting: it forbids using the
      API to "autonomously initiate, plan and execute actions". Blocks press Back by a fixed
      user-set rule, which is not that, but if a reviewer objects the fallback is the lock
      screen only, without the Back press.

## 7. App content → Data safety

Answers that match what the app does:

- Collects data: **Yes**. Encrypted in transit: **Yes**. Users can request deletion:
  **Yes**, link `https://loopless.purnimas.in/delete-account`.
- **Personal info → Email address, Name:** collected, not shared, for *Account management*;
  optional (only with an account).
- **App activity → App interactions** (daily reels and seconds per app) and
  **Other user-generated content** (settings): collected, not shared, for *App
  functionality*; optional.
- **Installed apps / app usage read through Usage access:** stays on the device, so it is
  not "collected".
- No location, contacts, messages, photos, audio, financial or health data. No ads, no
  analytics SDKs. Nothing is sold or shared with third parties.
- Privacy policy URL: `https://loopless.purnimas.in/privacy`.

## 8. App content → the rest

- **Account deletion:** in the app (Profile → Account → Delete account) and at
  `https://loopless.purnimas.in/delete-account`.
- **Ads:** none. **Target audience:** 13+ (not for children). **Content rating:** fill in
  the questionnaire; no violence, no user-to-user chat (friends only see a name and a number).
- **App access:** everything works without signing in. For Scroll Battle, create a test
  account and give its email and password to the reviewers in "App access".
- **Usage access (PACKAGE_USAGE_STATS)** and **Do Not Disturb access** are granted by the
  user in Settings; say what they are for if the console asks (phone-use numbers; Focus).

## 9. After approval

- [ ] Promote the tested build from closed testing to production.
- [ ] Put the Play link on `https://loopless.purnimas.in/`.
- [ ] Add crash reporting before a wide release (none in the app today).

## Sources

- Use of the AccessibilityService API: https://support.google.com/googleplay/android-developer/answer/10964491
- Permissions and APIs that access sensitive information: https://support.google.com/googleplay/android-developer/answer/16558241
- Testing requirement for new personal accounts: https://support.google.com/googleplay/android-developer/answer/14151465
- Account deletion requirement: https://support.google.com/googleplay/android-developer/answer/13327111
