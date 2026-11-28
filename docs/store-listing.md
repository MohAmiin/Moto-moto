# Google Play store listing

Copy these into Play Console → Grow → Store presence → Main store listing.

## App name (max 30)

Jareeye Moto

(The name under the icon on the phone is also "Jareeye Moto": `expo.name` in app.json.)

## Short description (max 80)

English (default):

> Request a moto or call a rider near you. Send anything across Hargeisa fast.

Somali (add as a translation):

> Codso mooto ama wac darawal kuu dhow. Wax kasta u dir Hargeysa si degdeg ah.

## Full description (max 4000)

### English

Jareeye Moto is the fastest way to send something across Hargeisa.

Request a moto: set the pickup (and the drop-off if you like), send one request, and the nearest free rider accepts and calls you to agree the details. Follow the rider on the map until your package is delivered. Or call an approved rider near you yourself, with one tap. You pay the rider directly.

WHY JAREEYE MOTO
• Send one request; the nearest free rider accepts it
• See the riders online near you on a live map, nearest first, and call one with a single tap
• Follow your delivery step by step: sent, accepted, picked up, delivered
• Every rider is checked and approved by the Jareeye team
• Each rider has a face photo and a Jareeye number (like JRY-007), so you know exactly who is coming
• Star ratings from other customers, so you can choose trusted riders
• Add the receiver's name and phone, and let them know who is coming
• Works in English and Somali, in light or dark mode
• Free for customers; sign in with your phone number and a PIN

FOR MOTO RIDERS
Register in the app with your photo and bike plate. Once the Jareeye team has approved you, go Online and customers nearby can see you, call you and send you requests. Busy with a delivery? Tap "I'm on a delivery" and you'll be hidden until you're free again. Your week, your rating and your deliveries are on your home screen.

Jareeye Moto currently serves Hargeisa.

*Jareeye* is Somali for a fast horse.

### Somali (Soomaali)

Jareeye Moto waa habka ugu dhaqsaha badan ee wax loogu diro Hargeysa oo dhan.

Codso mooto: dooro meesha laga qaadayo (iyo meesha la geynayo haddii aad rabto), dir hal codsi, darawalka bannaan ee kuugu dhowna wuu aqbalayaa oo ku soo wacayaa si aad u heshiisaan. Ku daba gal darawalka khariidadda ilaa xirmadaadu ka gaadho. Ama adigu wac darawal la ansixiyay oo kuu dhow, hal riix. Lacagta si toos ah u sii darawalka.

MAXAA JAREEYE MOTO?
• Dir hal codsi; darawalka bannaan ee kuugu dhow ayaa aqbala
• Ku arag khariidad toos ah darawallada online-ka ah ee kuu dhow, oo mid ku wac hal riix
• La soco gaarsiintaada tallaabo tallaabo: la diray, la aqbalay, la qaaday, la gaadhsiiyay
• Darawal kasta waxaa hubiyay oo ansixiyay kooxda Jareeye
• Darawal kasta wuxuu leeyahay sawir iyo lambar Jareeye (sida JRY-007)
• Qiimeyn xiddigo ah oo macaamiisha kale bixiyeen
• Ku dar magaca iyo telefoonka qofka helaya, oo u sheeg cidda imanaysa
• Waxay ku shaqeysaa Ingiriisi iyo Soomaali, iftiin ama mugdi
• Waa bilaash macaamiisha; ku gal lambarkaaga telefoonka iyo PIN

DARAWALLADA MOOTADA
Isku diiwaan geli app-ka adigoo isticmaalaya sawirkaaga iyo taarikada mootada. Marka kooxda Jareeye ku ansixiso, noqo Online, macaamiisha kuu dhowna way ku arki karaan, ku wici karaan oo codsiyo kuu soo diri karaan.

Jareeye Moto hadda waxay ka shaqeysaa Hargeysa.

(The Somali text needs a native speaker's check before publishing.)

## Graphics

| Item | Size | File |
|---|---|---|
| App icon | 512 × 512 PNG, full square (Play rounds the corners) | `assets/brand/play-icon-512.png` |
| Feature graphic | 1024 × 500 PNG | `assets/brand/play-feature-graphic.png` (ink & orange, new J logo) |
| Phone screenshots | 2 to 8, portrait, 1080 × 1920 (or 1080 × 2400) PNG/JPEG | see the list below |

Icon check: `assets/brand/icons-preview.png` (adaptive icon at 48 and 192 px in circle, squircle and square masks, themed icon, splash).

### Screenshots to take

Take them on a phone (or the web preview at phone size) with the release build, test accounts only, never real customers or riders. English first; Somali versions if possible. Light mode, except where noted.

1. **Sign in**: the ink top with the logo, "$1 delivery anywhere" and the phone/PIN sheet.
2. **Customer home**: the map with riders, "Riders near you", the nearest-rider card and the rider list.
3. **Request details**: an accepted request: status, the 4-step bar, the rider with the orange Call button, pickup and drop-off.
4. **Rider home**: busy, with the countdown ring, "Your week" and the three figures (dark mode works well here).
5. **Rider stats**: "My stats" with this month's figures.
6. **Account**: name, district, contact, language, appearance and Sign out.

Optional: the request form (pickup and drop-off on the map), and the rating sheet.

## Category and contact

- App category: **Maps & Navigation** (or Business)
- Tags: delivery, courier, motorbike
- Contact email: jareeye.help@gmail.com
- Privacy policy URL: `https://mohamedamiin.com/Moto-moto/privacy-policy.html` (GitHub Pages serves `docs/` from `main` on the account's custom domain; the old github.io address redirects here)
- Account deletion URL (Data safety → Data deletion): `https://mohamedamiin.com/Moto-moto/delete-account.html` (`docs/delete-account.html`, live once merged to `main`)

## App access (for Google's reviewers)

Sign-in is required. Give the reviewers a working test account:

- Phone: a test customer number, e.g. `61 000 0001`
- PIN: create a PIN account for it first, then write the number and PIN here in Play Console
- Note: "Choose Customer after signing in. Riders only appear when a test rider is online in Hargeisa."

## Permissions the release build requests

From app.json and the libraries' own manifests (check the final list in Play Console → App bundle explorer after the first upload):

| Permission | Why |
|---|---|
| `INTERNET`, `ACCESS_NETWORK_STATE` | Talk to Jareeye's server and the map; notice when the phone is offline. |
| `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` | Show customers the nearest riders; share a rider's position while they're online or on a job. Only while the app is open (no background location). |
| `CALL_PHONE` | Call a rider, customer or receiver straight from the app. |
| `POST_NOTIFICATIONS`, `VIBRATE`, `RECEIVE_BOOT_COMPLETED`, Firebase messaging (`WAKE_LOCK`, `c2dm.permission.RECEIVE`) | Push notifications: new requests for riders, request updates for customers, office messages. |
| `CAMERA` | Added by the photo picker library. The app only picks photos from the library and never opens the camera. Can be removed (see "Decisions" in the release PR). |

Blocked in app.json (`android.blockedPermissions`), because the app doesn't use them: `RECORD_AUDIO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `SYSTEM_ALERT_WINDOW`. Photos are chosen with Android's photo picker, which needs no storage permission.
