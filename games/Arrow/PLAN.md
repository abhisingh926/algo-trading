# Arrow puzzle game: build plan

An original tap-to-escape arrow puzzle for Android and iPhone.
Flutter app in `mobile/`, Node.js backend in `backend/`.

> This is our own game in the arrow-puzzle genre. Gameplay ideas such as lives,
> hints and daily puzzles are common to the genre and fine to use. We do **not**
> copy another game's name, logo, art, colours, sounds, text or levels.
> Everything visual and audio is made fresh for this game.

## Status (2026-12-10)

Steps 1–11 are built and tested. Step 12 (publishing) needs your accounts and keys: see
[RELEASE.md](RELEASE.md). How to run everything: [README.md](README.md).

| Step | State |
|---|---|
| 1–3 Setup, core game, 1000-level generator | Done |
| 4 Level map + saved progress | Done |
| 5 Sound + vibration | Done: original synthesised sounds + music; vibration patterns; switches in Settings |
| 6 Hints + tutorial | Done: glowing safe arrow; 3 free hints; tutorial text on levels 1–3 |
| 7 Backend sync | Done: guest login, progress merge, level packs, daily puzzle + streak |
| 8 Subscription + shop | Code done (RevenueCat). Needs store products + keys |
| 9 Rewarded ads | Code done with Google **test** ads. Needs your AdMob ids |
| 10 Polish | Done: icon, launch colour, English + Hindi. Name still a working title |
| 11 Testing | 33 backend + 43 app tests |
| 12 Release | Waiting on accounts (Play, Apple, RevenueCat, AdMob), keystore, privacy policy |

Update (2026-12-10, after device testing): boards are now much bigger and denser (up to 34×45,
shaped outlines, pinch/button zoom), drawn as thin ink lines; a booster bar adds an eraser and a
spotlight next to the hint, each earnable with a rewarded ad. The size limits below are the
original plan.

Update (2026-12-10, economy + admin): coins (earned from levels, the daily puzzle, chests and ads;
spent on hints, spotlights and erasers), a server-side wallet synced with deltas, a daily login
streak (silver ×4, then gold), chests at levels 5/10 that also give coins, and an admin panel at
`/admin` (players, dashboard, gifts to one/random/all players, and live game settings). Players are
still anonymous guests; there is no Google/Apple sign-in yet. Chests are never sold, only earned. Chests always give coins (11 or more) and often a spotlight;
hints and erasers are rare. The streak row shows only on the day's first open.
Hint packs in the stores became coin packs: `coins_1000` and `coins_5000`.

Update (2026-12-12, smoothness): the board now paints in two layers (resting arrows cached, moving
ones on top, no widget rebuild per frame), arrows of one colour are stroked as one path, the slide
starts fast (160–450 ms) and the bump is shorter, and the pressed arrow lights up on finger-down.
Measured on the S24 at level 600: UI build per frame 4.4 ms → 0.9 ms, frames over the 120 Hz
budget 85% → about 10%. `lib/perf.dart` logs frame times in profile builds.

Choices made while building: Redis was dropped (not needed yet); hint packs are granted on the
phone after a successful purchase; Premium = no ads, unlimited hints, +1 heart per level.

---

## 1. How the game works

- The board is a grid. Each **arrow** is a line that covers one or more cells
  and can bend. Its **head** points up, down, left or right.
- When you tap an arrow, it slides out the way its head points.
  - If the path to the edge is clear, the arrow leaves the board.
  - If another arrow is in the way, it bumps back, the phone vibrates, and you **lose a life**.
- A level is won when the board is empty. It is lost when lives run out.
- There is no timer, so you can play at your own pace.

---

## 2. Feature list

