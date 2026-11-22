# Mapbox map

The map (Leaflet in a WebView on phones, an iframe on the web: `src/components/live-map/map-html.ts`)
uses Mapbox raster tiles: **Streets** (`mapbox/streets-v12`) and **Satellite with street labels**
(`mapbox/satellite-streets-v12`), switched with the Map / Satellite control on the map. The choice is
remembered on the phone and shared by every map in the app.

Without a token, or if Mapbox refuses every tile (bad token, free limit reached), the map uses
OpenStreetMap tiles instead, automatically.

## The token

- `EXPO_PUBLIC_MAPBOX_TOKEN`, a **public** token (`pk.`), stored as an EAS environment variable
  (expo.dev → jareeye → Environment variables). Today: the account's Default public token, in
  **preview** (staging) only. Before launch: a dedicated token, a card on the Mapbox account, and the
  variable in **production** too.
- It is written into the app when the app is bundled, so it is visible inside the app. That's normal for a
  public token; it can only read maps.
- **Never commit it.** It lives on EAS, and locally only in `.env.local`, which git ignores (`.env*.local`).
- URL restrictions don't work for the app's map (the map view sends no website address with its tile
  requests, and Mapbox refuses a restricted token without one). A restricted token is only for a hosted web
  version: restrict it to that web address and `http://localhost:8081`.

## Localhost

```bash
npx eas-cli env:pull --environment preview --path .env.local   # once, or after the token changes
set -a; . ./.env.local; set +a; npm run start:staging -- --web --port 8081
```

`start:staging` ignores `.env` files (EXPO_NO_DOTENV), so the token comes in through the shell.

## Over-the-air updates

Updates are bundled on this computer (`expo export`, then `eas update --skip-bundler`), so the token must
be in the shell when exporting:

```bash
set -a; . ./.env.local; set +a
APP_VARIANT=staging EXPO_NO_DOTENV=1 EXPO_PUBLIC_SUPABASE_URL=… EXPO_PUBLIC_SUPABASE_KEY=… \
  npx expo export --platform android --output-dir dist
strings dist/_expo/static/js/android/*.hbc | grep -c "api.mapbox.com"   # must be 1 or more
npx eas-cli update --channel staging --platform android --environment preview --skip-bundler --input-dir dist …
```

APK builds on EAS (`eas build --profile …`) get the variable from the environment automatically.

## Keeping tile use low

- 512-pixel tiles at retina quality: a quarter of the requests of 256-pixel tiles. Measured on localhost
  (22 Nov): 1 tile for Home, 2 for the request and job maps, none wasted. Switching to Satellite loads that
  view once more.
- Tiles load only when a move or pinch ends (`updateWhenIdle`, not while zooming), with a small border kept
  around the view.
- Tiles start only after the map's first view is set, and that first move is instant (not animated), so
  the whole-city view it starts from is never fetched and thrown away (before this fix, 2–4 of every 6
  requests were dropped).
- The map page never reloads: new data (riders, pins, Map / Satellite) is sent into the open page.
- Phones keep tiles for 12 hours (Mapbox's `Cache-Control: max-age=43200`), so reopening the same area
  costs nothing.
- The map is locked to the city, so nobody can wander off and load tiles elsewhere.
- Satellite tiles are bigger (about 115 KB against 9 KB), not more numerous: same request count.

## Watching usage

- **Mapbox account → Statistics** (account.mapbox.com/statistics): requests per product per day. Our map
  counts under **Static Tiles API**. Filter by token to see the app's use alone.
- **Account → Invoices / Billing**: this month's total against the free allowance.
- Without a card the account is limited (about 20,000 static tile requests a month on the default token);
  when it runs out, Mapbox refuses tiles and the app falls back to OpenStreetMap by itself.
- Rough guide: a map opening is 1–2 tiles (a few more after moving or zooming), so 20,000 tiles is roughly
  10,000 map openings a month.

## Fallback

If every tile of a view is refused (no token, bad token, free limit reached), the map switches to
OpenStreetMap for as long as it stays open, and hides the Map / Satellite switch and the Mapbox logo.
Tested by blocking Mapbox on localhost.
