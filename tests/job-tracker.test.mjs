// Smart pickup and delivery rules (src/lib/job-tracker.ts): prompts, auto-confirm, drift, passing by,
// the no-drop-off stop, "Not yet", and the distance count.
import assert from 'node:assert/strict';
import test from 'node:test';

import { DEFAULT_JOB_SETTINGS, JobTracker, metres } from '../src/lib/job-tracker.ts';

const PICKUP = { lat: 9.56, lng: 44.065 };
const DROPOFF = { lat: 9.569, lng: 44.065 }; // 1 km north
const M = 1 / 111_320; // degrees of latitude per metre

const north = (p, m) => ({ lat: p.lat + m * M, lng: p.lng });
const S = DEFAULT_JOB_SETTINGS;

/** Feeds a fix every `every` seconds from t0 for `seconds`, at `where(t)`; returns the next time. */
function feed(tr, t0, seconds, where, { every = 5, accuracy = 10, speed = 0 } = {}) {
  let t = t0;
  for (; t < t0 + seconds * 1000; t += every * 1000) tr.addFix({ ...where(t), accuracy, speed, time: t });
  return t;
}

test('metres is about right', () => {
  assert.ok(Math.abs(metres(PICKUP, DROPOFF) - 1000) < 5);
});

test('pickup: prompt after a minute at the spot, auto-confirm 5 minutes later', () => {
  const tr = new JobTracker(S, { status: 'accepted', pickup: PICKUP, dropoff: DROPOFF });
  let t = feed(tr, 0, 55, () => north(PICKUP, 20));
  assert.equal(tr.evaluate(t).prompt, null, 'not before a minute');
  t = feed(tr, t, 10, () => north(PICKUP, 20));
  const d = tr.evaluate(t);
  assert.equal(d.prompt, 'picked_up');
  assert.equal(d.auto, null);
  assert.ok(d.autoInSeconds > 290 && d.autoInSeconds <= 300);
  t = feed(tr, t, 300, () => north(PICKUP, 25));
  assert.equal(tr.evaluate(t).auto, 'picked_up');
});

test('one reading at the spot never prompts or confirms', () => {
  const tr = new JobTracker(S, { status: 'accepted', pickup: PICKUP, dropoff: DROPOFF });
  tr.addFix({ ...PICKUP, accuracy: 5, time: 0 });
  assert.equal(tr.evaluate(1000).prompt, null);
  assert.equal(tr.evaluate(400_000).auto, null, 'and the fix is stale later');
});

test('riding past the pickup does not prompt', () => {
  const tr = new JobTracker(S, { status: 'accepted', pickup: PICKUP, dropoff: DROPOFF });
  // 10 m/s straight past: inside 60 m for ~12 s only.
  const t = feed(tr, 0, 120, (t) => north(PICKUP, -300 + (t / 1000) * 10), { speed: 10 });
  assert.equal(tr.evaluate(t).prompt, null);
});

test('drift just outside the circle keeps the visit (hysteresis), far drift ends it', () => {
  const tr = new JobTracker(S, { status: 'accepted', pickup: PICKUP, dropoff: DROPOFF });
  let t = feed(tr, 0, 30, () => north(PICKUP, 30));
  t = feed(tr, t, 15, () => north(PICKUP, 85)); // drift to 85 m (< 60 + 40)
  t = feed(tr, t, 20, () => north(PICKUP, 30));
  assert.equal(tr.evaluate(t).prompt, 'picked_up', 'clock kept running through drift');

  const tr2 = new JobTracker(S, { status: 'accepted', pickup: PICKUP, dropoff: DROPOFF });
  let u = feed(tr2, 0, 40, () => north(PICKUP, 30));
  u = feed(tr2, u, 5, () => north(PICKUP, 150));
  u = feed(tr2, u, 30, () => north(PICKUP, 30));
  assert.equal(tr2.evaluate(u).prompt, null, 'left and came back: clock restarted');
});

test('inaccurate fixes are ignored', () => {
  const tr = new JobTracker(S, { status: 'accepted', pickup: PICKUP, dropoff: DROPOFF });
  const t = feed(tr, 0, 120, () => PICKUP, { accuracy: 80 });
  assert.equal(tr.evaluate(t).prompt, null);
  assert.equal(tr.latestFix, null);
});

test('"Not yet" hides the prompt for the snooze and stops auto-confirm at this stop', () => {
  const tr = new JobTracker(S, { status: 'accepted', pickup: PICKUP, dropoff: DROPOFF });
  let t = feed(tr, 0, 65, () => PICKUP);
  assert.equal(tr.evaluate(t).prompt, 'picked_up');
  tr.dismiss(t);
  t = feed(tr, t, 290, () => PICKUP);
  assert.equal(tr.evaluate(t).prompt, null, 'hidden for 5 minutes');
  t = feed(tr, t, 600, () => PICKUP);
  const d = tr.evaluate(t);
  assert.equal(d.prompt, 'picked_up', 'shows again after the snooze');
  assert.equal(d.auto, null, 'but never auto-confirms after Not yet');
});