| Area | Version 1 | Later |
|---|---|---|
| Levels | 1000 levels, gradual difficulty with regular spikes | Monthly event levels |
| Lives | 3 per level (fewer on "hard" levels) | |
| Hints | Highlights one arrow that can safely leave | "Undo last mistake" booster |
| Daily puzzle | One per day, with a streak counter | Monthly trophies |
| Sound | Tap, slide, bump, win, lose, button sounds; music on/off | More music tracks |
| Vibration | Light tap, strong bump, success pattern on win; on/off switch | |
| Subscription | Premium: no ads, unlimited hints, extra life per level | Yearly plan, free trial |
| One-time purchases | Hint packs | |
| Ads | Rewarded ad: a booster, or a continue (1, then 2, then 3 ads; then Premium) | Interstitials, limited |
| Chests | Silver every 5th level (1 booster), gold every 10th (3), first clear only | "Double it with an ad" |
| Account | Guest (device ID), progress synced to server | Google / Apple sign-in |
| Settings | Sound, music, vibration, language, restore purchases | Dark theme |

---

## 3. Making 1000 levels that get harder

### 3.1 Generating levels (backend script, run once)

Each level is generated **backwards**, so it is always solvable:

1. Start with an empty grid.
2. Add arrows one at a time. Each new arrow must have a clear path out,
   counting only the arrows already on the board.
3. Removing them in reverse order always works, so every level has a solution.
   No impossible levels can be created.
4. A **solver** then checks the level and measures how hard it is.

### 3.2 What makes a level harder

| Measure | Easy | Hard |
|---|---|---|
| Grid size | 4×4 | 12×18 |
| Number of arrows | 3–6 | 40–60 |
| Arrow length and bends | Short, straight | Long, many bends |
| **Chain depth**: arrows that must leave before this one can | 1–2 | 15+ |
| **Free choices**: arrows that can leave at each step | Many | Only 1–2 |
| **Traps**: arrows that look free but are blocked | None | Many |
| Lives | 3 | 2 |

The solver combines these into one **difficulty score** for each level.

### 3.3 The difficulty curve (sawtooth)

Difficulty doesn't go straight up. It rises in waves, so players get a
breather after each hard level:

```
difficulty
   ^            /|      /|
   |      /|   / |     / |
   | /|  / |  /  |    /  |  ...
   |/ | /  | /   |   /   |
   +------------------------> level
     every 10th level = "hard", the one after it = easy breather
```

| Levels | Grid (w×h) | What's new |
|---|---|---|
| 1–10 | 4×4 – 5×5 | Tutorial: tap, blocked, lives, hint |
| 11–50 | 5×5 – 6×8 | Longer arrows |
| 51–150 | 6×8 – 8×10 | Bent arrows, deeper chains |
| 151–400 | 8×10 – 9×13 | Traps, fewer free choices |
| 401–700 | 9×13 – 11×15 | Big boards, 2 lives on hard levels |
| 701–1000 | 11×15 – 12×18 | Expert: very deep chains |

Boards are capped at 12 columns so cells stay tappable on a phone; they grow taller
instead (portrait). Settings live in `backend/src/game/curve.ts`.

**Pipeline (built in step 3):** `npm run levels:build` in `backend/` generates 5
candidates per level (5,000 in all, ~25 s), checks each is valid and solvable, scores it,
and keeps the one that fits the curve. Output: `data/levels/pack-001…010.json` and
`report.csv`; pack 1 is copied into the app automatically.

### 3.4 How levels reach the phone

- Levels 1–100 are **bundled inside the app**, so they work offline from the first launch.
- Later levels download in packs of 100 from the backend and are cached on the phone.
- New levels can be added later without an app update.

---

## 4. Tech choices

### mobile/ (Flutter, Android + iOS)

| Need | Choice | Why |
|---|---|---|
| Board drawing and animation | `CustomPainter` + Flutter animations | Lightweight; a game engine isn't needed |
| State | `riverpod` | Simple, testable |
| Local save | `shared_preferences` + `hive` (level cache) | Offline progress |
| Sound | `flutter_soloud` (or `audioplayers`) | Low-latency sound effects |
| Vibration | Flutter's built-in `HapticFeedback` + `haptic_feedback` package | Same feel on iOS and Android |
| Subscriptions / purchases | **RevenueCat** (`purchases_flutter`) | Handles both stores and receipt checks; free to start |
| Ads | `google_mobile_ads` (rewarded) | |
| Network | `dio` | |
| Analytics / crashes | Firebase Analytics + Crashlytics | Shows which levels players quit on |

