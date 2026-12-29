import assert from 'node:assert/strict';
import test from 'node:test';
import type { Flashcard } from './flashcards.ts';
import {
  buildDailyReviewQueue,
  computeNextSchedule,
  RATING_OPTIONS,
} from './srs.ts';
import { buildDeckStudyQueue, computeSessionProgress } from './studySession.ts';

function makeCard(overrides: Partial<Flashcard> & { id: string }): Flashcard {
  return {
    question: `Q ${overrides.id}`,
    answer: `A ${overrides.id}`,
    createdAt: '2026-12-01T12:00:00.000Z',
    nextReviewAt: '2026-12-26T05:00:00.000Z',
    intervalDays: 0,
    lastReviewedAt: null,
    lastRating: null,
    reviewCount: 0,
    lapseCount: 0,
    ...overrides,
  };
}

test('buildDeckStudyQueue due mode returns only overdue/due-today cards with overdue first', () => {
  const zone = 'America/New_York';
  const now = new Date('2026-12-26T15:00:00.000Z'); // 10:00 AM EST

  const cards = [
    makeCard({ id: 'future-7d', nextReviewAt: '2027-01-02T05:00:00.000Z', intervalDays: 7 }),
    makeCard({ id: 'due-today', nextReviewAt: '2026-12-26T05:00:00.000Z' }),
    makeCard({ id: 'tomorrow', nextReviewAt: '2026-12-27T05:00:00.000Z', intervalDays: 1 }),
    makeCard({ id: 'overdue', nextReviewAt: '2026-12-24T05:00:00.000Z', intervalDays: 1 }),
  ];

  const result = buildDeckStudyQueue(cards, 'due', zone, { now });
  assert.equal(result.error, undefined);
  assert.deepEqual(
    result.cards.map((c) => c.id),
    ['overdue', 'due-today']
  );
});

test('buildDeckStudyQueue due mode rejects focusing a non-due card and handles 0 due', () => {
  const zone = 'America/New_York';
  const now = new Date('2026-12-26T15:00:00.000Z');

  const cards = [
    makeCard({ id: 'tomorrow', nextReviewAt: '2026-12-27T05:00:00.000Z', intervalDays: 1 }),
    makeCard({ id: 'later', nextReviewAt: '2027-01-02T05:00:00.000Z', intervalDays: 7 }),
  ];

  const emptyDue = buildDeckStudyQueue(cards, 'due', zone, { now });
  assert.deepEqual(emptyDue.cards, []);
  assert.equal(emptyDue.error, undefined);

  const focusedFuture = buildDeckStudyQueue(cards, 'due', zone, {
    focusCardId: 'tomorrow',
    now,
  });
  assert.deepEqual(focusedFuture.cards, []);
  assert.ok(focusedFuture.error?.includes('Due tomorrow'));
});

test('buildDeckStudyQueue all mode returns every card regardless of schedule and supports empty deck', () => {
  const zone = 'America/New_York';
  const now = new Date('2026-12-26T15:00:00.000Z');

  assert.deepEqual(buildDeckStudyQueue([], 'all', zone, { now }).cards, []);

  const cards = [
    makeCard({ id: 'due-today', nextReviewAt: '2026-12-26T05:00:00.000Z' }),
    makeCard({ id: 'tomorrow', nextReviewAt: '2026-12-27T05:00:00.000Z', intervalDays: 1 }),
    makeCard({ id: 'future-10d', nextReviewAt: '2027-01-05T05:00:00.000Z', intervalDays: 10 }),
  ];

  const all = buildDeckStudyQueue(cards, 'all', zone, { now });
  assert.deepEqual(
    all.cards.map((c) => c.id),
    ['due-today', 'tomorrow', 'future-10d']
  );

  const focused = buildDeckStudyQueue(cards, 'all', zone, { focusCardId: 'future-10d', now });
  assert.deepEqual(
    focused.cards.map((c) => c.id),
    ['future-10d', 'due-today', 'tomorrow']
  );
});

