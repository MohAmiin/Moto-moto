# Jareeye features

What the app does today, by role. Jareeye connects customers with motorbike riders in Hargeisa; the
customer and the rider agree the details on a phone call. Pilot: Android, English and Somali.

## Everyone

- **Welcome** screen once per phone before sign-in.
- **Sign-in:** phone field with +252 and number formatting; PIN in 6 boxes (paste works, Show/Hide); a
  6-digit PIN signs in on the last digit. Screens with typing move above the keyboard; it closes with
  Done, by scrolling or by tapping outside.
- **Sign in with phone number and a 6-digit PIN.** Wrong PINs are counted per number and per internet
  address; repeated mistakes lock sign-in for a while. PIN resets are confirmed by a phone call from staff.
- **Language:** Somali or English (Arabic is hidden for the pilot).
- **Notifications:** a bell with an unread badge on Home (customers and riders) opens the list of
  notifications from Jareeye; a notification can open a screen (e.g. Request a moto, Membership).
  **News & offers** can be switched off in Account; Important notifications always arrive.
- **Contact Jareeye** in Account: WhatsApp or call the support number.
- **Delete my account** in the app. Refused while a request you are part of is under review
  ("did not arrive"); staff resolve it first.

## Customers

- **Home, map first:** riders around you on the map, **Request a moto** (the main button), and nearby
  riders with photo, rider code (JRY-…), rating with its count ("New" until 5 ratings), estimated
  minutes and distance. Tap **Call** to phone a rider directly. An open request shows its progress over
  the map. Times are estimates (straight line × 1.3 at 25 km/h).
- **Tabs:** Home, Past, My stats, Account.
- **Request a moto.** Only the pickup is needed (your current position, which you can move on the map).
  A drop-off and a short note are optional. The nearest free riders get the request in two waves (a
  wider circle after a minute); the first to accept takes it. Requests expire if nobody accepts.
- **Shops and buyers:** "Pick up from" my location or a shop/place; "Drop off at" optional, with "My
  location" as a quick option. Optional **pickup contact** (e.g. the shop) and **receiver**. Riders are
  always ranked from the pickup point.
- **Notify receiver:** after a rider accepts, open WhatsApp or SMS to the receiver with a ready message
  (who is sending, rider name, JRY number and phone). Sent from your own phone.
- **Request screen:** a full map with pinch, drag, zoom buttons, "show everything" and my location;
  points are placed by moving the map under a fixed pin. Optional: drop-off, note, and the **receiver's
  name and phone** (Somaliland number check).
- **Follow the job:** the rider's position on the map while the job is open, the steps (accepted,
  picked up, delivered) and a Call button.
- **Did it arrive?** After delivery: Yes or No. No flags the request for staff review. Without a
  drop-off, the customer confirms the delivery with Yes when the rider has stopped.
- **Rate the rider** (1–5 stars) after a delivery or a call. One current rating per rider.
- **My stats** (this month / this year / all time): requests sent, deliveries completed, different riders
  used, most-used rider.
- **Past requests** list.

## Riders

- **Application** with name, phone number, photo, plate, area and optional ID, then **admin approval**:
  no requests until an admin taps Approve.
  - **Phone check** ("Require phone check for riders", admin setting, **off by default**): when on, the
    rider shows a one-time code and staff confirm it by calling them before approving. When off, there is
    no code step. (To be replaced by an SMS one-time code; see BACKLOG.)
- **Home:** status (Online / Offline / Busy / On a job) in a big circle, one big button, deliveries this
  month, rating and call taps today, and a menu (My stats, My deliveries, Membership, Profile &
  documents). Tabs: Home, Deliveries, Map, Account.
- **Online / Offline / On a delivery.** While online the app shares the rider's position about every
  30 seconds (only while the app is open).
- **Incoming requests** over any screen: distance to pickup, trip length (or "no drop-off"), note,
  countdown, Skip / Accept.
- **The job:** map with a dashed line to the next stop and an estimated time, Call the customer and (if
  added) **Call the receiver** — the receiver is shown only while the job is open — and **slide to
  confirm** "picked up" / "delivered".
- **Smart pickup and delivery** (app open only):
  - "Picked up?" after about a minute within about 60 m of the pickup; if not answered, confirmed
    automatically about 5 minutes later and both sides are told.
  - The same at a drop-off, when one was set.
  - Without a drop-off: "Delivered?" only after the rider has been more than 300 m from the pickup and
    stopped for 2 minutes. Never confirmed automatically; the customer is also asked.
  - "Not yet" hides the prompt for 5 minutes and stops auto-confirm at that stop.
  - Timings are admin settings. Single GPS readings, inaccurate readings and fake-GPS readings never
    confirm anything.
