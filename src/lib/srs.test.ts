import test from 'node:test';
import assert from 'node:assert/strict';
import { DateTime } from 'luxon';
import {
  RATING_INTERVAL_DAYS,
  RATING_OPTIONS,
  buildDailyReviewQueue,
  computeNextSchedule,
  createInitialCardSchedule,
  formatNextReviewLabel,
  getDueCards,
  getDueDateForInterval,
  getStartOfTodayInTimezone,
  isCardDue,
  isCardDueTomorrow,
  isCardOverdue,
  normalizeTimezone,
} from './srs';

test('RATING_OPTIONS defines exact order, labels, intervals, and sub-labels', () => {
  assert.deepEqual(
    RATING_OPTIONS.map((o) => ({
      rating: o.rating,
      label: o.label,
      intervalDays: o.intervalDays,
      subLabel: o.subLabel,
    })),
    [
      { rating: 'again', label: 'Again', intervalDays: 1, subLabel: '1 day · Really bad' },
      { rating: 'hard', label: 'Hard', intervalDays: 3, subLabel: '3 days · OK-ish' },
      { rating: 'good', label: 'Good', intervalDays: 7, subLabel: '7 days · Good' },
      { rating: 'easy', label: 'Easy', intervalDays: 10, subLabel: '10 days · Really good' },
    ]
  );
});

test('normalizeTimezone validates IANA zones and falls back to UTC', () => {
  assert.equal(normalizeTimezone('America/New_York'), 'America/New_York');
  assert.equal(normalizeTimezone('Asia/Tokyo'), 'Asia/Tokyo');
  assert.equal(normalizeTimezone('Invalid/Not_A_Zone'), 'UTC');
  assert.equal(normalizeTimezone(''), 'UTC');
  assert.equal(normalizeTimezone(null), 'UTC');
});

test('createInitialCardSchedule marks new cards due at start of today in user timezone', () => {
  const now = new Date('2026-12-27T02:30:00.000Z'); // Still Dec 26 21:30 in New York, Dec 27 11:30 in Tokyo
  const nySchedule = createInitialCardSchedule('America/New_York', now);
  const tokyoSchedule = createInitialCardSchedule('Asia/Tokyo', now);

  assert.equal(
    DateTime.fromJSDate(nySchedule.nextReviewAt, { zone: 'America/New_York' }).toISO(),
    '2026-12-26T00:00:00.000-05:00'
  );
  assert.equal(
    DateTime.fromJSDate(tokyoSchedule.nextReviewAt, { zone: 'Asia/Tokyo' }).toISO(),
    '2026-12-27T00:00:00.000+09:00'
  );
  assert.equal(nySchedule.intervalDays, 0);
  assert.equal(nySchedule.lastReviewedAt, null);
  assert.equal(nySchedule.lastRating, null);
  assert.equal(nySchedule.reviewCount, 0);
  assert.equal(nySchedule.lapseCount, 0);

  assert.equal(isCardDue(nySchedule, 'America/New_York', now), true);
  assert.equal(isCardDue(tokyoSchedule, 'Asia/Tokyo', now), true);
});

test('computeNextSchedule enforces exact fixed mapping with no multiplier', () => {
  const now = new Date('2026-06-15T18:45:00.000Z');
  const zone = 'America/New_York';
  const expected = {
    again: 1,
    hard: 3,
    good: 7,
    easy: 10,
  } as const;

  assert.deepEqual(RATING_INTERVAL_DAYS, expected);

  for (const [rating, days] of Object.entries(expected) as Array<[keyof typeof expected, number]>) {
    const result = computeNextSchedule(
      { intervalDays: 10, reviewCount: 4, lapseCount: 2 },
      rating,
      zone,
      now
    );

    assert.equal(result.intervalDays, days);
    assert.equal(result.lastRating, rating);
    assert.equal(result.reviewCount, 5);
    assert.equal(result.lapseCount, rating === 'again' ? 3 : 2);
    assert.equal(
      result.nextReviewAt.getTime(),
      getDueDateForInterval(zone, days, now).getTime()
    );
    assert.equal(
      DateTime.fromJSDate(result.nextReviewAt, { zone }).hour,
      0
    );
    assert.equal(
      DateTime.fromJSDate(result.nextReviewAt, { zone }).minute,
      0
    );
  }
});

