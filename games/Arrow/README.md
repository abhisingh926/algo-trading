# Arrow Game

An original tap-to-escape arrow puzzle for Android and iPhone: 1000 levels that get harder, a daily
puzzle, hints, sound, vibration, Premium subscription, hint packs and rewarded ads.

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
npm test               # 21 tests; uses a throwaway arrow_game_test database
```

**App** on a USB-connected Android phone:

```sh
adb reverse tcp:8020 tcp:8020   # lets the phone reach the API on your Mac (redo after replugging)
cd mobile
flutter run
flutter test                     # 25 tests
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
| GET / PUT | `/progress` | Bearer | Load / merge progress (furthest level and best stars win) |
| GET | `/daily?date=YYYY-MM-DD` | Bearer | Daily puzzle (same for everyone), `completed`, `streak` |
| POST | `/daily/complete` | Bearer | `{date, mistakes}` → `{streak}` |
| POST | `/webhooks/revenuecat` | shared secret | Subscription events → Premium on/off |

Settings come from `backend/.env` (see `.env.example`). In production `JWT_SECRET` must be set.

### App
- `lib/game/`: rules, board drawing (thin ink lines), slide/bump/erase animations, zoom, glows.
- Boosters under the board: hint (synced with the server), eraser and spotlight (counted on the
  phone). When one runs out its badge says "Ad" and a rewarded ad gives one; Premium = unlimited.
- `lib/services/`: progress (saved on the phone, synced to the server), settings, sound, vibration,
  purchases (RevenueCat), ads (AdMob rewarded), level store, API client.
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

Debug builds have a "Simulate Premium" switch in Settings for testing without a store.