test('rating a non-due card from Review All overwrites schedule from today and updates Study tab counts', () => {
  const zone = 'America/New_York';
  const now = new Date('2026-12-26T15:00:00.000Z');

  const initialCards = [
    makeCard({ id: 'due-1', nextReviewAt: '2026-12-26T05:00:00.000Z', reviewCount: 1, lapseCount: 0 }),
    makeCard({ id: 'tomorrow-1', nextReviewAt: '2026-12-27T05:00:00.000Z', intervalDays: 1, reviewCount: 2, lapseCount: 1 }),
    makeCard({ id: 'future-1', nextReviewAt: '2027-01-02T05:00:00.000Z', intervalDays: 7, reviewCount: 3, lapseCount: 0 }),
  ];

  const before = buildDailyReviewQueue(initialCards, zone, now).counts;
  assert.deepEqual(before, { dueToday: 1, overdue: 0, tomorrow: 1 });

  // Verify fixed rating mapping is unchanged
  assert.deepEqual(
    RATING_OPTIONS.map((o) => [o.rating, o.label, o.intervalDays]),
    [
      ['again', 'Again', 1],
      ['hard', 'Hard', 3],
      ['good', 'Good', 7],
      ['easy', 'Easy', 10],
    ]
  );

  // Rate tomorrow-1 as Good (7d) -> leaves tomorrow queue
  const goodUpdate = computeNextSchedule(initialCards[1], 'good', zone, now);
  assert.equal(goodUpdate.intervalDays, 7);
  assert.equal(goodUpdate.lastRating, 'good');
  assert.equal(goodUpdate.reviewCount, 3);
  assert.equal(goodUpdate.lapseCount, 1);

  // Rate future-1 as Again (1d) -> resets to tomorrow and increments lapseCount
  const againUpdate = computeNextSchedule(initialCards[2], 'again', zone, now);
  assert.equal(againUpdate.intervalDays, 1);
  assert.equal(againUpdate.lastRating, 'again');
  assert.equal(againUpdate.reviewCount, 4);
  assert.equal(againUpdate.lapseCount, 1);
  assert.equal(againUpdate.nextReviewAt.toISOString(), '2026-12-27T05:00:00.000Z');

  // Rate due-1 as Easy (10d) -> leaves dueToday queue
  const easyUpdate = computeNextSchedule(initialCards[0], 'easy', zone, now);
  assert.equal(easyUpdate.intervalDays, 10);
  assert.equal(easyUpdate.nextReviewAt.toISOString(), '2027-01-05T05:00:00.000Z');

  const updatedCards = [
    { ...initialCards[0], nextReviewAt: easyUpdate.nextReviewAt.toISOString(), intervalDays: easyUpdate.intervalDays },
    { ...initialCards[1], nextReviewAt: goodUpdate.nextReviewAt.toISOString(), intervalDays: goodUpdate.intervalDays },
    { ...initialCards[2], nextReviewAt: againUpdate.nextReviewAt.toISOString(), intervalDays: againUpdate.intervalDays },
  ];

  const after = buildDailyReviewQueue(updatedCards, zone, now).counts;
  assert.deepEqual(after, { dueToday: 0, overdue: 0, tomorrow: 1 });
});

test('computeSessionProgress computes clamped positions and percentages', () => {
  assert.deepEqual(computeSessionProgress(0, 3, 3), { currentPosition: 1, progressPercent: 0 });
  assert.deepEqual(computeSessionProgress(1, 2, 3), { currentPosition: 2, progressPercent: (1 / 3) * 100 });
  assert.deepEqual(computeSessionProgress(3, 0, 3), { currentPosition: 3, progressPercent: 100 });
  assert.deepEqual(computeSessionProgress(0, 0, 0), { currentPosition: 0, progressPercent: 100 });
});
