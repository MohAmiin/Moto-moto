// Display rules (src/lib/estimates.ts): the ETA estimate and when a rider shows "New" instead of stars.
import assert from 'node:assert/strict';
import test from 'node:test';

import { MIN_RATINGS, minutesAway, shownRating } from '../src/lib/estimates.ts';

test('ETA: straight line × 1.3 at 25 km/h, rounded up, at least 1 minute', () => {
  assert.equal(minutesAway(null), null);
  assert.equal(minutesAway(undefined), null);
  assert.equal(minutesAway(0), 1);
  assert.equal(minutesAway(0.1), 1); // 0.31 min
  assert.equal(minutesAway(0.6), 2); // 1.87 min
  assert.equal(minutesAway(1), 4); // 3.12 min
  assert.equal(minutesAway(2), 7); // 6.24 min
  assert.equal(minutesAway(5), 16); // 15.6 min
});

test('rating: "New" until the rider has enough ratings, then one decimal', () => {
  assert.equal(MIN_RATINGS, 5);
  assert.equal(shownRating(null, 0), null);
  assert.equal(shownRating(5, 1), null);
  assert.equal(shownRating(4.5, 4), null);
  assert.equal(shownRating(4.5, 5), '4.5');
  assert.equal(shownRating('4.666', 10), '4.7');
  assert.equal(shownRating(null, 5), null);
});
