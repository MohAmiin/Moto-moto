// Dates with month names (src/lib/dates.ts): Somali month names built in the app, others from the system.
import assert from 'node:assert/strict';
import test from 'node:test';

import { SO_MONTHS, formatDate } from '../src/lib/dates.ts';

// Local times, so the result doesn't depend on the computer's time zone.
const jan1 = new Date(2027, 0, 1, 14, 5, 9);
const dec31 = new Date(2026, 11, 31, 9, 0, 0);

test('Somali: full month names, day first, 24-hour time', () => {
  assert.equal(formatDate(jan1, 'so-SO', { day: 'numeric', month: 'short', year: 'numeric' }), '1 Janaayo 2027');
  assert.equal(formatDate(jan1, 'so-SO', { day: 'numeric', month: 'long', year: 'numeric' }), '1 Janaayo 2027');
  assert.equal(formatDate(dec31, 'so-SO', { day: 'numeric', month: 'short' }), '31 Desembar');
  assert.equal(formatDate(jan1, 'so-SO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }), '1 Janaayo 2027, 14:05');
  assert.equal(formatDate(dec31, 'so-SO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }), '31 Desembar, 09:00:00');
  assert.equal(formatDate(jan1.toISOString(), 'so-SO', { day: 'numeric', month: 'short' }), '1 Janaayo');
});

test('Somali: twelve months in order', () => {
  assert.equal(SO_MONTHS.length, 12);
  assert.deepEqual(
    Array.from({ length: 12 }, (_, m) => formatDate(new Date(2027, m, 15), 'so-SO', { month: 'long' })),
    [...SO_MONTHS],
  );
});

test('other languages: the system formatting, unchanged', () => {
  const opts = { day: 'numeric', month: 'short', year: 'numeric' };
  assert.equal(formatDate(jan1, 'en-GB', opts), jan1.toLocaleDateString('en-GB', opts));
  const withTime = { ...opts, hour: '2-digit', minute: '2-digit' };
  assert.equal(formatDate(jan1, 'en-GB', withTime), jan1.toLocaleString('en-GB', withTime));
});
