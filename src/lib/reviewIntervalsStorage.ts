import {
  DEFAULT_REVIEW_INTERVALS,
  normalizeReviewIntervals,
  validateReviewIntervals,
  type ReviewIntervals,
} from './srs';

const REVIEW_INTERVALS_STORAGE_PREFIX = 'folio_review_intervals:';

function getLocalStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function getStorageKey(uid: string): string {
  return `${REVIEW_INTERVALS_STORAGE_PREFIX}${uid}`;
}

export function getStoredReviewIntervals(uid?: string | null, storage?: Storage): ReviewIntervals {
  if (!uid) return { ...DEFAULT_REVIEW_INTERVALS };
  const target = getLocalStorage(storage);
  if (!target) return { ...DEFAULT_REVIEW_INTERVALS };
  try {
    const raw = target.getItem(getStorageKey(uid));
    if (!raw) return { ...DEFAULT_REVIEW_INTERVALS };
    const parsed: unknown = JSON.parse(raw);
    const result = validateReviewIntervals(parsed);
    return result.valid && result.intervals ? result.intervals : { ...DEFAULT_REVIEW_INTERVALS };
  } catch {
    return { ...DEFAULT_REVIEW_INTERVALS };
  }
}

export function saveStoredReviewIntervals(
  uid: string | null | undefined,
  intervals: ReviewIntervals,
  storage?: Storage
): void {
  if (!uid) return;
  const target = getLocalStorage(storage);
  if (!target) return;
  try {
    const normalized = normalizeReviewIntervals(intervals);
    target.setItem(getStorageKey(uid), JSON.stringify(normalized));
  } catch {
    // Ignore storage write errors in restricted environments.
  }
}
