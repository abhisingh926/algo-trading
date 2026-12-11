# Release checklist

Everything in the code is ready. These steps need your own accounts, keys and decisions.
Values marked **TEST** in the code must be replaced before release.

## 1. Decide

- [ ] **Game name.** "Arrow Game" is a working title. Change it in `mobile/lib/l10n/strings.dart`
      (`appName`), `android/app/src/main/AndroidManifest.xml` (`android:label`) and
      `ios/Runner/Info.plist` (`CFBundleDisplayName`). Pick something that is clearly your own.
- [ ] **App id.** Currently `com.abhisingh.arrow_game` (`android/app/build.gradle.kts`, iOS bundle id in Xcode).
      It can't change after the first upload.
- [ ] **Prices** for Premium weekly / monthly / yearly and the 1000- and 5000-coin packs.
- [x] **Privacy policy, terms and account deletion** pages are served by the backend:
      `/privacy`, `/terms`, `/delete-account` (`backend/src/routes/legal.ts`). The app links to them by default.
- [ ] Set `SUPPORT_EMAIL` and `DEVELOPER_NAME` (and optionally `APP_NAME`) in the server env so the pages show your contact details.
      If you rename the game, update the wording in `legal.ts` if needed.

## 2. Backend in production

- [ ] A server with Docker and a MySQL 8 database.
- [ ] Build and run: `docker build -t arrow-game-api backend/` then run with env vars
      `DB_HOST DB_PORT DB_NAME DB_USER DB_PASSWORD JWT_SECRET ADMIN_PASSWORD REVENUECAT_WEBHOOK_AUTH` (port 8020).
      Migrations run automatically on start.
- [ ] HTTPS in front of it (e.g. Caddy or nginx), giving you e.g. `https://api.yourgame.com`.
- [ ] `JWT_SECRET` and `REVENUECAT_WEBHOOK_AUTH`: long random strings (`openssl rand -hex 32`). `ADMIN_PASSWORD`: a strong password for the admin panel at `/admin` (serve it over https only).

## 3. Store products

In **Google Play Console** (and the same ids in **App Store Connect**):
- [ ] Subscriptions with base plans: weekly, monthly, yearly (e.g. ids `premium_weekly`, `premium_monthly`, `premium_yearly`).
- [ ] In-app products (consumable): `coins_1000`, `coins_5000`. These ids are used in `mobile/lib/config.dart`.

## 4. RevenueCat (free to start)

- [ ] Create a project; add the Android app (package id + Play service account) and the iOS app.
- [ ] Import the products. Create entitlement **`premium`** and attach the three subscriptions.
- [ ] Create the **default offering** with packages Weekly, Monthly, Annual.
- [ ] Webhook: URL `https://<your api>/webhooks/revenuecat`, Authorization header = your `REVENUECAT_WEBHOOK_AUTH`.
- [ ] Copy the public SDK keys (`goog_…`, `appl_…`) for the build below.

## 5. AdMob

- [ ] Create the app in AdMob (Android and iOS) and one **rewarded** ad unit each.
- [ ] Replace the **TEST** app ids: `android/app/src/main/res/values/admob.xml` and
      `GADApplicationIdentifier` in `ios/Runner/Info.plist`.
- [ ] Set up the GDPR consent message in AdMob → Privacy & messaging (the app already shows it where needed).
- [ ] Pass the real unit ids at build time (below). Never click your own live ads.

## 6. Android release

```sh
keytool -genkey -v -keystore ~/upload-keystore.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```
Create `mobile/android/key.properties` (already git-ignored) and **back up the keystore**. Losing it
means you can't update the app.

```
storeFile=/Users/<you>/upload-keystore.jks
storePassword=…
keyAlias=upload
keyPassword=…
```

```sh
cd mobile
flutter build appbundle --release \
  --dart-define=API_URL=https://api.yourgame.com \
  --dart-define=RC_GOOGLE_KEY=goog_xxx \
  --dart-define=ADMOB_REWARDED_ANDROID=ca-app-pub-xxx/yyy \
  --dart-define=PRIVACY_URL=https://… --dart-define=TERMS_URL=https://…
```
Upload `build/app/outputs/bundle/release/app-release.aab` to Play Console: **internal testing →
closed testing → production**. Fill in the Data safety form (device id, purchase history,
advertising id), content rating and store listing (screenshots, icon in `mobile/assets/icon/icon.png`).

## 7. iOS release

- [ ] Install the full **Xcode** from the App Store (currently incomplete on this Mac) and an Apple Developer account ($99/yr).
- [ ] `cd mobile/ios && pod install`, open `Runner.xcworkspace`, set the Team and bundle id, enable the
      In-App Purchase capability.
- [ ] `flutter build ipa --release --dart-define=API_URL=… --dart-define=RC_APPLE_KEY=appl_xxx --dart-define=ADMOB_REWARDED_IOS=…`
- [ ] Upload with Xcode / Transporter → TestFlight → App Store review.

## 8. Before each release

- [ ] `cd backend && npm test` and `cd mobile && flutter test`
- [ ] Bump `version:` in `mobile/pubspec.yaml` (e.g. `1.0.1+2`) and `appVersion` in `lib/config.dart`.
- [ ] Test a sandbox purchase and a restore on a real phone.
