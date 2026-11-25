# Changelog

Newest first. "Staging" means tested on the staging backend only; nothing here is live until it is
listed under a release.

## Unreleased — Final Jareeye logo in the app (staging, November 2026)

Published to staging 25 Nov (13:42, update e590800e), in the same update as messages and notifications.
The app icon and splash wait for the next APK (BACKLOG).

- The final logo replaces Logo C: the full logo (J + JAREEYE / MOTO DELIVERY) on Welcome, sign-in and the
  disabled screen; the J alone in the headers (Home, Account and admin screens). White versions in dark
  mode. Logo C files stay in the repo, unused.

## Unreleased — Messages and notifications (staging, November 2026)

Published to staging 25 Nov (13:42, update e590800e): migrations `20261024000000_office_messages.sql` and
`20261025000000_notifications.sql` applied, over-the-air update (no new APK). Rule: no broadcasts before
26 Nov 13:42, a day after the update.

- **Messages with "Jareeye office":** one thread per rider, text only. Riders write from Home or Account
  (Contact Jareeye) and get a push when the office answers; admins get a push "Message from JRY-012", see
  an Inbox (unread first, count on the dashboard) and answer as the office (admins see who answered). Only
  that rider and admins can read a thread. Riders: at most 20 messages an hour; disabled riders can't send.
- **Admin rider page:** Call (dialer), WhatsApp and Message buttons.
- **Contact Jareeye in Account** for customers and riders: WhatsApp or call the support number from
  Settings.
- **Notifications for everyone:** a bell with an unread badge on customer and rider Home, opening a
  Notifications list (newest first, new ones marked, a button for the screen it points to).
- **Send notification** (admin dashboard → Notify): Important or News & offers; title and message in
  English and/or Somali; to everyone, all customers, all riders, riders online now, or riders whose
  membership ends this week; optional screen (Request a moto for customers; Membership or Messages for
  riders); preview as on a phone; confirm with the real number of recipients. At most 3 sends in any 24
  hours across all admins; each send in the admin log. A reminder shows when the running app update is
  less than a day old.