test('Again resets interval to 1 day regardless of previous interval and increments lapseCount', () => {
  const now = new Date('2026-08-10T15:00:00.000Z');
  const result = computeNextSchedule(
    { intervalDays: 10, reviewCount: 12, lapseCount: 1 },
    'again',
    'UTC',
    now
  );

  assert.equal(result.intervalDays, 1);
  assert.equal(result.lapseCount, 2);
  assert.equal(result.reviewCount, 13);
  assert.equal(result.lastRating, 'again');
  assert.equal(result.nextReviewAt.toISOString(), '2026-08-11T00:00:00.000Z');
});

test('DST transitions compute exact local midnight instead of naive 24h offset', () => {
  // Spring forward in America/Los_Angeles: 2026-03-08 (23-hour day)
  const springNow = new Date('2026-03-08T19:00:00.000Z'); // 12:00 PM PDT
  const springStart = getStartOfTodayInTimezone('America/Los_Angeles', springNow);
  const springNext = getDueDateForInterval('America/Los_Angeles', 1, springNow);

  assert.equal(
    DateTime.fromJSDate(springStart, { zone: 'America/Los_Angeles' }).toISO(),
    '2026-03-08T00:00:00.000-08:00'
  );
  assert.equal(
    DateTime.fromJSDate(springNext, { zone: 'America/Los_Angeles' }).toISO(),
    '2026-03-09T00:00:00.000-07:00'
  );
  // 23 hours elapsed between local midnights
  assert.equal((springNext.getTime() - springStart.getTime()) / (60 * 60 * 1000), 23);

  // Fall back in America/Los_Angeles: 2026-11-01 (25-hour day)
  const fallNow = new Date('2026-11-01T19:00:00.000Z'); // 11:00 AM PST
  const fallStart = getStartOfTodayInTimezone('America/Los_Angeles', fallNow);
  const fallNext = getDueDateForInterval('America/Los_Angeles', 1, fallNow);

  assert.equal(
    DateTime.fromJSDate(fallStart, { zone: 'America/Los_Angeles' }).toISO(),
    '2026-11-01T00:00:00.000-07:00'
  );
  assert.equal(
    DateTime.fromJSDate(fallNext, { zone: 'America/Los_Angeles' }).toISO(),
    '2026-11-02T00:00:00.000-08:00'
  );
  assert.equal((fallNext.getTime() - fallStart.getTime()) / (60 * 60 * 1000), 25);
});

test('isCardDue and getDueCards filter today queue accurately with overdue first', () => {
  const now = new Date('2026-12-27T14:00:00.000Z');
  const zone = 'UTC';
  const cards = [
    { id: 'legacy-missing' },
    { id: 'past-due', nextReviewAt: '2026-12-25T00:00:00.000Z' },
    { id: 'due-today', nextReviewAt: '2026-12-27T00:00:00.000Z' },
    { id: 'tomorrow', nextReviewAt: '2026-12-28T00:00:00.000Z' },
    { id: 'later', nextReviewAt: '2027-01-03T00:00:00.000Z' },
  ];

  const due = getDueCards(cards, zone, now);
  assert.deepEqual(
    due.map((c) => c.id),
    ['past-due', 'legacy-missing', 'due-today']
  );

  assert.equal(formatNextReviewLabel(null, zone, now), 'Due today');
  assert.equal(formatNextReviewLabel('2026-12-25T00:00:00.000Z', zone, now), 'Overdue');
  assert.equal(formatNextReviewLabel('2026-12-27T00:00:00.000Z', zone, now), 'Due today');
  assert.equal(formatNextReviewLabel('2026-12-28T00:00:00.000Z', zone, now), 'Due tomorrow');
  assert.equal(formatNextReviewLabel('2026-12-30T00:00:00.000Z', zone, now), 'Due in 3d');
  assert.equal(formatNextReviewLabel('2027-01-03T00:00:00.000Z', zone, now), 'Due in 7d');
});

