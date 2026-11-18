# Changelog

Newest first. "Staging" means tested on the staging backend only; nothing here is live until it is
listed under a release.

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

### Changed
- Riders share their position every 15 s during a job (30 s otherwise).
- Requests are kept when an account is deleted (name and number removed unless under review or kept).
- Account deletion is refused while the person is on a request under review.
- Ratings are saved before the request is marked rated, so the audit shows the stars.

### Database
- Migration `20261014000000_smart_jobs.sql` (staging only).

### Pending
- **App display name "Jareeye Moto"**: held for the next APK build. It is part of the native app config,
  so changing it changes the build fingerprint; it cannot go out as an over-the-air update to the
  current staging APK.
- **Privacy policy**: draft changes are in `docs/privacy-policy.html` (marked DRAFT). Published with the
  merge to main; set the effective date then.
- **Somali wording** for the new screens is a draft to be checked.

## Request a moto (staging, November 2026)
- Customers request a moto; the nearest free riders get it in waves; first to accept takes the job;
  picked up / delivered steps; rating after delivery; push notifications.

## Pilot release preparation (October–November 2026)
- 6-digit PINs with lockout, rider phone check, one rating per customer per rider, one account per phone
  number, membership (switched off), admin redesign, new live backend, daily backups.