- **News & offers switch** in Account (on by default). Important notifications always arrive.
- Pushes are sent in batches of 100 (Expo's limit per request); News & offers use their own, quieter
  Android channel.

## Unreleased — Mapbox map (staging, November 2026)

Published to staging 22 Nov (14:12, update 864a346a): over-the-air update (no new APK), bundled with the
preview environment's Mapbox token.

- Map tiles from Mapbox: **Map** (Streets) and **Satellite** (with street labels), switched on the map;
  the choice is remembered and shared by every map. OpenStreetMap is used automatically without a token or
  if Mapbox refuses tiles. Mapbox logo and credit links (© Mapbox, © OpenStreetMap, Improve this map,
  © Maxar on satellite) shown as Mapbox requires; links open in the phone's browser.
- Fewer tile requests: 512-pixel tiles, loaded when a move ends, only after the first view is set (no
  tiles fetched and dropped); tiles kept by the phone for 12 hours. Measured: 1–2 tiles per map opening.
- Home: switch and credit at the top left (the delivery box covers the bottom). Request screen: credit back
  at the bottom left, and no longer repeated.
- No place search: Mapbox search found none of the Hargeisa neighbourhoods, hotels, banks or the airport we
  tried (see DECISIONS).
- Token setup, localhost, publishing and usage: `docs/mapbox.md`.

## Unreleased — Membership plans, phase A; Somali month names (staging, November 2026)

Published to staging 22 Nov (10:18, update 7691ba18): migration `20261023000000_membership_plans.sql`
applied, over-the-air update (no new APK). Membership stays switched off; no free period set.

- Several plans, each set by an admin in Settings → Membership plans: name in English and Somali,
  length in days, price, on sale or off. Every change is in the admin log. Starting plans: Daily $0.40
  (off: it can only go on sale once in-app payment exists), Weekly $2.00, Monthly $6.00.
- Confirming a payment on a rider's page: choose the plan and how many (1–4 ×); the amount fills in with
  the price. The new end date is the later of now and the current end, plus the plan's length × how many
  ("paid until"; buying early adds to it). The plan is kept on the payment. The old app's "Renew 30
  days" still works as one Monthly.
- Launch free period: a date in Settings (empty for now). Until the end of that day (Hargeisa time) every
  rider counts as free; afterwards riders without paid time are blocked. No automatic 30 days' grace any
  more.
- Rider **Membership** screen (Home → Membership, Account → Membership, or a reminder): free for now /
  free until a date / paid until a date and time / ended, the plans on sale with prices, how to pay, and
  their own payments. English and Somali.
- Reminders by push (English and Somali): 3 days and 1 day before the end (6 hours for a Daily plan), and
  once when it ends; each once per end date. Opens the Membership screen.
- Every 5 minutes, riders whose membership has ended are taken offline, except during a job (they finish
  it; they already get no new offers).
- Admin Riders lists: **Ends this week**, **Expired**, **Never paid** (while paid membership is on),
  with the last plan and the end date on each row. The dashboard's "Memberships to renew" opens the right
  list.
- Somali dates use Somali month names everywhere in the app ("1 Janaayo 2027, 14:05"); phones have no
  Somali month names, so the app builds them (`src/lib/dates.ts`).

## Unreleased — Admin account controls (staging, November 2026)

Published to staging 20 Nov (23:59, update bd56c3e1): migration `20261022000000_account_controls.sql`
applied, audit-letter redeployed, over-the-air update (no new APK).

- Disable / enable any rider or customer (reason required, admins only, never another admin or yourself).
  Disabled people can sign in but only see "Your account is disabled" with WhatsApp / Call buttons for the
  support number. Enforced in the database: disabled riders go offline, can't go online, get no offers
  and are hidden; disabled customers can't send requests or log calls. Refused during an open job or
  request.
- Emergency disable (riders): reason + phone number typed; cancels the open job, flags it for review
  ("Flagged by Jareeye: reason"), keeps the evidence, and pushes the customer that Jareeye cancelled it.
- Delete (secondary, two steps with the phone number typed): same as "Delete my account"; refused while a
  request they're part of is flagged and unresolved, or during an open job or request.
- Every action in the append-only admin log, shown as Admin history on rider and customer pages;
  "Disabled" labels in the lists; Needs review includes Jareeye flags; Mark resolved clears them.
- Support number setting (default +252 65 974 0002) in admin Settings.
- When the database refuses an action because the account is disabled, the app switches straight to the
  "Your account is disabled" screen (one check on every database reply, not per screen).

## Unreleased — Shops and buyers (staging, November 2026)

Published to staging 20 Nov (23:26): migration `20261021000000_request_contacts.sql` applied,
audit-letter redeployed, over-the-air update (no new APK).

- Request screen: "Pick up from" — my location (default) or a shop/place on the map; the drop-off pin
  step has a "My location" button (a buyer collecting from a shop).
- Pickup contact (e.g. the shop), with the same rules as the receiver: the rider sees it only during the
  job, "Call pickup contact" (taps counted), admin page, audit trail and letter, removed with the
  customer's data unless held as evidence. Receiver and pickup contact now share `request_contacts`;
  the old receiver functions still work for the app already on phones.
- "Notify receiver": once a rider accepts, the customer opens WhatsApp (or SMS) to the receiver with a
  ready message (sender, rider name, JRY number, rider phone). Sent from the customer's own phone; free.
- Rider job card: each person's Call button full width under their name.
- Test: riders are ranked from the pickup point, not the requester's position (already the case).

## Unreleased — Redesign (staging, November 2026)

Over-the-air updates to the staging channel (no new APK). App icon and splash need the next APK (BACKLOG).

### Published to staging
- 18 Nov: Logo C in the app (full logo on Welcome and sign-in, mark in headers, light/dark versions), new
  Welcome screen (once per phone), orange/near-black colours, chips that no longer stretch, light-mode
  crash fix.
- 18 Nov: Sign-in keyboard fix: 6 PIN boxes (auto-advance, backspace, paste, Show/Hide, signs in on the
  6th digit; 4-digit PINs use the button), formatted phone field with Next, keyboard-avoiding screens,
  Done/Search keys, the keyboard closes on scroll or a tap outside.

### Published to staging 20 Nov (00:46): migrations 20261019/20261020 applied, audit-letter redeployed
- Customer Home, map first: greeting and district, map with rider pins, "Where do you need delivery?",
  the big orange Request a moto, nearby riders (rating with count, "New" under 5 ratings, ~minutes,
  distance, Call as the second option), the open request's tracker over the map.
- Customer tabs: Home, Past, My stats, Account. Rider tabs: Home, Deliveries, Map, Account.
- Rider Home: status pill, big status circle (green only when online), one big button, deliveries this
  month / rating / call taps today, menu (My stats, My deliveries, Membership, Profile & documents).
- My stats as its own page in the new design, with Past requests at the bottom.
- Admin phone dashboard: riders online, delivered today, customers, pending; quick actions; riders
  waiting for approval with approve (confirmed in the row) or review.
- Admin rider page: completion rate (delivered ÷ accepted, finished jobs; admins only).
- Average time to accept over 7 days on Customer Home (new read-only function).
- ETA estimate: straight-line distance × 1.3 at 25 km/h, rounded up, at least 1 minute, always labelled
  as an estimate.
- Map pins: a simple orange/black moto (old blue logo pin removed); you are an orange dot.
- New migration `20261019000000_dashboard_figures.sql`.
- Request screen: the map fills the top of the screen (pinch, drag, + / − / show everything / my
  location) with the form in a sheet below; points are set by moving the map under a fixed centre pin,
  then Confirm; district names as quick place names; "Where do you need delivery?" on Home opens straight
  on the drop-off.
- Receiver name and phone (optional) on a request: the rider sees them only during the job, with "Call
  receiver" next to "Call customer" (taps counted like other call taps); admins see them on the request
  page and in the audit letter; adding/changing/removing is in the audit trail (who and when). Removed
  with the customer's data on account deletion unless held as evidence. New migration
  `20261020000000_receiver.sql`; audit-letter function redeployed.
- Rider job card: map with a dashed line to the next stop and a "To pickup ~3 min · 900 m" estimate,
  request number and step, Call customer / Call receiver, slide to confirm pickup and delivery (also on
  the GPS "Picked up? / Delivered?" prompt). Screen readers get a single action instead of the slide.

## Unreleased — Request a moto, phone test round 2 (staging, November 2026)

Ships as an over-the-air update to the staging channel (no new APK).

### Added
- Drop-off and note are optional: a request can be just the pickup.
- Smart pickup and delivery from the rider's GPS (app open only): prompts, auto-confirm at the pickup
  and at a set drop-off, no auto-confirm without a drop-off, "Not yet" snooze. Timings in admin Settings.
- "Did it arrive?" for the customer after delivery; "No" flags the request for admin review.
- My stats for customers and riders (this month / this year / all time) and Past requests lists.
- Distance per job, measured on the rider's phone.
- Rider's Call taps on the customer are counted ("Calls from the app").
- Audit trail: every step of a request is recorded permanently (append-only, admin read only).
- Rider GPS points during a job, every 15 s, kept for a set number of days (admin setting, default 30);
  kept longer while a request is flagged or kept as evidence. Daily cleanup.
- Admin request page with timeline, Mark resolved, Keep / Release evidence and a PDF audit letter
  (new Edge Function `audit-letter`).
- Readable request numbers (REQ-000123).

- Admin setting "Require phone check for riders" (off by default). Off: riders sign up with their details
  and number, no code step, and admins can approve without the call. On: the call-and-code check as before.
- Bulk approval in Riders > Pending (select, confirm in the page, result per rider).
- Admin log (append-only): every rider approval/rejection, one entry per rider, and setting changes;
  "Admin history" on each rider's page.
- Past requests by role: riders see only their jobs, customers only their requests.
- Admin **Live** tab: live counts, rider statuses with last seen and a small map, recently active
  customers with open requests. Refreshes every 15 s. Admin only; no new tracking.

- On-device startup timer (Account → About / admin Settings → About): time to first screen, first
  data, sign-in check and account load for the last 5 launches. Kept on the phone only.

### Changed
- **Faster opening:** the app opens from the account saved on the phone and refreshes it in the
  background; startup calls give up after 8 s (saved account, or a "can't connect / Try again" screen).
  Before, a failed profile load could wrongly show the create-profile screen.
- **Never waits for GPS to draw:** customer Home shows riders at once (last known position or district)
  and refines when a fresh fix arrives; the request screen starts from the last known position; Go online
  uses a position from the last 2 minutes when there is one.
- The open request loads in one call instead of two; push setup and riders' call-tap figures start 2 s
  after the first screen.
- Backup polling: offers every 10 s (was 5 s), the rider's job every 20 s (was 10 s); live updates and
  push still deliver at once.
- Riders share their position every 15 s during a job (30 s otherwise).
- Requests are kept when an account is deleted (name and number removed unless under review or kept).
- Account deletion is refused while the person is on a request under review.
- Ratings are saved before the request is marked rated, so the audit shows the stars.

### Database
- Migrations `20261014000000_smart_jobs.sql`, `20261015000000_history_by_role.sql`,
  `20261016000000_rider_approval.sql`, `20261017000000_admin_live.sql`, `20261018000000_startup_calls.sql` (staging only).

### Pending
- **Next APK:** check for updates a few seconds after opening (or on Wi-Fi only) instead of at launch;
  "Jareeye Moto" display name. Both change the native app config.
- **App display name "Jareeye Moto"**: held for the next APK build. It is part of the native app config,
  so changing it changes the build fingerprint; it cannot go out as an over-the-air update to the
  current staging APK.
- **Privacy policy**: draft changes are in `docs/privacy-policy.html` (marked DRAFT). Published with the
  merge to main; set the effective date then.
- **Somali wording** for the new screens is a draft to be checked.
- **SMS one-time code** for riders' phone numbers: in the backlog.

## Request a moto (staging, November 2026)
- Customers request a moto; the nearest free riders get it in waves; first to accept takes the job;
  picked up / delivered steps; rating after delivery; push notifications.

## Pilot release preparation (October–November 2026)
- 6-digit PINs with lockout, rider phone check, one rating per customer per rider, one account per phone
  number, membership (switched off), admin redesign, new live backend, daily backups.