### backend/ (Node.js)

| Need | Choice |
|---|---|
| Server | Express + TypeScript |
| Database | MySQL (Docker, like other projects on this Mac) |
| Cache | Redis (daily puzzle, leaderboards later) |
| Level generator + solver | TypeScript scripts in `backend/tools/` |
| Purchases | RevenueCat webhook → saves premium status per player |

**API (version 1)**

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/guest` | Create a guest player from the device ID, return a token |
| GET | `/levels/pack/:n` | Download levels 100·n+1 to 100·(n+1) |
| GET | `/daily` | Today's daily puzzle |
| GET/PUT | `/progress` | Load / save level reached, stars, hints, streak |
| POST | `/webhooks/revenuecat` | Subscription started / renewed / cancelled |
| GET | `/me` | Player profile + premium status |

---

## 5. Folder layout

```
games/Arrow/
├── PLAN.md
├── backend/
│   ├── src/            routes, services, db
│   ├── tools/          level generator, solver, difficulty scorer
│   ├── data/levels/    generated level packs (JSON)
│   └── tests/
└── mobile/
    ├── lib/
    │   ├── game/       board model, rules, painter, animations
    │   ├── screens/    home, level map, game, win/lose, shop, settings
    │   ├── services/   audio, haptics, purchases, ads, api, storage
    │   └── main.dart
    ├── assets/         sounds, music, fonts, levels 1–100
    └── test/
```

---

## 6. Step-by-step build order

Each step ends with something you can try on the S24.

| Step | Work | Done when |
|---|---|---|
| **1. Setup** | Create `backend/` and `mobile/`; Docker MySQL; app runs on phone | Blank app opens on the S24 |
| **2. Core game** | Board model, tap rules, slide/bump animation, lives, win/lose | A hand-made level can be played |
| **3. Level generator** | Backward generator, solver, difficulty score, sawtooth selection | 1000 solvable levels exported, curve checked on a chart |
| **4. Progress + level map** | Level map screen, unlock next level, local save, bundled levels 1–100 | Can play 1 → 100 offline |
| **5. Sound + vibration** | Sound effects, music, haptic patterns, settings switches | Every action has sound and feel; switches work |
| **6. Hints** | Hint button highlights a safe arrow; hint count; tutorial levels 1–10 | Hint always points to a correct move |
| **7. Backend sync** | Guest login, progress API, level pack download, daily puzzle | Reinstall the app → progress comes back |
| **8. Subscription + shop** | RevenueCat setup, premium screen, hint packs, restore purchases, webhook | Test purchase works in Play sandbox |
| **9. Ads (free users)** | Rewarded ad for a hint or life; none for premium | Ad shows in test mode only |
| **10. Polish** | App icon, splash, original art and sounds, onboarding, 2–3 languages | Feels finished |
| **11. Testing** | Unit tests (rules, solver), playtest levels, low-end phone check | No crashes; levels feel fair |
| **12. Release** | Play Console internal test → closed test → production; then iOS via TestFlight | Live on stores |

### Needed from you (before steps 8 and 12)

- **Google Play Console** account ($25 one time).
- **Apple Developer** account ($99/year). iOS builds also need Xcode on this Mac.
- A **RevenueCat** account (free to start; check their current pricing).
- **Game name** and decision on **subscription price** (e.g. weekly / monthly / yearly).
- A privacy policy URL (required by both stores, since ads and purchases are used).

---

## 7. Risks and how we handle them

| Risk | Handling |
|---|---|
| Levels too easy or unfair | Solver scores + playtesting + analytics on where players quit |
| Looking like a copy of another game | Original name, art, colours, sounds and level set |
| Purchase bugs | RevenueCat + sandbox testing + restore purchases button |
| Big level files | Packs of 100, compact JSON, cached on the phone |
| Store rejection | Clear subscription terms on the paywall, privacy policy, restore button |
