import { DateTime, IANAZone } from 'luxon';

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

export interface ReviewIntervals {
  again: number;
  hard: number;
  good: number;
  easy: number;
}

export const RATING_ORDER: readonly ReviewRating[] = ['again', 'hard', 'good', 'easy'];

export const MAX_REVIEW_INTERVAL_DAYS = 3650;

export const DEFAULT_REVIEW_INTERVALS: Readonly<ReviewIntervals> = {
  again: 1,
  hard: 3,
  good: 7,
  easy: 10,
};

export const RATING_INTERVAL_DAYS: Record<ReviewRating, number> = {
  ...DEFAULT_REVIEW_INTERVALS,
};

export interface RatingOption {
  rating: ReviewRating;
  label: string;
  intervalDays: number;
  shortInterval: string;
  subLabel: string;
}

export function formatIntervalDaysLabel(days: number): string {
  return days === 1 ? '1 day' : `${days} days`;
}

function parseStrictPositiveInt(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 1) return null;
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number.parseInt(trimmed, 10);
    if (!Number.isSafeInteger(parsed) || parsed < 1) return null;
    return parsed;
  }
  return null;
}

export interface ReviewIntervalsValidationResult {
  valid: boolean;
  intervals: ReviewIntervals | null;
  error: string | null;
  fieldErrors: Partial<Record<ReviewRating, string>>;
}

export function validateReviewIntervals(raw: unknown): ReviewIntervalsValidationResult {
  if (!raw || typeof raw !== 'object') {
    return {
      valid: false,
      intervals: null,
      error: 'Intervals must be whole numbers of at least 1 day.',
      fieldErrors: {
        again: 'Enter a whole number ≥ 1',
        hard: 'Enter a whole number ≥ 1',
        good: 'Enter a whole number ≥ 1',
        easy: 'Enter a whole number ≥ 1',
      },
    };
  }

  const record = raw as Record<string, unknown>;
  const parsed: Partial<ReviewIntervals> = {};
  const fieldErrors: Partial<Record<ReviewRating, string>> = {};
  let hasIntegerError = false;
  let hasMaxError = false;

  for (const key of RATING_ORDER) {
    const num = parseStrictPositiveInt(record[key]);
    if (num === null) {
      fieldErrors[key] = 'Must be a whole number ≥ 1 day';
      hasIntegerError = true;
    } else if (num > MAX_REVIEW_INTERVAL_DAYS) {
      fieldErrors[key] = `Must be ${MAX_REVIEW_INTERVAL_DAYS} days or fewer`;
      hasMaxError = true;
    } else {
      parsed[key] = num;
    }
  }

  if (hasIntegerError) {
    return {
      valid: false,
      intervals: null,
      error: 'All intervals must be whole numbers of at least 1 day.',
      fieldErrors,
    };
  }

  if (hasMaxError) {
    return {
      valid: false,
      intervals: null,
      error: `Intervals cannot exceed ${MAX_REVIEW_INTERVAL_DAYS.toLocaleString()} days.`,
      fieldErrors,
    };
  }

  const candidate: ReviewIntervals = {
    again: parsed.again!,
    hard: parsed.hard!,
    good: parsed.good!,
    easy: parsed.easy!,
  };

  let orderError: string | null = null;
  if (candidate.hard < candidate.again + 1) {
    fieldErrors.hard = `Must be at least ${candidate.again + 1}`;
    orderError = 'Intervals must increase by at least 1 day (Again < Hard < Good < Easy).';
  }
  if (candidate.good < candidate.hard + 1) {
    fieldErrors.good = `Must be at least ${candidate.hard + 1}`;
    orderError = 'Intervals must increase by at least 1 day (Again < Hard < Good < Easy).';
  }
  if (candidate.easy < candidate.good + 1) {
    fieldErrors.easy = `Must be at least ${candidate.good + 1}`;
    orderError = 'Intervals must increase by at least 1 day (Again < Hard < Good < Easy).';
  }

  if (orderError) {
    return {
      valid: false,
      intervals: null,
      error: orderError,
      fieldErrors,
    };
  }

  return {
    valid: true,
    intervals: candidate,
    error: null,
    fieldErrors: {},
  };
}