test('auto-confirm needs GPS to keep reporting', () => {
  const tr = new JobTracker(S, { status: 'accepted', pickup: PICKUP, dropoff: DROPOFF });
  let t = feed(tr, 0, 70, () => PICKUP);
  t += 200_000; // no fixes for 200 s
  t = feed(tr, t, 100, () => PICKUP);
  assert.equal(tr.evaluate(t).auto, null);
});

test('delivery at a drop-off: same rules, after pickup', () => {
  const tr = new JobTracker(S, { status: 'accepted', pickup: PICKUP, dropoff: DROPOFF });
  let t = feed(tr, 0, 70, () => PICKUP);
  tr.setJob({ status: 'picked_up', pickup: PICKUP, dropoff: DROPOFF });
  assert.equal(tr.evaluate(t).prompt, null, 'pickup visit forgotten');
  t = feed(tr, t, 100, (x) => north(PICKUP, Math.min(1000, ((x - 70_000) / 1000) * 10)), { speed: 10 });
  t = feed(tr, t, 65, () => north(DROPOFF, -10));
  assert.equal(tr.evaluate(t).prompt, 'delivered');
  t = feed(tr, t, 300, () => north(DROPOFF, -10));
  assert.equal(tr.evaluate(t).auto, 'delivered');
});

test('no drop-off: prompt only after 300 m away and 2 minutes stopped; never auto', () => {
  const job = { status: 'picked_up', pickup: PICKUP, dropoff: null };
  const tr = new JobTracker(S, job);
  // Stopped at the pickup for 5 minutes: not away yet.
  let t = feed(tr, 0, 300, () => north(PICKUP, 10));
  assert.equal(tr.evaluate(t).prompt, null, 'never at the pickup');
  // Ride 250 m and stop: not far enough.
  t = feed(tr, t, 25, (x) => north(PICKUP, 10 + ((x - 300_000) / 1000) * 10), { speed: 10 });
  t = feed(tr, t, 180, () => north(PICKUP, 250));
  assert.equal(tr.evaluate(t).prompt, null, '250 m is not away');
  // On to 600 m, stop 110 s: not yet; 2 minutes: yes.
  t = feed(tr, t, 35, (x) => north(PICKUP, 250 + ((x - 505_000) / 1000) * 10), { speed: 10 });
  t = feed(tr, t, 110, () => north(PICKUP, 600));
  assert.equal(tr.evaluate(t).prompt, null);
  t = feed(tr, t, 15, () => north(PICKUP, 610));
  const d = tr.evaluate(t);
  assert.equal(d.prompt, 'delivered');
  assert.equal(d.noDropoffStop, true);
  assert.equal(d.auto, null);
  t = feed(tr, t, 1200, () => north(PICKUP, 610));
  assert.equal(tr.evaluate(t).auto, null, 'still never auto');
});

test('no drop-off: Not yet hides it for 5 minutes', () => {
  const tr = new JobTracker(S, { status: 'picked_up', pickup: PICKUP, dropoff: null });
  let t = feed(tr, 0, 60, (x) => north(PICKUP, (x / 1000) * 10), { speed: 10 });
  t = feed(tr, t, 125, () => north(PICKUP, 600));
  assert.equal(tr.evaluate(t).prompt, 'delivered');
  tr.dismiss(t);
  t = feed(tr, t, 290, () => north(PICKUP, 600));
  assert.equal(tr.evaluate(t).prompt, null);
  t = feed(tr, t, 15, () => north(PICKUP, 600));
  assert.equal(tr.evaluate(t).prompt, 'delivered');
});

test('distance: counts real moves, ignores jitter and jumps, survives a restart', () => {
  const tr = new JobTracker(S, { status: 'accepted', pickup: PICKUP, dropoff: DROPOFF });
  // 10 minutes of jitter (±5 m) at one spot.
  let t = feed(tr, 0, 600, (x) => north(PICKUP, (x / 5000) % 2 ? 5 : -5));
  assert.equal(tr.distanceKm, 0);
  // A GPS jump of 2 km in 5 s.
  tr.addFix({ ...north(PICKUP, 2000), accuracy: 10, time: t });
  t += 5000;
  assert.equal(tr.distanceKm, 0);
  // Ride 1 km north at 10 m/s.
  t = feed(tr, t, 101, (x) => north(PICKUP, -5 + ((x - 605_000) / 1000) * 10), { speed: 10 });
  assert.ok(Math.abs(tr.distanceKm - 1.0) < 0.03, `about 1 km, got ${tr.distanceKm}`);

  const again = new JobTracker(S, { status: 'accepted', pickup: PICKUP, dropoff: DROPOFF }, tr.snapshot());
  assert.equal(again.distanceKm, tr.distanceKm);
});

test('distance: a move confirmed by the next fix counts (app was closed on the way)', () => {
  const tr = new JobTracker(S, { status: 'accepted', pickup: PICKUP, dropoff: DROPOFF });
  tr.addFix({ ...PICKUP, accuracy: 10, time: 0 });
  tr.addFix({ ...north(PICKUP, 1000), accuracy: 10, time: 5000 });
  assert.equal(tr.distanceKm, 0, 'one fix is not enough');
  tr.addFix({ ...north(PICKUP, 1010), accuracy: 10, time: 10_000 });
  assert.ok(Math.abs(tr.distanceKm - 1.01) < 0.02, `got ${tr.distanceKm}`);
});