test('buildDailyReviewQueue partitions overdue, dueToday, and tomorrow in user timezone', () => {
  // 2026-12-27T03:00:00Z is still Dec 26 22:00 EST in America/New_York
  const now = new Date('2026-12-27T03:00:00.000Z');
  const zone = 'America/New_York';
  const cards = [
    { id: 'overdue-newer', nextReviewAt: '2026-12-25T23:59:59.000-05:00' },
    { id: 'overdue-oldest', nextReviewAt: '2026-12-20T00:00:00.000-05:00' },
    { id: 'today-start', nextReviewAt: '2026-12-26T00:00:00.000-05:00' },
    { id: 'today-end', nextReviewAt: '2026-12-26T23:59:59.000-05:00' },
    { id: 'tomorrow-start', nextReviewAt: '2026-12-27T00:00:00.000-05:00' },
    { id: 'tomorrow-late', nextReviewAt: '2026-12-27T23:59:59.000-05:00' },
    { id: 'day-after', nextReviewAt: '2026-12-28T00:00:00.000-05:00' },
    { id: 'legacy-card' },
  ];

  const queue = buildDailyReviewQueue(cards, zone, now);

  assert.deepEqual(
    queue.overdue.map((c) => c.id),
    ['overdue-oldest', 'overdue-newer']
  );
  assert.deepEqual(
    queue.dueToday.map((c) => c.id),
    ['overdue-oldest', 'overdue-newer', 'today-start', 'today-end', 'legacy-card']
  );
  assert.deepEqual(
    queue.tomorrow.map((c) => c.id),
    ['tomorrow-start', 'tomorrow-late']
  );
  assert.deepEqual(queue.counts, { dueToday: 5, overdue: 2, tomorrow: 2 });

  assert.equal(isCardOverdue(cards[0], zone, now), true);
  assert.equal(isCardOverdue(cards[2], zone, now), false);
  assert.equal(isCardDue(cards[3], zone, now), true);
  assert.equal(isCardDue(cards[4], zone, now), false);
  assert.equal(isCardDueTomorrow(cards[4], zone, now), true);
  assert.equal(isCardDueTomorrow(cards[5], zone, now), true);
  assert.equal(isCardDueTomorrow(cards[6], zone, now), false);
});

import {
  DEFAULT_REVIEW_INTERVALS,
  formatIntervalDaysLabel,
  getRatingOptions,
  normalizeReviewIntervals,
  validateReviewIntervals,
} from './srs';

test('validateReviewIntervals enforces integer >= 1 and strict increasing intervals', () => {
  const valid = validateReviewIntervals({ again: 2, hard: 5, good: 12, easy: 21 });
  assert.equal(valid.valid, true);
  assert.equal(valid.error, null);
  assert.deepEqual(valid.intervals, { again: 2, hard: 5, good: 12, easy: 21 });

  // Boundary minimal increasing values 1, 2, 3, 4
  const minimal = validateReviewIntervals({ again: '1', hard: '2', good: '3', easy: '4' });
  assert.equal(minimal.valid, true);
  assert.deepEqual(minimal.intervals, { again: 1, hard: 2, good: 3, easy: 4 });

  // Zero or negative or decimal rejected
  const zeroAgain = validateReviewIntervals({ again: 0, hard: 3, good: 7, easy: 10 });
  assert.equal(zeroAgain.valid, false);
  assert.ok(zeroAgain.fieldErrors.again);

  const decimalHard = validateReviewIntervals({ again: 1, hard: 2.5, good: 7, easy: 10 });
  assert.equal(decimalHard.valid, false);
  assert.ok(decimalHard.fieldErrors.hard);

  // Equal or decreasing consecutive intervals rejected
  const equalHard = validateReviewIntervals({ again: 3, hard: 3, good: 7, easy: 10 });
  assert.equal(equalHard.valid, false);
  assert.match(equalHard.error ?? '', /increase by at least 1 day/i);
  assert.ok(equalHard.fieldErrors.hard);

  const lowerEasy = validateReviewIntervals({ again: 1, hard: 4, good: 8, easy: 7 });
  assert.equal(lowerEasy.valid, false);
  assert.ok(lowerEasy.fieldErrors.easy);

  // normalizeReviewIntervals falls back cleanly
  assert.deepEqual(normalizeReviewIntervals(undefined), DEFAULT_REVIEW_INTERVALS);
  assert.deepEqual(normalizeReviewIntervals({ again: 5, hard: 2, good: 7, easy: 10 }), DEFAULT_REVIEW_INTERVALS);
});

test('getRatingOptions and computeNextSchedule apply custom user intervals with singular/plural labels', () => {
  const custom = { again: 1, hard: 5, good: 14, easy: 30 };
  const options = getRatingOptions(custom);
  assert.equal(formatIntervalDaysLabel(1), '1 day');
  assert.equal(formatIntervalDaysLabel(5), '5 days');
  assert.deepEqual(
    options.map((o) => o.subLabel),
    [
      '1 day · Really bad',
      '5 days · OK-ish',
      '14 days · Good',
      '30 days · Really good',
    ]
  );

  const now = new Date('2026-06-15T18:45:00.000Z');
  const zone = 'America/New_York';
  const res = computeNextSchedule({ intervalDays: 3, reviewCount: 2, lapseCount: 0 }, 'easy', zone, now, custom);
  assert.equal(res.intervalDays, 30);
  assert.equal(res.lastRating, 'easy');
  assert.equal(res.nextReviewAt.getTime(), getDueDateForInterval(zone, 30, now).getTime());
});

