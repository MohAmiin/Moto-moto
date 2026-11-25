# Decisions

Why things are the way they are. Newest first. Each entry: the decision, the reason, and what was
rejected.

## 2026-11-25 — Final Jareeye logo

**The "J" logo replaces Logo C** in the app (over the air) and, with the next APK, as the app icon and
splash. The full logo is wide (about 3.2:1), so it is sized by width; headers use the J alone. Light mode
uses the black J, dark mode the white J; the orange streaks stay orange, so the logo still never sits
directly on orange (white circle on Welcome). The PNGs are rendered and trimmed from the SVGs in
`assets/brand`. Logo C files are kept, unused.

## 2026-11-25 — Messages and notifications

**One office inbox, not admin-to-rider chats.** Riders write to "Jareeye office"; any admin answers, and
admins see which admin wrote what. Riders never see admin names. Text only for now (no photos: storage,
moderation and privacy work for little gain).

**Announcements are notifications.** A rider announcement is a notification to a rider audience, so there
is one list (the bell), one send screen and one log, instead of two systems.

**Two categories.** Important always arrives; News & offers respects a switch in Account (on by default),
checked before sending, so the confirm count is the real number.

**Limits.** At most 3 sends in any 24 hours across all admins (locked so two admins can't both pass it),
confirm with the count, every send logged. Screens to open come from a fixed list that must fit the
audience (a rider can't be sent to Request a moto).

**No live connection for counts.** Unread counts refresh when a screen opens, when a push arrives and
after reading; threads refresh every 30 s while open. Cheaper than realtime for a small team.

**Pushes in batches of 100**, Expo's limit per request; before, one large send would have been refused.

**Publish first, broadcast a day later.** Phones on an older update can't open the new screens; the send
screen reminds admins when the running update is less than 24 hours old (rejected: blocking sends, since
the admin's phone can't know what other phones run).

## 2026-11-22 — Mapbox map, no place search yet

**Mapbox raster tiles in the existing Leaflet map**, not the Mapbox SDK: no new APK, the same map code on
phones and the web, and OpenStreetMap as an automatic fallback (no token, or Mapbox refusing tiles). 512 px
tiles at @2x, loaded when idle, after the first view: a quarter of the requests of 256 px tiles.

**One token, unrestricted, public scopes only.** Mapbox URL restrictions need a website address on each
request; the app's map view sends none, so a restricted token would break the app. A restricted token is
for a hosted web version only. The token is never committed (EAS variable; `.env.local` locally).

**No place search for now.** Tested 2026-11-22 on Hargeisa names (Jigjiga Yar, Koodbuur, Egal airport,
Mansoor and Ambassador hotels, University of Hargeisa, Dahabshiil, a hospital): Mapbox Geocoding and
Search Box found none of them (only "Hargeisa"). OpenStreetMap's search found 7 of 10, but its free
public service forbids search-as-you-type and app traffic. Options: an admin-edited landmarks list
(free, ours), or a paid OpenStreetMap search provider, or Google Places (needs billing). Rejected: Mapbox
search (no Hargeisa coverage).

## 2026-11-22 — Membership plans (phase A)

**Plans are data, not code.** Names, lengths and prices live in `membership_plans` and are edited in
Settings, so a price change needs no app update. Payments keep the plan's name and length as they were.
Rejected: fixed 30 days with one price (couldn't sell a week).

**"Paid until" adds to the current end.** Paying early never loses time; the end is the later of now
and the current end, plus the plan × how many.

**Daily waits for in-app payment.** Confirming $0.40 by hand every day doesn't scale and a statement
fee could exceed it; the database refuses to put a plan marked `needs_gateway` on sale until
`gateway_ready` is set (phase C).

**A dated free period replaces the automatic 30 days' grace.** The launch date isn't known yet; a date
the admin sets is clearer than "30 days from whenever the switch is turned on". The old settings call
(used by the app version already on phones) still works as before until the update reaches them.

**Reminders are tied to the end date.** One of each kind per end date, so a renewal starts fresh
reminders and a retry never sends twice. During the free period the end is the free period's end.

**Expired riders on a job finish it.** They get no new offers as soon as their time ends and are taken
offline when the job is done, so a delivery is never stranded.

## 2026-11-21 — Admin account controls

**Disable before delete.** Disabling is reversible and keeps the account for appeals; Delete is the second,
two-step option. Disabled people can still sign in, so they can reach Jareeye, but see only the
"disabled" screen; the database refuses everything else, so an old app can't get around it.

**No disabling mid-job, except on purpose.** A normal disable is refused during an open job or request
(cancelling mid-delivery could strand a package). Emergency disable is a separate action with the
phone number typed; it cancels the job, flags it for review with the reason, keeps the evidence and
tells the customer.

**A separate review flag.** Jareeye's flag (`review_flagged_at`, reason) is kept apart from the customer's
"didn't arrive", so the audit shows who raised it. Both appear under Needs review and block deleting the
accounts involved until resolved.

**The reason stays with admins.** It's in the admin log, not on the person's screen.

## 2026-11-20 — Shops and buyers on one app

**One "customer" for both.** Whoever requests (a shop sending sold goods, or a buyer collecting) is the
customer; nothing is renamed to "sender". The difference is only where the pickup is: my location, or a
shop/place on the map.

**Ranking from the pickup.** Waves and the "no one accepted" list already measure from the pickup point;
a test now locks that in (a requester 5 km away from the shop still gets the riders near the shop).

**Contacts at both ends share one table.** `request_contacts` (kind pickup / drop-off) with the receiver's
rules; the receiver-only functions stay as wrappers so the app already on phones keeps working.

**Notify receiver from the customer's own phone.** wa.me / SMS links with a ready message: free, no
gateway, no data sent by Jareeye. Automatic messages from Jareeye (SMS gateway or WhatsApp Business
Platform) are a separate, planned step.

## 2026-11-19 — Receiver details and picking places on the map

**Receiver in its own table, read only through a function.** Name and phone go in `request_receivers`
with no table access at all; `request_receiver()` returns them to the customer, to the assigned rider only
while the job is open, and to admins. A separate table (not new columns) because riders can read their own
request rows, and column privileges can't hide columns from a table-level grant. The audit trail records
who added or changed it and when, not the values, so nothing personal stays in the append-only log.

**No place-name lookup yet.** The free OpenStreetMap search (Nominatim) knows Hargeisa's neighbourhoods
and many landmarks, but it would send map positions to an outside service and has strict usage limits.
Until that's decided, places are set by moving the map under a pin, and the district list fills in the
place name.

**Slide to confirm** for picked up / delivered (and the GPS prompt), so a pocket tap can't move a job on.
Built with React Native's own gesture tools (no new library, no new APK).

## 2026-11-19 — Redesign: hybrid of the concept and our design system

**The concept's layout, our colours.** Map-first customer Home, rider status circle with a menu, admin
figure tiles and quick actions came from the design concept; colours stay orange #F26B1D, near-black and
white, with green only for "online". Rejected from the concept: earnings and "est. revenue" (we don't
record prices or payments, so the numbers would be invented), favourites (new feature: BACKLOG), the
city photo header (weight) and the notification bell (no notifications list).

**Request a moto stays the main button.** On the map-first Home it is the big orange button; calling a
rider directly is the second option on each card (soft orange Call).

**Completion rate is admin-only and spelled out.** Delivered ÷ accepted over finished jobs; a job
cancelled after accepting counts as not delivered; jobs in progress aren't counted. Shown with the
numbers ("92% (12 of 13)") so a percentage is never shown alone. Not on the rider's own screens, where it
could read as a penalty.

**"New" until 5 ratings.** One or two ratings say little; riders show "New" instead of stars until they
have 5. Admins still see the real average.

**ETA estimate.** Straight-line distance × 1.3 (roads aren't straight) at 25 km/h, rounded up, at least
1 minute, always labelled as an estimate. No routing service.

**Keyboard without a new library.** `KeyboardAvoidingView` with `padding` on both platforms (Android
apps are edge-to-edge, so the window no longer resizes for the keyboard). react-native-keyboard-controller
would need a new APK.

**Logo C never directly on orange.** Its orange parts disappear; on the orange Welcome it sits on a white
circle. Map pins are a simple moto icon (the full logo is too detailed at pin size).

**Time online per day (admin, later) needs new data.** Only the current online state is stored. Plan: a
small sessions table written by a database trigger; counts from when it is switched on.

## 2026-11-18 — Faster opening

Measured (web build, Chrome "Slow 4G", app code cached like an installed app, admin account, median of
5): first screen 1.28 s → 0.68 s with a fresh sign-in, 2.0 s (one run 8.4 s) → 0.68 s with an expired
sign-in; first data 2.47 → 1.89 s and 3.16 → 2.48 s. With no internet the old code showed nothing for
over 20 s; now the app opens from the saved account in under 0.1 s.

**Open from what's saved, refresh in the background.** The splash used to wait for a sign-in refresh and
then the profile, one after the other, with no time limit. Now the last account is kept on the phone and
shown at once; startup calls have an 8 s limit. A failed load never shows the create-profile screen.

**Never wait for GPS to draw.** A GPS fix can take up to 12 s indoors. Screens use the last known
position (or the district) first and update when the fix arrives.

**Polling is only a backup.** Offers and job changes arrive through the live connection and push;
polling went from 5 s / 10 s to 10 s / 20 s to leave the connection free for what the screen needs.

**Updates don't block opening** (fallbackToCacheTimeout 0, already the default). The update check at
launch still uses the connection; checking a few seconds after opening, or on Wi-Fi only, is a native
setting, so it waits for the next APK. One combined update during family tests, to avoid repeated
~4 MB downloads.

## 2026-11-18 — Admin Live screen

**No new tracking.** Live reads only what is already stored. Rider status uses the same 10-minute rule
as customers' lists ("not reporting" = marked online but the app has been silent longer, usually closed);
positions are shown only for riders reporting now, because positions are cleared when a rider goes
offline. A customer's "last active" is the latest of sign-in, the app's sign-in refresh (about hourly
while open), a request or a Call tap, so it is accurate to about an hour and labelled "about". A
to-the-minute "app opened" signal would be new data and need a privacy line; not done.

**15-second refresh, one call.** One admin-only database call returns everything; it runs every 15 s
only while an admin has the screen open. Customers list is capped at the 100 most recent.

## 2026-11-18 — Rider approval

**Phone check is optional, off by default.** Riders sign up with their details and phone number and wait
for admin approval; the call-and-code check slowed sign-up down and needs staff to call every rider.
Admins can switch it back on ("Require phone check for riders"); then approval needs the confirmed call,
as before. It will be replaced by an SMS one-time code (backlog). Admin approval stays in both cases.

**Bulk approval approves each rider on its own.** One database call, but every rider is approved
separately, so one failure doesn't stop the rest, and each approval is logged as its own entry — the
same as approving one by one. At most 50 at a time. Confirmation is shown in the page (not a browser
popup) with names and JRY codes.

**Admin log is append-only**, like the request audit: written by the database, admins read it, nobody
edits or deletes it. Changes made outside the app (SQL editor) are logged as "system".

**Past requests by role.** An account that changed role (e.g. customer → rider) would otherwise see its
old requests among its jobs. The list follows the current role; nothing is deleted.

## 2026-11-18 — Request a moto, round 2

**Drop-off is optional.** The app's main job is to connect customer and rider; they agree details on
the call. A request needs only the pickup.

**Distance is measured on the rider's phone** (sum of GPS movement from Accept to Delivered, ignoring
jitter, inaccurate readings and one-off jumps), sent once per job. A straight-line pickup → drop-off
estimate is used only when no GPS reached us, and shown as "approx.". Rejected: estimate-only (wrong
for real routes, impossible without a drop-off).

**Auto-confirm only where the place is known.** Pickup, and delivery at a drop-off that was set, may be
confirmed automatically after the rider has stayed at the spot (about 1 minute for the prompt, then
about 5 more). Without a drop-off the app never marks it delivered by itself: the rider gets a prompt
(only after moving more than 300 m from the pickup and stopping for 2 minutes) and the customer is asked
"Did it arrive?". The database re-checks the rider's position for automatic steps. Never from a single
GPS reading; fake-GPS readings are ignored. All timings are admin settings so they can be tuned after
testing.

**App open only.** No background location: simpler permissions, no battery drain when the app is closed.

**Location frequency.** Every 15 s during a job, 30 s otherwise (online only). One GPS point every 15 s
is stored during a job for the audit.

**"Calls from the app" counts taps.** The app cannot know whether a call connected; the label says so.

**Audit trail is append-only.** Every step is written by database triggers (not by the app), with who
did it, when and where the rider was. Nobody can edit or delete it through the app or API; only admins
can read it. Kept permanently.

**Job GPS points:** rider only, during a job only, readable by that rider and admins. Deleted after the
retention period (default 30 days, admin setting). Flagged requests and requests an admin keeps as
evidence keep their points until resolved / released, then for the retention period.

**Deleted accounts.** Requests and their audit stay, without the name and phone number, unless the
request is under review or kept as evidence. Deleting an account is refused while that person is on a
request under review; staff resolve it first.

**Audit letter is made on the server** (Edge Function, as the calling admin) and stored in a private
bucket; the admin gets a link valid for 10 minutes. The route is a clean drawing (path, pickup and
drop-off pins, scale bar) with no street map, to avoid depending on a map-tile service.

**Rider's calls to customers are a separate table** from customers' calls to riders, because the
existing call log is read as "taps on a rider" in many places.

## Earlier

- Pilot is Android only, English and Somali (Arabic hidden).
- Delivery only for this release; skilled workers maybe later.
- Membership exists but stays off for the pilot.
- No paid services at this stage.
