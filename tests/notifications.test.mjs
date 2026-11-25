// Notification helpers (src/lib/notification-text.ts): language choice, text checks, screens per
// audience, the 3-a-day quota and the "wait a day after an update" reminder.
import assert from 'node:assert/strict';
import test from 'node:test';

import { hoursUntilBroadcastOk, pickText, quota, targetsFor, textProblem } from '../src/lib/notification-text.ts';

const both = { title_en: 'Hi', body_en: 'Body', title_so: 'Salaan', body_so: 'Qoraal' };
const enOnly = { title_en: 'Hi', body_en: 'Body', title_so: null, body_so: null };
const soOnly = { title_en: null, body_en: null, title_so: 'Salaan', body_so: 'Qoraal' };

test('reader language first, the other language when only one was written', () => {
  assert.deepEqual(pickText(both, 'so'), { title: 'Salaan', body: 'Qoraal' });
  assert.deepEqual(pickText(both, 'en'), { title: 'Hi', body: 'Body' });
  assert.deepEqual(pickText(enOnly, 'so'), { title: 'Hi', body: 'Body' });
  assert.deepEqual(pickText(soOnly, 'ar'), { title: 'Salaan', body: 'Qoraal' });
});

test('text checks: at least one language, each complete, within limits', () => {
  assert.equal(textProblem(both), null);
  assert.equal(textProblem(enOnly), null);
  assert.equal(textProblem({ title_en: ' ', body_en: '', title_so: '', body_so: null }), 'empty');
  assert.equal(textProblem({ ...enOnly, title_so: 'Salaan' }), 'half');
  assert.equal(textProblem({ ...enOnly, title_en: 'x'.repeat(81) }), 'long');
  assert.equal(textProblem({ ...enOnly, body_en: 'x'.repeat(501) }), 'long');
});

test('screens fit the audience', () => {
  assert.deepEqual(targetsFor('customers'), ['request']);
  assert.deepEqual(targetsFor('riders_ending'), ['membership', 'messages']);
  assert.deepEqual(targetsFor('everyone'), []);
});

test('quota: 3 in any 24 hours, next allowed 24 h after the oldest of the last 3', () => {
  const now = Date.UTC(2026, 10, 25, 12);
  const h = (n) => new Date(now - n * 3_600_000).toISOString();
  assert.deepEqual(quota([h(1), h(30)], now), { used: 1, left: 2, nextAt: null });
  const full = quota([h(1), h(5), h(20), h(40)], now);
  assert.equal(full.left, 0);
  assert.equal(full.nextAt.toISOString(), new Date(now + 4 * 3_600_000).toISOString());
});

test('update reminder: hours left until a day after the update', () => {
  const now = Date.UTC(2026, 10, 25, 12);
  assert.equal(hoursUntilBroadcastOk(new Date(now - 5 * 3_600_000), now), 19);
  assert.equal(hoursUntilBroadcastOk(new Date(now - 25 * 3_600_000), now), null);
  assert.equal(hoursUntilBroadcastOk(null, now), null);
});
