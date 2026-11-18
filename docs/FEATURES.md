# Jareeye features

What the app does today, by role. Jareeye connects customers with motorbike riders in Hargeisa; the
customer and the rider agree the details on a phone call. Pilot: Android, English and Somali.

## Everyone

- **Sign in with phone number and a 6-digit PIN.** Wrong PINs are counted per number and per internet
  address; repeated mistakes lock sign-in for a while. PIN resets are confirmed by a phone call from staff.
- **Language:** Somali or English (Arabic is hidden for the pilot).
- **Delete my account** in the app. Refused while a request you are part of is under review
  ("did not arrive"); staff resolve it first.

## Customers

- **Riders near you** on a list and a map, nearest first, with photo, rider code (JRY-…), plate and rating.
  Tap **Call** to phone a rider directly.
- **Request a moto.** Only the pickup is needed (your current position, which you can move on the map).
  A drop-off and a short note are optional. The nearest free riders get the request in two waves (a
  wider circle after a minute); the first to accept takes it. Requests expire if nobody accepts.
- **Follow the job:** the rider's position on the map while the job is open, the steps (accepted,
  picked up, delivered) and a Call button.
- **Did it arrive?** After delivery: Yes or No. No flags the request for staff review. Without a
  drop-off, the customer confirms the delivery with Yes when the rider has stopped.
- **Rate the rider** (1–5 stars) after a delivery or a call. One current rating per rider.
- **My stats** (this month / this year / all time): requests sent, deliveries completed, different riders
  used, most-used rider.
- **Past requests** list.

## Riders

- **Application** with photo, plate, area and optional ID; staff confirm the rider's phone by calling
  them, then approve.
- **Online / Offline / On a delivery.** While online the app shares the rider's position about every
  30 seconds (only while the app is open).
- **Incoming requests** over any screen: distance to pickup, trip length (or "no drop-off"), note,
  countdown, Skip / Accept.
- **The job:** where to go, Call the customer, and one button for "I picked it up" / "I delivered it".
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
- **Membership** (paid access) exists but is switched off for the pilot.

## Admins

- **Overview, Riders, Customers, Settings** tabs; rider approval with phone check; PIN reset requests;
  live map of online riders.
- **Requests:** every request with status, times and figures; **Needs review** filter for "did not arrive".
- **Request page:** people, trip, the customer's answer, and the full **audit timeline** (who did each
  step — customer, rider, app GPS, admin or system — when, and where the rider was).
- **Mark resolved**, **Keep evidence / Release evidence**, **Create audit letter (PDF)**: request number,
  people, pickup/drop-off, timeline, distance, the customer's answer, calls from the app, and a route
  drawing when GPS points still exist.
- **Settings:** request waves (radii, riders per wave, timings), smart pickup/delivery timings, how long
  job GPS points are kept, membership.

## Data kept (summary)

- The audit timeline of every request is append-only and kept permanently; only admins can read it.
- Job GPS points: rider only, during a job, every 15 s; readable by that rider and admins; deleted after
  the retention period (default 30 days), but kept while a request is flagged or kept as evidence.
- Requests stay after an account is deleted, without the name and phone number unless the request is
  under review or kept as evidence.
