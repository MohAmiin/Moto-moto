// Membership plan helpers (src/lib/membership-plans.ts): plan names by language, plan lengths, and the
// free period's date (the end of a day in Hargeisa, UTC+3).
import assert from 'node:assert/strict';
import test from 'node:test';

import { dayEat, endOfDayEat, planLength, planName } from '../src/lib/membership-plans.ts';

const t = (key, vars = {}) => `${key}${vars.n != null ? `:${vars.n}` : ''}`;

test('plan length: days, one day, or hours', () => {
  assert.equal(planLength(24, t), 'mem.lenDay');
  assert.equal(planLength(168, t), 'mem.lenDays:7');
  assert.equal(planLength(720, t), 'mem.lenDays:30');
  assert.equal(planLength(6, t), 'mem.lenHours:6');
  assert.equal(planLength(36, t), 'mem.lenHours:36');
});

test('plan name: Somali in Somali, English otherwise, either when one is missing', () => {
  const p = { name_en: 'Weekly', name_so: 'Toddobaadle' };
  assert.equal(planName(p, 'so'), 'Toddobaadle');
  assert.equal(planName(p, 'en'), 'Weekly');
  assert.equal(planName(p, 'ar'), 'Weekly');
  assert.equal(planName({ plan_name_en: 'Monthly', plan_name_so: 'Bille' }, 'so'), 'Bille');
  assert.equal(planName({ plan_name_en: 'Monthly', plan_name_so: null }, 'so'), 'Monthly');
  assert.equal(planName({}, 'en'), null);
});

test('free period: a date means the end of that day in Hargeisa', () => {
  assert.equal(endOfDayEat('2027-01-15'), '2027-01-15T20:59:59.000Z');
  assert.equal(endOfDayEat(' 2027-01-15 '), '2027-01-15T20:59:59.000Z');
  assert.equal(dayEat('2027-01-15T20:59:59.000Z'), '2027-01-15');
  // Round trip.
  assert.equal(dayEat(endOfDayEat('2026-12-31')), '2026-12-31');
});

test('free period: only real dates', () => {
  for (const bad of ['', '15/01/2027', '2027-1-15', '2027-02-30', '2027-13-01', 'tomorrow']) {
    assert.equal(endOfDayEat(bad), null, bad);
  }
  assert.equal(dayEat(null), '');
});