export function normalizeReviewIntervals(raw?: unknown): ReviewIntervals {
  const result = validateReviewIntervals(raw);
  return result.valid && result.intervals ? result.intervals : { ...DEFAULT_REVIEW_INTERVALS };
}

export function areReviewIntervalsEqual(a: ReviewIntervals, b: ReviewIntervals): boolean {
  return (
    a.again === b.again &&
    a.hard === b.hard &&
    a.good === b.good &&
    a.easy === b.easy
  );
}

export function getRatingOptions(
  intervals: ReviewIntervals = DEFAULT_REVIEW_INTERVALS
): RatingOption[] {
  const safe = normalizeReviewIntervals(intervals);
  return [
    {
      rating: 'again',
      label: 'Again',
      intervalDays: safe.again,
      shortInterval: `${safe.again}d`,
      subLabel: `${formatIntervalDaysLabel(safe.again)} · Really bad`,
    },
    {
      rating: 'hard',
      label: 'Hard',
      intervalDays: safe.hard,
      shortInterval: `${safe.hard}d`,
      subLabel: `${formatIntervalDaysLabel(safe.hard)} · OK-ish`,
    },
    {
      rating: 'good',
      label: 'Good',
      intervalDays: safe.good,
      shortInterval: `${safe.good}d`,
      subLabel: `${formatIntervalDaysLabel(safe.good)} · Good`,
    },
    {
      rating: 'easy',
      label: 'Easy',
      intervalDays: safe.easy,
      shortInterval: `${safe.easy}d`,
      subLabel: `${formatIntervalDaysLabel(safe.easy)} · Really good`,
    },
  ];
}

export const RATING_OPTIONS: readonly RatingOption[] = getRatingOptions(DEFAULT_REVIEW_INTERVALS);

export interface CardScheduleIso {
  nextReviewAt: string;
  intervalDays: number;
  lastReviewedAt: string | null;
  lastRating: ReviewRating | null;
  reviewCount: number;
  lapseCount: number;
}

export interface ComputedScheduleUpdate {
  nextReviewAt: Date;
  intervalDays: number;
  lastReviewedAt: Date;
  lastRating: ReviewRating;
  reviewCount: number;
  lapseCount: number;
}

export function isValidRating(value: unknown): value is ReviewRating {
  return value === 'again' || value === 'hard' || value === 'good' || value === 'easy';
}

export function normalizeTimezone(timezone?: string | null): string {
  if (typeof timezone === 'string') {
    const trimmed = timezone.trim();
    if (trimmed.length > 0 && trimmed.length <= 100 && IANAZone.isValidZone(trimmed)) {
      return trimmed;
    }
  }
  return 'UTC';
}

export function detectUserTimezone(): string {
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return normalizeTimezone(detected);
  } catch {
    return 'UTC';
  }
}

export interface DayBoundaries {
  startOfToday: Date;
  endOfToday: Date;
  startOfTomorrow: Date;
  endOfTomorrow: Date;
  startOfDayAfterTomorrow: Date;
}

export function getDayBoundaries(timezone: string, now: Date = new Date()): DayBoundaries {
  const zone = normalizeTimezone(timezone);
  const startOfToday = DateTime.fromJSDate(now, { zone }).startOf('day');
  const endOfToday = startOfToday.endOf('day');
  const startOfTomorrow = startOfToday.plus({ days: 1 });
  const endOfTomorrow = startOfTomorrow.endOf('day');
  const startOfDayAfterTomorrow = startOfToday.plus({ days: 2 });

  return {
    startOfToday: startOfToday.toJSDate(),
    endOfToday: endOfToday.toJSDate(),
    startOfTomorrow: startOfTomorrow.toJSDate(),
    endOfTomorrow: endOfTomorrow.toJSDate(),
    startOfDayAfterTomorrow: startOfDayAfterTomorrow.toJSDate(),
  };
}

function parseDueMs(nextReviewAt?: string | Date | null): number | null {
  if (!nextReviewAt) {
    return null;
  }
  const ms = nextReviewAt instanceof Date ? nextReviewAt.getTime() : Date.parse(nextReviewAt);
  return Number.isNaN(ms) ? null : ms;
}

