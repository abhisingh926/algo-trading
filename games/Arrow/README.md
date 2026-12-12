# Brain Arrow

An original tap-to-escape arrow puzzle for Android and iPhone: 1000 levels that get harder, a daily
puzzle, coins and boosters, chests, a daily login reward, sound, vibration, Premium subscription,
coin packs, rewarded ads, and an admin panel.

```
games/Arrow/
├── PLAN.md      the build plan (all 12 steps)
├── RELEASE.md   what you need to do to publish (accounts, keys, store listings)
├── backend/     Node.js + TypeScript API, MySQL, level generator
└── mobile/      Flutter app (Android + iOS)
```

## Run it locally

**Backend** (Node 22, Docker running):

```sh
cd backend
npm install
npm run db:up          # MySQL in Docker on port 3309
npm run dev            # API on http://localhost:8020 (runs migrations on start)
npm test               # 33 tests; uses a throwaway arrow_game_test database
```

**App** on a USB-connected Android phone:

```sh
adb reverse tcp:8020 tcp:8020   # lets the phone reach the API on your Mac (redo after replugging)
cd mobile
flutter run
flutter test                     # 43 tests
```

## How it works

### Levels
- `backend/src/game/` holds the rules, the level generator, the difficulty score and the curve.
- `npm run levels:build` (in `backend/`) makes 5 candidates for each of the 1000 levels, keeps the one
  that fits the curve, and writes `data/levels/pack-001…010.json` plus `report.csv`.
  Pack 1 is copied into the app (`mobile/assets/levels/`) so levels 1–100 work offline.
- Packs 2–10 download from `GET /levels/pack/:n` when the player gets near them, and stay cached on the phone.
- Every 10th level is a hard spike, the next one an easy breather. Boards grow from 4×4 to 34×45,
  in shapes (circle, heart, diamond, …), packed almost full; players pinch or use +/− to zoom.

### Backend API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | – | API + database status |
| POST | `/auth/guest` | – | `{deviceId}` → `{token, publicId}` |
| GET | `/levels/pack/:n` | – | Level pack 1–10 (cached, ETag) |
| GET | `/me` | Bearer | `{publicId, premium, premiumUntil}` |
| GET / PUT | `/progress` | Bearer | Load / merge progress and wallet (see "Coins and wallet") |
| GET | `/config` | – | Game settings set in the admin panel |
| POST | `/streak/checkin` | Bearer | `{tzOffset}` → today's login chest (once per day) |
| GET | `/gifts` | Bearer | Unclaimed gifts sent from the admin panel |
| POST | `/gifts/:id/claim` | Bearer | Adds a gift to the wallet (once) |
| POST | `/events` | Bearer | `{type, detail}`: ads watched, coins spent, boosters bought, chests opened |
| * | `/admin`, `/admin/api/*` | admin password | Admin panel (see below) |
| GET | `/daily?date=YYYY-MM-DD` | Bearer | Daily puzzle (same for everyone), `completed`, `streak` |
| POST | `/daily/complete` | Bearer | `{date, mistakes}` → `{streak}` |
| POST | `/webhooks/revenuecat` | shared secret | Subscription events → Premium on/off |

Settings come from `backend/.env` (see `.env.example`). In production `JWT_SECRET` and
`ADMIN_PASSWORD` must be set (dev default for the admin password: `admin-dev`).

### Admin panel

Open http://localhost:8020/admin and sign in with `ADMIN_PASSWORD`. Five wrong passwords lock
sign-in for 60 seconds; a session lasts 12 hours.

- **Dashboard**: total players, new today, active today / last 7 days, ads watched, coins spent,
  plus 30-day charts and how far players get.
- **Players**: search by player ID; each player shows wallet, level, streak and gifts, and you can
  send them a chest or gift.
- **Gifts**: send a silver chest, gold chest or custom items (coins, hints, spotlights, erasers) with
  a message to one player, N random players, or everyone. The gift opens as a chest the next time
  they open the app.
