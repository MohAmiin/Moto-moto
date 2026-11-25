# Backlog

Ideas and planned work that is not built yet. Newest first.

- **Favourite riders (customers).** Save riders you like and see them first on Home (from the design
  concept, 19 Nov 2026). Needs a small table (customer, rider) with row-level security so only the
  customer reads their own list. Not started.

- **SMS one-time code for riders' phone numbers.** Replace the call-based phone check (admin calls the
  rider, who reads out the code the app shows) with a code sent by SMS that the rider types in. Then the
  "Require phone check for riders" setting can be switched on without staff calling anyone. Needs an SMS
  provider that delivers to Somaliland numbers, and a cost decision.
- **Next APK build** (native config changes, can't go over the air):
  - **Check for updates after opening, not at launch** (or on Wi-Fi only): set expo-updates
    `checkAutomatically` and check from the app a few seconds after the first screen, so an update
    download never competes with the first screen on mobile data.
  - **App display name "Jareeye Moto".**
  - **Jareeye "J" app icon and splash** (final logo, replaces Logo C). Build from
    `assets/brand/jareeye-icon-original-orange.png` (1024 px): Android adaptive icon, orange background
    (#F26B1D) with the J inside the safe zone (the middle 66%, so no launcher shape crops it), a matching
    monochrome icon, the iOS/web icon and favicon, and the splash image (`expo-splash-screen` in app.json,
    light and dark). Check the icon at small sizes and in round, squircle and square launcher masks. Not
    built yet; the in-app logo already uses the new logo (OTA).