- **During a job** the position is shared every 15 seconds, and one GPS point every 15 seconds is kept
  for the audit (see Admins).
- **Distance** per job, measured on the phone from Accept to Delivered (a straight-line estimate when
  there is no GPS).
- **My stats:** deliveries, distance travelled, different customers, calls from the app (taps on Call),
  average rating. **Past requests** list.
- **Membership** (paid access, switched off for the pilot): a Membership screen with where the rider
  stands (free for now, free until a date, paid until a date, ended), the plans on sale with prices
  (Weekly $2.00, Monthly $6.00; Daily later), how to pay, and their own payments; reminders 3 days and
  1 day before the end (6 hours for Daily) and when it ends. When it ends they can't go online and are
  taken offline (after finishing a job).

## Admins

- **Dashboard (phone):** riders online, delivered today, customers, pending applications; quick actions;
  riders waiting for approval with Approve (confirmed in the row) or Review.
- **Messages (Inbox):** riders' messages to "Jareeye office", shared by all admins; unread first, count
  on the dashboard; a push for each new message. Rider pages have Call, WhatsApp and Message.
- **Send notification:** Important or News & offers, English and/or Somali, to everyone / customers /
  riders / riders online / membership ending this week, optional screen to open, preview, confirm with
  the number of recipients. At most 3 a day (all admins), logged. Rule: publish app updates first, send no
  earlier than a day later (the screen reminds you).
- **Danger zone** on every rider and customer page: Disable / Enable (reason required), Emergency disable
  for a rider on a job (cancels it, flags it for review, keeps evidence, tells the customer), and Delete
  (two steps). Never on admins or yourself; all in the admin log. Disabled people see "Your account is
  disabled" with the **support number** (admin setting) and a WhatsApp button.
- **Completion rate** on each rider's page: delivered ÷ accepted over finished jobs (a job cancelled after
  accepting counts as not delivered; jobs in progress aren't counted). Admins only.
- **Overview, Riders, Customers, Settings** tabs; rider approval (with the phone check when it is on);
  PIN reset requests; live map of online riders.
- **Live** tab (refreshes every 15 s): counts (riders online, riders on a job, open requests, customers
  active today); riders as on a job / online / not reporting (app closed) / offline with "last seen",
  and a small map of riders reporting now; the 100 most recently active customers with last sign-in,
  roughly when they were last active, and any open request. Reads only data already stored.
- **Bulk approval** in Riders > Pending: tick riders (or Select all), **Approve selected (N)**, confirm in
  the page (names and JRY codes), then a result ("Approved 5 riders", and any that failed with the
  reason). While the phone check is on, only riders with a confirmed number can be ticked.
- **Admin log:** every approval and rejection (one entry per rider, bulk or single) and every change to
  the phone-check setting, with the admin and the time. Append-only; shown as "Admin history" on each
  rider's page.
- **Requests:** every request with status, times and figures; **Needs review** filter for "did not arrive".
- **Request page:** people, trip, the customer's answer, and the full **audit timeline** (who did each
  step — customer, rider, app GPS, admin or system — when, and where the rider was).
- **Mark resolved**, **Keep evidence / Release evidence**, **Create audit letter (PDF)**: request number,
  people, pickup/drop-off, timeline, distance, the customer's answer, calls from the app, and a route
  drawing when GPS points still exist.
- **Settings:** require phone check for riders, request waves (radii, riders per wave, timings), smart pickup/delivery timings, how long
  job GPS points are kept, membership (switch, launch free period date, payment instructions) and
  **membership plans** (names in English and Somali, length, price, on sale; Daily locked until in-app
  payment). Rider pages confirm a payment by plan × 1–4. Riders lists: Ends this week, Expired, Never paid.

## Map

- Mapbox **Map** (streets) and **Satellite** (with street labels), switched on the map and remembered;
  OpenStreetMap automatically when Mapbox isn't available. Locked to the city. Setup and usage:
  `docs/mapbox.md`.

## Performance

- Opens from the account saved on the phone, refreshes in the background; startup calls time out after
  8 s. Screens never wait for a GPS fix to draw.
- **Startup timer** (Account → About; admin Settings → About): the last 5 launches' times, on this phone
  only.

## Data kept (summary)

- The audit timeline of every request is append-only and kept permanently; only admins can read it.
- Job GPS points: rider only, during a job, every 15 s; readable by that rider and admins; deleted after
  the retention period (default 30 days), but kept while a request is flagged or kept as evidence.
- Requests stay after an account is deleted, without the name and phone number unless the request is
  under review or kept as evidence.