- **Game settings**: chest frequency, contents and odds; the login streak cycle; ads on/off, coins
  per ad and ads per continue; coins per level; shop prices; the new player's starting wallet. Apps
  pick changes up the next time they start.

### Coins and wallet

- The wallet (coins, hints, spotlights, erasers) belongs to the server. A new player starts with
  100 coins, 3 hints, 1 spotlight and 1 eraser.
- The phone records changes as deltas with a unique sync ID and sends them on `PUT /progress`.
  The server applies each sync ID once and never lets a value go below 0, so the app works offline
  and retries are safe.
- Coins come from first-time level clears (10, +5 for 3 stars), the daily puzzle (30), chests,
  rewarded ads (50) and coin packs. They buy hints (100), spotlights (120) and erasers (150).
  Chests are rewards only and are never sold.
- Daily login reward: silver, silver, silver, silver, gold, then the cycle repeats. Missing a day
  starts again at Day 1. The day is decided by the server clock plus the phone's time zone.

### App
- `lib/game/`: rules, board drawing (thin ink lines), slide/bump/erase animations, zoom, glows.
  The board is painted in two layers: arrows at rest sit in a `RepaintBoundary` and are drawn
  again only when the game state changes (all of one colour as a single path); arrows that move,
  glow or are pressed are painted in a thin layer on top, redrawn per frame from a notifier
  without rebuilding widgets. Keep it that way: late levels have 150–200 arrows.
- Boosters under the board: hint, eraser and spotlight, all in the server wallet. When one runs
  out, tapping it opens a sheet: buy it with coins or watch an ad for one. Premium = unlimited.
- Out of hearts: continue up to 3 times per attempt. The 1st continue costs 1 rewarded ad, the 2nd
  costs 2 and the 3rd costs 3. After that the card offers Premium. Premium continues for free (3 times).
- Chests (`lib/services/rewards.dart`), the first time a level is finished: a silver chest every
  5th level and a gold chest every 10th. Every chest has coins (never fewer than 11: silver 15–30,
  gold 40–80). Spotlights are common (half of silver chests, every gold chest). Hints and erasers
  are rare extras (5% of silver, 25% of gold). All of this can be changed in the admin panel. The contents are fixed
  per level so a reinstall can't re-roll them. Other levels show "Next chest in N levels".
- The home screen shows the coin balance. The daily reward strip appears only on the day's first
  open, after its chest, and goes away once the player leaves home or closes it. Login chests and
  admin gifts open in the same full-screen chest animation.
- `lib/services/`: progress (saved on the phone, synced to the server), settings, sound, vibration,
  game config (from `/config`), purchases (RevenueCat), ads (AdMob rewarded), level store, API client.
- `lib/screens/`: home, level map, game (levels + daily), shop, settings.
- `lib/l10n/strings.dart`: all text in English and Hindi.
- `tool/make_sounds.py` synthesises all sounds and the music loop; `tool/render_icon_test.dart` draws the icon.

### Build-time settings (`--dart-define`)

| Name | Default | Meaning |
|---|---|---|
| `API_URL` | `http://localhost:8020` | Backend address (use https in release) |
| `RC_GOOGLE_KEY` / `RC_APPLE_KEY` | empty | RevenueCat public SDK keys; empty = shop shows "not set up" |
| `ADMOB_REWARDED_ANDROID` / `_IOS` | Google test units | Rewarded ad unit ids |
| `PRIVACY_URL` / `TERMS_URL` | example.com | Links in the shop and settings |
| `DEV_START_LEVEL` | off | Debug/profile only: open this level at launch (e.g. `600`) to try a late board |

Debug builds have a "Simulate Premium" switch in Settings for testing without a store.

### Checking smoothness

`flutter run --profile --dart-define=DEV_START_LEVEL=600 --dart-define=API_URL=https://games.purnimas.in`
prints a line every two seconds of drawing (`lib/perf.dart`): frames, build and raster times, and
how many frames missed the display's budget. On a Galaxy S24 at 120 Hz, sliding arrows on level 600
(31×41, 191 arrows) should show build under 1 ms and only a few frames over budget.