export function getStartOfTodayInTimezone(timezone: string, now: Date = new Date()): Date {
  return getDayBoundaries(timezone, now).startOfToday;
}

export function getTodayDateKey(timezone: string, now: Date = new Date()): string {
  const zone = normalizeTimezone(timezone);
  const iso = DateTime.fromJSDate(now, { zone }).toISODate();
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return iso;
  }
  return new Date(now).toISOString().slice(0, 10);
}

export function getDueDateForInterval(
  timezone: string,
  intervalDays: number,
  now: Date = new Date()
): Date {
  const zone = normalizeTimezone(timezone);
  return DateTime.fromJSDate(now, { zone })
    .startOf('day')
    .plus({ days: intervalDays })
    .toJSDate();
}

export function createInitialCardSchedule(
  timezone: string,
  now: Date = new Date()
): {
  nextReviewAt: Date;
  intervalDays: number;
  lastReviewedAt: null;
  lastRating: null;
  reviewCount: number;
  lapseCount: number;
} {
  return {
    nextReviewAt: getStartOfTodayInTimezone(timezone, now),
    intervalDays: 0,
    lastReviewedAt: null,
    lastRating: null,
    reviewCount: 0,
    lapseCount: 0,
  };
}

export function createInitialCardScheduleIso(
  timezone: string,
  now: Date = new Date()
): CardScheduleIso {
  const initial = createInitialCardSchedule(timezone, now);
  return {
    nextReviewAt: initial.nextReviewAt.toISOString(),
    intervalDays: initial.intervalDays,
    lastReviewedAt: null,
    lastRating: null,
    reviewCount: 0,
    lapseCount: 0,
  };
}

/**
 * Computes the next fixed-interval SRS state in the user's IANA timezone using
 * the user's configured review intervals (default Again=1d, Hard=3d, Good=7d, Easy=10d).
 * "Again" sets intervalDays to intervals.again regardless of previous interval and increments lapseCount.
 */
export function computeNextSchedule(
  current: { reviewCount?: number; lapseCount?: number; intervalDays?: number },
  rating: ReviewRating,
  timezone: string,
  now: Date = new Date(),
  intervals: ReviewIntervals = DEFAULT_REVIEW_INTERVALS
): ComputedScheduleUpdate {
  const safeIntervals = normalizeReviewIntervals(intervals);
  const intervalDays = safeIntervals[rating];
  const prevReviews =
    typeof current.reviewCount === 'number' && Number.isFinite(current.reviewCount)
      ? Math.max(0, Math.floor(current.reviewCount))
      : 0;
  const prevLapses =
    typeof current.lapseCount === 'number' && Number.isFinite(current.lapseCount)
      ? Math.max(0, Math.floor(current.lapseCount))
      : 0;

  return {
    nextReviewAt: getDueDateForInterval(timezone, intervalDays, now),
    intervalDays,
    lastReviewedAt: now,
    lastRating: rating,
    reviewCount: prevReviews + 1,
    lapseCount: prevLapses + (rating === 'again' ? 1 : 0),
  };
}

/**
 * Overdue = cards where nextReviewAt < start of today in the user's timezone.
 * Missing/invalid timestamps are treated as due today (not overdue).
 */
export function isCardOverdue(
  card: { nextReviewAt?: string | Date | null },
  timezone: string,
  now: Date = new Date()
): boolean {
  const dueMs = parseDueMs(card.nextReviewAt);
  if (dueMs === null) return false;
  const { startOfToday } = getDayBoundaries(timezone, now);
  return dueMs < startOfToday.getTime();
}

/**
 * Due today = cards where nextReviewAt <= end of today in the user's timezone (includes overdue).
 */
export function isCardDue(
  card: { nextReviewAt?: string | Date | null },
  timezone: string,
  now: Date = new Date()
): boolean {
  const dueMs = parseDueMs(card.nextReviewAt);
  if (dueMs === null) return true;
  const { endOfToday } = getDayBoundaries(timezone, now);
  return dueMs <= endOfToday.getTime();
}

