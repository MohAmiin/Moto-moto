# Backlog

Ideas and planned work that is not built yet. Newest first.

- **SMS one-time code for riders' phone numbers.** Replace the call-based phone check (admin calls the
  rider, who reads out the code the app shows) with a code sent by SMS that the rider types in. Then the
  "Require phone check for riders" setting can be switched on without staff calling anyone. Needs an SMS
  provider that delivers to Somaliland numbers, and a cost decision.
- **Next APK build** (native config changes, can't go over the air):
  - **Check for updates after opening, not at launch** (or on Wi-Fi only): set expo-updates
    `checkAutomatically` and check from the app a few seconds after the first screen, so an update
    download never competes with the first screen on mobile data.
  - **App display name "Jareeye Moto".**