/**
 * Tomorrow = cards where nextReviewAt >= start of tomorrow and nextReviewAt < start of day after tomorrow.
 */
export function isCardDueTomorrow(
  card: { nextReviewAt?: string | Date | null },
  timezone: string,
  now: Date = new Date()
): boolean {
  const dueMs = parseDueMs(card.nextReviewAt);
  if (dueMs === null) return false;
  const { startOfTomorrow, startOfDayAfterTomorrow } = getDayBoundaries(timezone, now);
  return dueMs >= startOfTomorrow.getTime() && dueMs < startOfDayAfterTomorrow.getTime();
}

export interface DailyReviewQueue<T> {
  overdue: T[];
  dueLaterToday: T[];
  dueToday: T[];
  tomorrow: T[];
  counts: {
    dueToday: number;
    overdue: number;
    tomorrow: number;
  };
}

/**
 * Partitions cards into overdue, due today (overdue first), and tomorrow queues
 * using exact day boundaries in the user's IANA timezone.
 */
export function buildDailyReviewQueue<
  T extends { nextReviewAt?: string | Date | null; createdAt?: string },
>(cards: T[], timezone: string, now: Date = new Date()): DailyReviewQueue<T> {
  const { startOfToday, endOfToday, startOfTomorrow, startOfDayAfterTomorrow } =
    getDayBoundaries(timezone, now);
  const startTodayMs = startOfToday.getTime();
  const endTodayMs = endOfToday.getTime();
  const startTomorrowMs = startOfTomorrow.getTime();
  const startDayAfterMs = startOfDayAfterTomorrow.getTime();

  const overdue: T[] = [];
  const dueLaterToday: T[] = [];
  const tomorrow: T[] = [];

  for (const card of cards) {
    const dueMs = parseDueMs(card.nextReviewAt);
    if (dueMs === null) {
      dueLaterToday.push(card);
    } else if (dueMs < startTodayMs) {
      overdue.push(card);
    } else if (dueMs <= endTodayMs) {
      dueLaterToday.push(card);
    } else if (dueMs >= startTomorrowMs && dueMs < startDayAfterMs) {
      tomorrow.push(card);
    }
  }

  overdue.sort((a, b) => {
    const aMs = parseDueMs(a.nextReviewAt) ?? 0;
    const bMs = parseDueMs(b.nextReviewAt) ?? 0;
    return aMs - bMs;
  });

  const dueToday = [...overdue, ...dueLaterToday];

  return {
    overdue,
    dueLaterToday,
    dueToday,
    tomorrow,
    counts: {
      dueToday: dueToday.length,
      overdue: overdue.length,
      tomorrow: tomorrow.length,
    },
  };
}

export function getDueCards<
  T extends { nextReviewAt?: string | Date | null; createdAt?: string },
>(cards: T[], timezone: string, now: Date = new Date()): T[] {
  return buildDailyReviewQueue(cards, timezone, now).dueToday;
}

export function formatNextReviewLabel(
  nextReviewAt: string | null | undefined,
  timezone: string,
  now: Date = new Date()
): string {
  if (!nextReviewAt) return 'Due today';
  const zone = normalizeTimezone(timezone);
  const dueDate = DateTime.fromISO(nextReviewAt, { zone });
  if (!dueDate.isValid) return 'Due today';

  const { startOfToday, endOfToday, startOfTomorrow, startOfDayAfterTomorrow } =
    getDayBoundaries(zone, now);
  const dueMs = dueDate.toMillis();

  if (dueMs < startOfToday.getTime()) {
    return 'Overdue';
  }
  if (dueMs <= endOfToday.getTime()) {
    return 'Due today';
  }
  if (dueMs >= startOfTomorrow.getTime() && dueMs < startOfDayAfterTomorrow.getTime()) {
    return 'Due tomorrow';
  }

  const todayStart = DateTime.fromJSDate(startOfToday, { zone });
  const diffDays = Math.round(dueDate.startOf('day').diff(todayStart, 'days').days);
  if (diffDays <= 30) return `Due in ${Math.max(2, diffDays)}d`;
  return `Due ${dueDate.toFormat('LLL d')}`;
}
