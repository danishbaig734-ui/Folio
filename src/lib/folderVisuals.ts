import type { Folder, FolderSummaryStats } from './flashcards';
import {
  DEFAULT_REVIEW_INTERVALS,
  formatIntervalDaysLabel,
  getDayBoundaries,
  isValidRating,
  normalizeReviewIntervals,
  type ReviewIntervals,
  type ReviewRating,
} from './srs';

export type FolderBucketKey = 'due' | 'again' | 'hard' | 'good' | 'easy';

export const BUCKET_ORDER: readonly FolderBucketKey[] = [
  'due',
  'again',
  'hard',
  'good',
  'easy',
];

export const BUCKET_LABELS: Record<FolderBucketKey, string> = {
  due: 'Due',
  again: 'Again',
  hard: 'Hard',
  good: 'Good',
  easy: 'Easy',
};

export function getBucketDetailLabels(
  intervals: ReviewIntervals = DEFAULT_REVIEW_INTERVALS
): Record<FolderBucketKey, string> {
  const safe = normalizeReviewIntervals(intervals);
  return {
    due: 'Due',
    again: `Again (${formatIntervalDaysLabel(safe.again)})`,
    hard: `Hard (${formatIntervalDaysLabel(safe.hard)})`,
    good: `Good (${formatIntervalDaysLabel(safe.good)})`,
    easy: `Easy (${formatIntervalDaysLabel(safe.easy)})`,
  };
}

export const BUCKET_DETAIL_LABELS: Record<FolderBucketKey, string> =
  getBucketDetailLabels(DEFAULT_REVIEW_INTERVALS);

/**
 * Distinct, clear segment colors: `due` stays strongest while `again`, `hard`,
 * `good`, and `easy` use softer, calm category tones.
 */
export const BUCKET_SEGMENT_COLORS: Record<'light' | 'dark', Record<FolderBucketKey, string>> = {
  light: {
    due: '#dc2626',
    again: '#ef7670',
    hard: '#f2b652',
    good: '#55c27e',
    easy: '#4cbdb3',
  },
  dark: {
    due: '#e53935',
    again: '#e57c76',
    hard: '#e7b15b',
    good: '#58c282',
    easy: '#52bfb6',
  },
};

/**
 * Rich category tint colors blended into the card background so each folder
 * carries distinct tonal depth without whitewashing or muddying contrast.
 */
export const BUCKET_TINT_RGB: Record<FolderBucketKey, RGB> = {
  due: { r: 176, g: 38, b: 56 },
  again: { r: 184, g: 58, b: 64 },
  hard: { r: 186, g: 108, b: 24 },
  good: { r: 30, g: 122, b: 82 },
  easy: { r: 22, g: 118, b: 124 },
};

const CALM_PALETTE_LIGHT: RGB = { r: 204, g: 228, b: 220 };
const CALM_PALETTE_DARK: RGB = { r: 18, g: 58, b: 58 };
const MUTED_EMPTY_LIGHT: RGB = { r: 222, g: 227, b: 235 };
const MUTED_EMPTY_DARK: RGB = { r: 36, g: 38, b: 52 };

export const CATEGORY_BLEND_WEIGHT = 0.16;
export const DARK_CATEGORY_BLEND_WEIGHT = 0.24;
export const MAX_FROST_OPACITY = 0.94;
export const MAX_FROST_BLUR_PX = 0;
export const MAX_FOG_OPACITY = 0.34;
export const MAX_CRACK_OPACITY = 0.88;
export const EDGE_GUARD_PX = 20;
export const MIDDLE_ZONE_START = 0.15;
export const MIDDLE_ZONE_END = 0.85;
export const TAP_MAX_DISTANCE_PX = 10;
export const CAPSULE_TAP_MAX_DISTANCE_PX = 8;
export const TAP_MAX_DURATION_MS = 300;
export const INCREMENTAL_CHUNK_SIZE = 400;

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface FolderCardLike {
  nextReviewAt?: string | Date | null;
  intervalDays?: number | null;
  lastRating?: ReviewRating | string | null;
}

export interface FolderProgressSegment {
  key: FolderBucketKey;
  label: string;
  count: number;
  widthPercent: number;
  tooltip: string;
}

export interface FolderBuckets {
  due: number;
  overdue: number;
  again: number;
  hard: number;
  good: number;
  easy: number;
  tomorrow: number;
  total: number;
  dueRatio: number;
  dominantBucket: FolderBucketKey | null;
  segments: FolderProgressSegment[];
}

export function createEmptyFolderBuckets(): FolderBuckets {
  return {
    due: 0,
    overdue: 0,
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
    tomorrow: 0,
    total: 0,
    dueRatio: 0,
    dominantBucket: null,
    segments: [],
  };
}

function parseTimestampMs(value?: string | Date | null): number | null {
  if (!value) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

function finalizeBuckets(
  counts: Record<FolderBucketKey, number>,
  tomorrow: number,
  overdue: number
): FolderBuckets {
  const total = counts.due + counts.again + counts.hard + counts.good + counts.easy;
  const dueRatio = total > 0 ? counts.due / total : 0;

  let dominantBucket: FolderBucketKey | null = null;
  let maxCount = 0;
  for (const key of BUCKET_ORDER) {
    if (counts[key] > maxCount) {
      maxCount = counts[key];
      dominantBucket = key;
    }
  }

  const segments: FolderProgressSegment[] = [];
  if (total > 0) {
    for (const key of BUCKET_ORDER) {
      const count = counts[key];
      if (count <= 0) continue; // Skip 0-count segments (no 0px blocks).
      segments.push({
        key,
        label: BUCKET_LABELS[key],
        count,
        widthPercent: (count / total) * 100,
        tooltip: `${BUCKET_LABELS[key]}: ${count}`,
      });
    }
  }

  return {
    due: counts.due,
    overdue,
    again: counts.again,
    hard: counts.hard,
    good: counts.good,
    easy: counts.easy,
    tomorrow,
    total,
    dueRatio,
    dominantBucket,
    segments,
  };
}

function accumulateCardSlice(
  cards: readonly FolderCardLike[],
  startIdx: number,
  endIdx: number,
  startOfTodayMs: number,
  endOfTodayMs: number,
  startOfTomorrowMs: number,
  startOfDayAfterMs: number,
  counts: Record<FolderBucketKey, number>
): { tomorrow: number; overdue: number } {
  let tomorrowDelta = 0;
  let overdueDelta = 0;
  for (let i = startIdx; i < endIdx; i += 1) {
    const card = cards[i];
    const dueMs = parseTimestampMs(card.nextReviewAt);

    if (dueMs !== null && dueMs >= startOfTomorrowMs && dueMs < startOfDayAfterMs) {
      tomorrowDelta += 1;
    }

    const isDue = dueMs === null || dueMs <= endOfTodayMs;
    if (isDue) {
      counts.due += 1;
      if (dueMs !== null && dueMs < startOfTodayMs) {
        overdueDelta += 1;
      }
    } else if (isValidRating(card.lastRating)) {
      counts[card.lastRating] += 1;
    } else {
      // Cards with no lastRating and not due fall back to `due` so no card is invisible.
      counts.due += 1;
    }
  }
  return { tomorrow: tomorrowDelta, overdue: overdueDelta };
}

/**
 * Derives exhaustive SRS bucket counts per folder in the user's IANA timezone:
 * - due:   nextReviewAt <= end of today (includes new cards and overdue)
 * - again: lastRating === 'again' and not due
 * - hard:  lastRating === 'hard' and not due
 * - good:  lastRating === 'good' and not due
 * - easy:  lastRating === 'easy' and not due
 * Cards with no lastRating and not due fall back to `due` so no card is ever invisible.
 */
export function computeFolderBuckets(
  cards: readonly FolderCardLike[],
  timezone: string,
  now: Date = new Date()
): FolderBuckets {
  const { startOfToday, endOfToday, startOfTomorrow, startOfDayAfterTomorrow } = getDayBoundaries(
    timezone,
    now
  );
  const counts: Record<FolderBucketKey, number> = {
    due: 0,
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  };
  const { tomorrow, overdue } = accumulateCardSlice(
    cards,
    0,
    cards.length,
    startOfToday.getTime(),
    endOfToday.getTime(),
    startOfTomorrow.getTime(),
    startOfDayAfterTomorrow.getTime(),
    counts
  );
  return finalizeBuckets(counts, tomorrow, overdue);
}

/**
 * Incremental chunked bucket derivation for very large folders (>500 cards).
 * Yields to the browser event loop between chunks so first render never stalls.
 */
export function computeFolderBucketsIncremental(
  cards: readonly FolderCardLike[],
  timezone: string,
  now: Date,
  onProgress: (buckets: FolderBuckets, done: boolean) => void,
  chunkSize: number = INCREMENTAL_CHUNK_SIZE
): () => void {
  if (cards.length <= chunkSize) {
    onProgress(computeFolderBuckets(cards, timezone, now), true);
    return () => {};
  }

  const { startOfToday, endOfToday, startOfTomorrow, startOfDayAfterTomorrow } = getDayBoundaries(
    timezone,
    now
  );
  const startOfTodayMs = startOfToday.getTime();
  const endOfTodayMs = endOfToday.getTime();
  const startOfTomorrowMs = startOfTomorrow.getTime();
  const startOfDayAfterMs = startOfDayAfterTomorrow.getTime();

  const counts: Record<FolderBucketKey, number> = {
    due: 0,
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  };
  let tomorrow = 0;
  let overdue = 0;
  let offset = 0;
  let cancelled = false;
  let timerId: ReturnType<typeof setTimeout> | null = null;

  const step = () => {
    if (cancelled) return;
    const end = Math.min(offset + chunkSize, cards.length);
    const delta = accumulateCardSlice(
      cards,
      offset,
      end,
      startOfTodayMs,
      endOfTodayMs,
      startOfTomorrowMs,
      startOfDayAfterMs,
      counts
    );
    tomorrow += delta.tomorrow;
    overdue += delta.overdue;
    offset = end;
    const done = offset >= cards.length;
    onProgress(finalizeBuckets(counts, tomorrow, overdue), done);
    if (!done) {
      timerId = setTimeout(step, 0);
    }
  };

  step();

  return () => {
    cancelled = true;
    if (timerId !== null) clearTimeout(timerId);
  };
}

export function getFolderAllCards(folder: Folder): FolderCardLike[] {
  const cards: FolderCardLike[] = [];
  for (const deck of folder.decks) {
    if (deck.cardsLoaded === false) continue;
    for (const card of deck.cards) {
      cards.push(card);
    }
  }
  return cards;
}

export function isFolderCardsReady(folder: Folder): boolean {
  return folder.decks.every(
    (deck) => deck.cardsLoaded !== false || (typeof deck.cardCount === 'number' && deck.cardCount === 0)
  );
}

/** Ensures swipe starts inside the middle 70% of the card and away from 20dp screen edges. */
export function isDragWithinSafeZone(params: {
  clientX: number;
  viewportWidth: number;
  cardLeft: number;
  cardWidth: number;
}): boolean {
  if (
    params.clientX <= EDGE_GUARD_PX ||
    params.clientX >= params.viewportWidth - EDGE_GUARD_PX
  ) {
    return false;
  }
  if (params.cardWidth <= 0) return false;
  const rel = (params.clientX - params.cardLeft) / params.cardWidth;
  return rel >= MIDDLE_ZONE_START && rel <= MIDDLE_ZONE_END;
}

/** Tap vs drag rule: movement < 10px AND duration < 300ms counts as tap. */
export function classifyTapOrDrag(
  deltaX: number,
  deltaY: number,
  durationMs: number
): 'tap' | 'drag' {
  const dist = Math.hypot(deltaX, deltaY);
  if (dist < TAP_MAX_DISTANCE_PX && durationMs < TAP_MAX_DURATION_MS) {
    return 'tap';
  }
  return 'drag';
}

/** Progress capsule tap rule: pointer movement must stay strictly under 8px. */
export function isCapsuleTapDistance(deltaX: number, deltaY: number): boolean {
  return Math.hypot(deltaX, deltaY) < CAPSULE_TAP_MAX_DISTANCE_PX;
}

export function formatBucketPercentage(count: number, total: number): string {
  if (total <= 0 || count <= 0) return '0%';
  const pct = (count / total) * 100;
  if (pct < 1) return '<1%';
  return `${Math.round(pct)}%`;
}

export interface DotWindow {
  indices: number[];
  showLeadingEllipsis: boolean;
  showTrailingEllipsis: boolean;
}

/** Caps visible dot indicators at 7 (with leading/trailing ellipsis) when M > 7. */
export function getVisibleDotWindow(
  total: number,
  activeIndex: number,
  maxDots = 7
): DotWindow {
  if (total <= 0) {
    return { indices: [], showLeadingEllipsis: false, showTrailingEllipsis: false };
  }
  if (total <= maxDots) {
    return {
      indices: Array.from({ length: total }, (_, i) => i),
      showLeadingEllipsis: false,
      showTrailingEllipsis: false,
    };
  }
  const safeActive = ((activeIndex % total) + total) % total;
  const half = Math.floor(maxDots / 2);
  let start = Math.max(0, safeActive - half);
  let end = start + maxDots - 1;
  if (end >= total) {
    end = total - 1;
    start = Math.max(0, end - maxDots + 1);
  }
  const indices: number[] = [];
  for (let i = start; i <= end; i += 1) {
    indices.push(i);
  }
  return {
    indices,
    showLeadingEllipsis: start > 0,
    showTrailingEllipsis: end < total - 1,
  };
}

interface TimeStop {
  hour: number;
  start: RGB;
  end: RGB;
}

/**
 * Low-saturation 24-hour gradient anchors:
 * morning warm cream, afternoon soft sky blue, evening sunset orange/pink,
 * night deep indigo — smoothly interpolated cyclically across 24h.
 */
const LIGHT_TIME_STOPS: readonly TimeStop[] = [
  { hour: 0, start: { r: 22, g: 32, b: 70 }, end: { r: 58, g: 70, b: 128 } }, // night deep navy -> indigo
  { hour: 5, start: { r: 196, g: 204, b: 242 }, end: { r: 248, g: 204, b: 190 } }, // dawn periwinkle -> sunrise peach
  { hour: 8.5, start: { r: 254, g: 240, b: 204 }, end: { r: 244, g: 192, b: 154 } }, // morning sunlit gold -> warm apricot
  { hour: 13.5, start: { r: 226, g: 244, b: 255 }, end: { r: 154, g: 204, b: 248 } }, // afternoon ice sky -> vibrant azure
  { hour: 18.5, start: { r: 252, g: 218, b: 186 }, end: { r: 224, g: 162, b: 206 } }, // evening golden amber -> sunset rose
  { hour: 21.5, start: { r: 44, g: 52, b: 102 }, end: { r: 24, g: 30, b: 68 } }, // dusk twilight cobalt -> midnight
];

const DARK_TIME_STOPS: readonly TimeStop[] = [
  { hour: 0, start: { r: 16, g: 18, b: 54 }, end: { r: 74, g: 34, b: 122 } }, // night obsidian -> royal violet
  { hour: 5, start: { r: 34, g: 20, b: 72 }, end: { r: 128, g: 46, b: 84 } }, // dawn plum -> rosewood horizon
  { hour: 8.5, start: { r: 54, g: 24, b: 40 }, end: { r: 176, g: 82, b: 24 } }, // morning espresso plum -> amber copper
  { hour: 13.5, start: { r: 10, g: 34, b: 72 }, end: { r: 22, g: 122, b: 138 } }, // afternoon ocean navy -> deep cyan teal
  { hour: 18.5, start: { r: 42, g: 18, b: 68 }, end: { r: 162, g: 46, b: 78 } }, // evening indigo -> sunset crimson
  { hour: 21.5, start: { r: 20, g: 18, b: 60 }, end: { r: 82, g: 36, b: 126 } }, // dusk midnight -> amethyst
];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function mixRgb(a: RGB, b: RGB, t: number): RGB {
  const ratio = clamp(t, 0, 1);
  return {
    r: Math.round(a.r + (b.r - a.r) * ratio),
    g: Math.round(a.g + (b.g - a.g) * ratio),
    b: Math.round(a.b + (b.b - a.b) * ratio),
  };
}

export function rgbToCss(rgb: RGB, alpha = 1): string {
  if (alpha >= 1) return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha.toFixed(3)})`;
}

/** Smooth cosine easing between adjacent stops. */
function cosineEase(t: number): number {
  return (1 - Math.cos(clamp(t, 0, 1) * Math.PI)) / 2;
}

export function getTimeOfDayGradientStops(
  date: Date,
  isDark: boolean
): { start: RGB; end: RGB; hour: number } {
  const stops = isDark ? DARK_TIME_STOPS : LIGHT_TIME_STOPS;
  const hour =
    (((date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600) % 24) + 24) % 24;

  let prev = stops[stops.length - 1];
  let next = stops[0];

  for (let i = 0; i < stops.length; i += 1) {
    const curr = stops[i];
    const following = stops[(i + 1) % stops.length];
    const span = (following.hour - curr.hour + 24) % 24 || 24;
    const dist = (hour - curr.hour + 24) % 24;
    if (dist < span) {
      prev = curr;
      next = following;
      const t = cosineEase(dist / span);
      return {
        start: mixRgb(prev.start, next.start, t),
        end: mixRgb(prev.end, next.end, t),
        hour,
      };
    }
  }

  return { start: prev.start, end: prev.end, hour };
}

function srgbChannelToLinear(channel: number): number {
  const c = clamp(channel, 0, 255) / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function getRelativeLuminance(rgb: RGB): number {
  return (
    0.2126 * srgbChannelToLinear(rgb.r) +
    0.7152 * srgbChannelToLinear(rgb.g) +
    0.0722 * srgbChannelToLinear(rgb.b)
  );
}

export function getContrastRatio(a: RGB, b: RGB): number {
  const lumA = getRelativeLuminance(a);
  const lumB = getRelativeLuminance(b);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

const DARK_INK_PRIMARY: RGB = { r: 16, g: 20, b: 28 };
const DARK_INK_DEEP: RGB = { r: 6, g: 8, b: 14 };
const DARK_INK_MUTED: RGB = { r: 46, g: 52, b: 64 };
const LIGHT_INK_PRIMARY: RGB = { r: 255, g: 255, b: 255 };
const LIGHT_INK_MUTED: RGB = { r: 226, g: 232, b: 244 };
const PURE_BLACK_INK: RGB = { r: 0, g: 0, b: 0 };
const PURE_WHITE_INK: RGB = { r: 255, g: 255, b: 255 };
const FROST_VEIL_RGB: RGB = { r: 255, g: 255, b: 255 };

export interface FolderCardTheme {
  gradientStart: RGB;
  gradientEnd: RGB;
  gradientCss: string;
  frostOpacity: number;
  frostBlurPx: number;
  frostOverlayCss: string;
  fogOpacity: number;
  fogPlumeCss: string;
  fogRimShadowCss: string;
  crackOpacity: number;
  crackThreshold: number;
  crackStrokeCss: string;
  crackShadowCss: string;
  primaryTextColor: string;
  mutedTextColor: string;
  primaryTextRgb: RGB;
  mutedTextRgb: RGB;
  iconBgCss: string;
  actionHoverCss: string;
  borderStrokeCss: string;
  tabHighlightCss: string;
  progressTrackCss: string;
  calmAccentColor: string;
  silhouetteCardFillA: string;
  silhouetteCardFillB: string;
  silhouetteCardStroke: string;
  isDarkText: boolean;
}

/**
 * Computes how strongly frost, blur, and cracks should appear:
 * - Softens effects when due cards are only from today (no overdue backlog).
 * - Softens effects further when net due is fewer than 5 cards.
 */
export function computeDueVisualScale(options: {
  dueRatio: number;
  dueCount?: number;
  overdueCount?: number;
  isEmptyFolder?: boolean;
  isZeroDue?: boolean;
}): number {
  if (options.isZeroDue || options.isEmptyFolder || options.dueRatio <= 0) {
    return 0;
  }
  if (typeof options.dueCount === 'number' && options.dueCount <= 0) {
    return 0;
  }

  let scale = 1;
  if (typeof options.overdueCount === 'number' && options.overdueCount === 0) {
    scale *= 0.45;
  }
  if (typeof options.dueCount === 'number' && options.dueCount < 5) {
    scale *= 0.28 + (options.dueCount / 5) * 0.35;
  }
  return Number(clamp(scale, 0, 1).toFixed(4));
}

/**
 * Computes a bold display font size (px) for the folder card title:
 * starts around 34px on full cards and shrinks smoothly for long names or long single words
 * so up to 2 lines sit cleanly inside the folder body without clipping.
 */
export function computeFolderTitleFontSize(name: string, compact: boolean = false): number {
  const trimmed = (name || '').trim();
  const len = trimmed.length;
  const longestWordLen = trimmed
    .split(/\s+/)
    .reduce((max, word) => Math.max(max, word.length), 0);

  let size = 34;
  if (len > 42) size = 22;
  else if (len > 32) size = 25;
  else if (len > 24) size = 28;
  else if (len > 18) size = 31;

  if (longestWordLen >= 18) {
    size = Math.min(size, 22);
  } else if (longestWordLen >= 14) {
    size = Math.min(size, 26);
  } else if (longestWordLen >= 12) {
    size = Math.min(size, 30);
  }

  return compact ? Math.round(size * 0.68) : size;
}

const MATTE_PLUM_START: RGB = { r: 81, g: 57, b: 76 }; // #51394C smoky plum top-left
const MATTE_PLUM_MID: RGB = { r: 61, g: 42, b: 58 }; // #3D2A3A rich matte plum center
const MATTE_PLUM_END: RGB = { r: 46, g: 31, b: 44 }; // #2E1F2C deep matte plum base
const MATTE_PLUM_EMPTY_TARGET: RGB = { r: 44, g: 35, b: 46 };
const MATTE_PLUM_CALM_TARGET: RGB = { r: 44, g: 54, b: 60 };
const MATTE_PLUM_TEXT: RGB = { r: 242, g: 233, b: 238 }; // #F2E9EE warm soft cream
const MATTE_PLUM_MUTED: RGB = { r: 196, g: 179, b: 190 }; // #C4B3BE dusty mauve

/**
 * Computes the visual treatment for a folder card:
 * - Consistent rich matte plum surface inspired by fine dyed paper (no gloss, glow, or bright rim)
 * - Subtle calm shift when 0 due; quietly desaturated plum when empty
 * - Dry grainy edge/corner frost opacity scaling 0 → 0.94 with due % (0 at 0% due, zero blur)
 * - A few sharp angular corner crack opacity/thresholds scaling with due %
 * - Crisp high-contrast warm cream typography
 */
export function computeFolderCardTheme(options: {
  date: Date;
  isDarkMode: boolean;
  dueRatio: number;
  dueCount?: number;
  overdueCount?: number;
  dominantBucket: FolderBucketKey | null;
  isTopCard: boolean;
  stackDepth?: 0 | 1 | 2;
  isEmptyFolder?: boolean;
  isZeroDue?: boolean;
}): FolderCardTheme {
  const dueRatio = options.isZeroDue || options.isEmptyFolder ? 0 : clamp(options.dueRatio, 0, 1);
  const visualScale = computeDueVisualScale(options);

  let gradientStart = MATTE_PLUM_START;
  let gradientMid = MATTE_PLUM_MID;
  let gradientEnd = MATTE_PLUM_END;

  if (options.isEmptyFolder) {
    gradientStart = mixRgb(MATTE_PLUM_START, MATTE_PLUM_EMPTY_TARGET, 0.28);
    gradientMid = mixRgb(MATTE_PLUM_MID, MATTE_PLUM_EMPTY_TARGET, 0.28);
    gradientEnd = mixRgb(MATTE_PLUM_END, MATTE_PLUM_EMPTY_TARGET, 0.28);
  } else if (options.isZeroDue) {
    gradientStart = mixRgb(MATTE_PLUM_START, MATTE_PLUM_CALM_TARGET, 0.14);
    gradientMid = mixRgb(MATTE_PLUM_MID, MATTE_PLUM_CALM_TARGET, 0.14);
    gradientEnd = mixRgb(MATTE_PLUM_END, MATTE_PLUM_CALM_TARGET, 0.14);
  } else if (!options.isTopCard && (options.stackDepth ?? 1) >= 1) {
    const shadeTarget: RGB = { r: 30, g: 20, b: 30 };
    const shadeAmt = options.stackDepth === 2 ? 0.42 : 0.2;
    gradientStart = mixRgb(MATTE_PLUM_START, shadeTarget, shadeAmt);
    gradientMid = mixRgb(MATTE_PLUM_MID, shadeTarget, shadeAmt);
    gradientEnd = mixRgb(MATTE_PLUM_END, shadeTarget, shadeAmt);
  }

  // Dry edge-and-corner frost: 0 when nothing is due, strongest at 100% due, softened for today-only / <5 due.
  const frostOpacity =
    dueRatio <= 0 || visualScale <= 0
      ? 0
      : Number(
          clamp(
            (0.22 + dueRatio * (MAX_FROST_OPACITY - 0.22)) * visualScale,
            0,
            MAX_FROST_OPACITY
          ).toFixed(3)
        );
  // Zero blur so the card stays dry, matte, and 120fps during swipes.
  const frostBlurPx = 0;
  const fogOpacity =
    dueRatio <= 0 || visualScale <= 0
      ? 0
      : Number(
          clamp(
            (0.12 + dueRatio * (MAX_FOG_OPACITY - 0.12)) * visualScale,
            0,
            MAX_FOG_OPACITY
          ).toFixed(3)
        );

  const crackOpacity =
    dueRatio <= 0 || visualScale <= 0
      ? 0
      : Number(
          clamp(
            (0.32 + dueRatio * (MAX_CRACK_OPACITY - 0.32)) * visualScale,
            0,
            MAX_CRACK_OPACITY
          ).toFixed(3)
        );
  // Maps smoothly so 1 corner crack group appears first, 2nd joins mid-way, 3rd joins high due %.
  const crackThreshold =
    dueRatio <= 0 || visualScale <= 0
      ? 0
      : Number(clamp(Math.max(0.2, dueRatio) * visualScale, 0.08, 1).toFixed(3));

  return {
    gradientStart,
    gradientEnd,
    gradientCss: `linear-gradient(150deg, ${rgbToCss(gradientStart)} 0%, ${rgbToCss(gradientMid)} 50%, ${rgbToCss(gradientEnd)} 100%)`,
    frostOpacity,
    frostBlurPx,
    frostOverlayCss: 'transparent',
    fogOpacity,
    fogPlumeCss: 'none',
    fogRimShadowCss: 'none',
    crackOpacity,
    crackThreshold,
    crackStrokeCss: 'rgba(240, 234, 242, 0.92)',
    crackShadowCss: 'rgba(20, 12, 20, 0.55)',
    primaryTextColor: rgbToCss(MATTE_PLUM_TEXT),
    mutedTextColor: rgbToCss(MATTE_PLUM_MUTED),
    primaryTextRgb: MATTE_PLUM_TEXT,
    mutedTextRgb: MATTE_PLUM_MUTED,
    iconBgCss: 'rgba(242, 233, 238, 0.08)',
    actionHoverCss: 'rgba(242, 233, 238, 0.12)',
    // Quiet matte edge contour — no bright glowing rim
    borderStrokeCss: 'rgba(218, 198, 212, 0.16)',
    tabHighlightCss: 'rgba(0, 0, 0, 0)',
    progressTrackCss: 'rgba(20, 12, 20, 0.34)',
    calmAccentColor: '#92C7B7',
    silhouetteCardFillA: 'rgba(0, 0, 0, 0)',
    silhouetteCardFillB: 'rgba(0, 0, 0, 0)',
    silhouetteCardStroke: 'rgba(0, 0, 0, 0)',
    isDarkText: false,
  };
}

/**
 * Generates a crisp M3 folder silhouette SVG path with a protruding top-left tab,
 * smooth organic fillet transition, and 16–20px corner radii.
 */
export function buildFolderSilhouettePath(width: number, height: number): string {
  const w = Math.max(220, Math.round(width));
  const h = Math.max(150, Math.round(height));
  const tabH = 30;
  const tabW = Math.round(clamp(w * 0.46, 134, 198));
  const fillet = 28;
  const rTopLeft = 18;
  const rTabTopRight = 16;
  const rBody = 20;

  return [
    `M 0 ${rTopLeft}`,
    `A ${rTopLeft} ${rTopLeft} 0 0 1 ${rTopLeft} 0`,
    `L ${tabW - rTabTopRight} 0`,
    `C ${tabW + 2} 0 ${tabW + Math.round(fillet * 0.32)} ${tabH} ${tabW + fillet} ${tabH}`,
    `L ${w - rBody} ${tabH}`,
    `A ${rBody} ${rBody} 0 0 1 ${w} ${tabH + rBody}`,
    `L ${w} ${h - rBody}`,
    `A ${rBody} ${rBody} 0 0 1 ${w - rBody} ${h}`,
    `L ${rBody} ${h}`,
    `A ${rBody} ${rBody} 0 0 1 0 ${h - rBody}`,
    'Z',
  ].join(' ');
}

/**
 * Picks a contextual Material Symbols Rounded line icon for a folder name.
 */
export function getFolderSymbolName(name: string): string {
  const lower = name.toLowerCase();
  if (/chem|organic|molecule|lab|bio|cell|genetics|botany/.test(lower)) return 'science';
  if (/spanish|french|german|japanese|chinese|korean|italian|latin|arabic|language|vocab|kanji/.test(lower)) {
    return 'translate';
  }
  if (/math|calc|algebra|geom|stat|physics|linear|equation|prob/.test(lower)) return 'functions';
  if (/histor|civiliz|empire|war|ancient|medieval/.test(lower)) return 'history_edu';
  if (/code|prog|algo|computer|cs|js|python|rust|sql|dev|software|system/.test(lower)) return 'code';
  if (/med|anat|clinic|pharma|health|neuro|cardio|nurse/.test(lower)) return 'medical_services';
  if (/art|design|paint|sculpt|photo|color/.test(lower)) return 'palette';
  if (/music|chord|theory|piano|guitar|audio/.test(lower)) return 'music_note';
  if (/lit|book|novel|poem|english|essay|reading|writ/.test(lower)) return 'menu_book';
  if (/econ|fin|market|account|business|trade|invest/.test(lower)) return 'trending_up';
  if (/law|legal|constit|court|policy|ethics/.test(lower)) return 'gavel';
  if (/geo|earth|climate|map|country|capital|world/.test(lower)) return 'public';
  if (/psych|mind|cog|social|philo/.test(lower)) return 'psychology';
  if (/arch|struct|civil|build|eng/.test(lower)) return 'architecture';
  return 'folder';
}

export interface FolderCrackPath {
  d: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  strokeWidth: number;
  opacityWeight: number;
  revealThreshold: number;
  cornerId: 'top-left' | 'top-right' | 'bottom-right' | 'bottom-left';
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createPrng(seed: number): () => number {
  let a = seed || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a few thin, sharp, angular cracks emanating from 2 or 3 corners and fading out.
 * Strictly avoids tree-like branching and guarantees every point stays outside the central
 * content/progress safe zone so cracks never cross text or the progress bar.
 * ViewBox coordinates: 400 x 364.
 */
export function generateFolderCracks(seedKey: string): FolderCrackPath[] {
  const rand = createPrng(hashSeed(seedKey || 'folio-default'));
  const paths: FolderCrackPath[] = [];

  type CornerDef = {
    id: FolderCrackPath['cornerId'];
    startX: number;
    startY: number;
    baseAngle: number;
    bounds: { minX: number; maxX: number; minY: number; maxY: number };
    revealThreshold: number;
  };

  // All 4 corner anchors stay cleanly outside the center title / count / progress safe zone (y ∈ [96..288]).
  const allCorners: CornerDef[] = [
    {
      id: 'top-left',
      startX: 26 + rand() * 34,
      startY: 0,
      baseAngle: 1.02 + (rand() - 0.5) * 0.22,
      bounds: { minX: 4, maxX: 118, minY: 0, maxY: 78 },
      revealThreshold: 0,
    },
    {
      id: 'top-right',
      startX: 382 + rand() * 14,
      startY: 30,
      baseAngle: Math.PI - 0.56 + (rand() - 0.5) * 0.2,
      bounds: { minX: 280, maxX: 400, minY: 30, maxY: 92 },
      revealThreshold: 0.32,
    },
    {
      id: 'bottom-right',
      startX: 342 + rand() * 36,
      startY: 364,
      baseAngle: -Math.PI / 2 - 0.44 + (rand() - 0.5) * 0.2,
      bounds: { minX: 262, maxX: 400, minY: 294, maxY: 364 },
      revealThreshold: 0.62,
    },
    {
      id: 'bottom-left',
      startX: 22 + rand() * 32,
      startY: 364,
      baseAngle: -Math.PI / 2 + 0.48 + (rand() - 0.5) * 0.2,
      bounds: { minX: 0, maxX: 132, minY: 294, maxY: 364 },
      revealThreshold: 0.62,
    },
  ];

  // Deterministically select 3 corners (always keeping top-left & top-right, alternating bottom-right / bottom-left)
  const bottomChoice = rand() > 0.35 ? allCorners[2] : allCorners[3];
  const activeCorners: CornerDef[] = [allCorners[0], allCorners[1], bottomChoice];

  const buildAngularPath = (
    corner: CornerDef,
    sx: number,
    sy: number,
    angleStart: number,
    segments: number,
    segLen: number,
    strokeWidth: number,
    opacityWeight: number,
    revealThreshold: number
  ) => {
    let x = sx;
    let y = sy;
    let angle = angleStart;
    const pts: Array<{ x: number; y: number }> = [{ x, y }];

    for (let i = 0; i < segments; i += 1) {
      const len = segLen * (0.8 + rand() * 0.42);
      // Sharp angular kink alternating so it reads like dry ice fracture, never curving
      const dir = i % 2 === 0 ? 1 : -1;
      angle += dir * (0.3 + rand() * 0.38);
      const nx = clamp(x + Math.cos(angle) * len, corner.bounds.minX, corner.bounds.maxX);
      const ny = clamp(y + Math.sin(angle) * len, corner.bounds.minY, corner.bounds.maxY);
      if (Math.hypot(nx - x, ny - y) < 4) break;
      x = nx;
      y = ny;
      pts.push({ x, y });
    }

    if (pts.length < 2) return null;
    const d = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const last = pts[pts.length - 1];
    paths.push({
      d,
      x1: Number(pts[0].x.toFixed(1)),
      y1: Number(pts[0].y.toFixed(1)),
      x2: Number(last.x.toFixed(1)),
      y2: Number(last.y.toFixed(1)),
      strokeWidth: Number(strokeWidth.toFixed(2)),
      opacityWeight: Number(opacityWeight.toFixed(2)),
      revealThreshold: Number(clamp(revealThreshold, 0, 0.9).toFixed(2)),
      cornerId: corner.id,
    });
    return pts;
  };

  for (const corner of activeCorners) {
    const mainPts = buildAngularPath(
      corner,
      corner.startX,
      corner.startY,
      corner.baseAngle,
      3,
      22 + rand() * 7,
      1.2,
      0.95,
      corner.revealThreshold
    );

    // At most ONE short faint secondary angular splinter right near the corner (never tree-like branching)
    if (mainPts && mainPts.length >= 2) {
      const joint = mainPts[1];
      const splinterAngle = corner.baseAngle + (rand() > 0.5 ? 0.68 : -0.68);
      buildAngularPath(
        corner,
        joint.x,
        joint.y,
        splinterAngle,
        2,
        12 + rand() * 6,
        0.72,
        0.66,
        Math.min(0.85, corner.revealThreshold + 0.14)
      );
    }
  }

  return paths;
}

let cachedPaperGrainUrl: string | undefined;

/**
 * Generates a small tileable fine matte paper-grain PNG data URL once per session.
 * Zero per-frame filter overhead so folder swiping stays smooth.
 */
export function getCachedPaperGrainDataUrl(): string {
  if (cachedPaperGrainUrl !== undefined) return cachedPaperGrainUrl;
  if (typeof document === 'undefined') return '';

  try {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      cachedPaperGrainUrl = '';
      return '';
    }

    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;
    const rand = createPrng(442019);

    for (let i = 0; i < data.length; i += 4) {
      const v = rand();
      // Subtle matte dyed-paper grain speckles (alternating light dust & dark tooth)
      if (v > 0.6) {
        data[i] = 240;
        data[i + 1] = 228;
        data[i + 2] = 236;
        data[i + 3] = Math.round((v - 0.6) * 28);
      } else if (v < 0.35) {
        data[i] = 16;
        data[i + 1] = 10;
        data[i + 2] = 16;
        data[i + 3] = Math.round((0.35 - v) * 32);
      } else {
        data[i + 3] = 0;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    cachedPaperGrainUrl = canvas.toDataURL('image/png');
    return cachedPaperGrainUrl;
  } catch {
    cachedPaperGrainUrl = '';
    return '';
  }
}

let cachedEdgeFrostUrl: string | undefined;

/**
 * Generates a single 400x364 dry grainy frost mask PNG concentrated at the folder's
 * edges and corners with a completely clear transparent center (zero gloss/glow/blur).
 */
export function getCachedEdgeFrostDataUrl(): string {
  if (cachedEdgeFrostUrl !== undefined) return cachedEdgeFrostUrl;
  if (typeof document === 'undefined') return '';

  try {
    const W = 400;
    const H = 364;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      cachedEdgeFrostUrl = '';
      return '';
    }

    const rand = createPrng(883174);

    // 1. Subtle tight dry-frost base hugging only the outermost corners (no soft hazy clouds inland)
    const cornerPatches = [
      { x: 10, y: 10, r: 58, a: 0.24 }, // Top-left tab corner
      { x: 86, y: 4, r: 46, a: 0.15 }, // Tab ridge
      { x: 392, y: 36, r: 64, a: 0.28 }, // Top-right shoulder
      { x: 392, y: 356, r: 64, a: 0.26 }, // Bottom-right corner
      { x: 8, y: 356, r: 56, a: 0.22 }, // Bottom-left corner
    ];
    for (const p of cornerPatches) {
      const grad = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.r);
      grad.addColorStop(0, `rgba(226, 220, 228, ${p.a})`);
      grad.addColorStop(0.45, `rgba(210, 202, 214, ${(p.a * 0.28).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(210, 202, 214, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Crisp dry chalky/crystalline frost grain hugging corners and outer rim with a velvety clear center
    const imgData = ctx.getImageData(0, 0, W, H);
    const data = imgData.data;

    // Lightweight deterministic 2D hash for organic clumped frost texture (not uniform static)
    const valueNoise = (px: number, py: number, freq: number): number => {
      const fx = px * freq;
      const fy = py * freq;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const tx = fx - ix;
      const ty = fy - iy;
      const h = (cx: number, cy: number) => {
        const s = Math.sin(cx * 127.1 + cy * 311.7) * 43758.5453123;
        return s - Math.floor(s);
      };
      const a = h(ix, iy);
      const b = h(ix + 1, iy);
      const c = h(ix, iy + 1);
      const d = h(ix + 1, iy + 1);
      const u = tx * tx * (3 - 2 * tx);
      const v = ty * ty * (3 - 2 * ty);
      return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
    };

    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        // Compute distance inward from nearest folder edge / tab contour
        const tabTransition =
          x < 176 ? 0 : x > 212 ? 30 : ((x - 176) / 36) * 30;
        const dLeft = x;
        const dRight = W - x;
        const dTop = Math.max(0, y - tabTransition);
        const dBottom = H - y;
        const edgeDist = Math.min(dLeft, dRight, dTop, dBottom);

        // Corner wedges (slightly wider horizontally like natural edge rime, very clear vertically near center)
        const dTL = Math.hypot((x - 10) * 0.85, (y - 10) * 1.15);
        const dTR = Math.hypot((x - 392) * 0.82, (y - 38) * 1.18);
        const dBR = Math.hypot((x - 392) * 0.82, (y - 356) * 1.25);
        const dBL = Math.hypot((x - 10) * 0.85, (y - 356) * 1.28);
        const minCorner = Math.min(dTL, dTR, dBR, dBL);

        // Clump factor makes the frost creep in dry organic patches rather than smooth circles
        const clump = valueNoise(x, y, 0.048) * 0.65 + valueNoise(x, y, 0.14) * 0.35;
        const edgeWarp = (clump - 0.5) * 16;

        const rimReach = 22 + edgeWarp;
        const cornerReach = 88 + (clump - 0.45) * 44;

        const edgeDensity =
          edgeDist < rimReach ? Math.pow(1 - Math.max(0, edgeDist) / Math.max(1, rimReach), 2.1) * 0.72 : 0;
        const cornerDensity =
          minCorner < cornerReach
            ? Math.pow(1 - Math.max(0, minCorner) / Math.max(1, cornerReach), 1.95) * 0.98
            : 0;
        // Very crisp outer rime frost hugging the final 3px of the folder border
        const crispRim = edgeDist < 3.5 ? (1 - edgeDist / 3.5) * (0.45 + clump * 0.45) : 0;
        const density = Math.min(1, Math.max(edgeDensity, cornerDensity, crispRim));

        // Keep central reading/progress zone completely clear
        if (density <= 0.03) continue;

        const n = rand();
        if (n < density * 0.86) {
          // Sharp dry speckles (bright chalky specks interleaved with fine dust)
          const isCrystal = rand() > 0.72;
          const grainAlpha = Math.round(
            clamp(
              density * (isCrystal ? 0.62 + rand() * 0.38 : 0.24 + rand() * 0.48) * 230,
              0,
              228
            )
          );
          const idx = (y * W + x) * 4;
          if (grainAlpha > data[idx + 3]) {
            const shade = isCrystal ? 228 + Math.round(rand() * 26) : 206 + Math.round(rand() * 28);
            data[idx] = shade;
            data[idx + 1] = shade - 3;
            data[idx + 2] = shade + 4;
            data[idx + 3] = grainAlpha;
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    cachedEdgeFrostUrl = canvas.toDataURL('image/png');
    return cachedEdgeFrostUrl;
  } catch {
    cachedEdgeFrostUrl = '';
    return '';
  }
}

const cachedFogNoiseUrls: Partial<Record<'darkText' | 'lightText', string>> = {};

/**
 * Generates a small tileable organic fog-noise PNG data URL once per theme using an offscreen
 * canvas so GPU compositing renders volumetric mist with zero per-frame SVG feTurbulence overhead.
 */
export function getCachedFogNoiseDataUrl(isDarkText: boolean): string {
  const key = isDarkText ? 'darkText' : 'lightText';
  const existing = cachedFogNoiseUrls[key];
  if (existing !== undefined) return existing;
  if (typeof document === 'undefined') return '';

  try {
    const size = 144;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      cachedFogNoiseUrls[key] = '';
      return '';
    }

    const rand = createPrng(isDarkText ? 918273 : 372819);
    const r = isDarkText ? 255 : 224;
    const g = isDarkText ? 255 : 238;
    const b = isDarkText ? 255 : 255;

    for (let i = 0; i < 42; i += 1) {
      const cx = rand() * size;
      const cy = rand() * size;
      const radius = 22 + rand() * 34;
      const alpha = 0.04 + rand() * 0.07;
      // Wrap across tile boundaries so the mist repeats seamlessly
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const x = cx + ox;
          const y = cy + oy;
          if (x + radius < 0 || x - radius > size || y + radius < 0 || y - radius > size) continue;
          const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
          grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`);
          grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const url = canvas.toDataURL('image/png');
    cachedFogNoiseUrls[key] = url;
    return url;
  } catch {
    cachedFogNoiseUrls[key] = '';
    return '';
  }
}

/**
 * Fine diagonal stripe urgent background for the `due` progress bar capsule.
 */
export function getDueStripeBackground(isDarkMode: boolean): string {
  if (isDarkMode) {
    return 'repeating-linear-gradient(-45deg, #e53935 0px, #e53935 3px, rgba(254, 202, 202, 0.78) 3px, rgba(254, 202, 202, 0.78) 5px)';
  }
  return 'repeating-linear-gradient(-45deg, #dc2626 0px, #dc2626 3px, #fecaca 3px, #fecaca 5px)';
}

export function buildFolderSummaryStats(
  deckCount: number,
  buckets: FolderBuckets,
  summaryDateKey: string
): FolderSummaryStats {
  return {
    deckCount: Math.max(0, Math.round(deckCount)),
    cardCount: Math.max(0, Math.round(buckets.total)),
    dueCount: Math.max(0, Math.round(buckets.due)),
    againCount: Math.max(0, Math.round(buckets.again)),
    hardCount: Math.max(0, Math.round(buckets.hard)),
    goodCount: Math.max(0, Math.round(buckets.good)),
    easyCount: Math.max(0, Math.round(buckets.easy)),
    summaryDateKey,
  };
}

export function areFolderSummariesEqual(
  a: FolderSummaryStats | undefined,
  b: FolderSummaryStats
): boolean {
  if (!a) return false;
  return (
    a.deckCount === b.deckCount &&
    a.cardCount === b.cardCount &&
    a.dueCount === b.dueCount &&
    a.againCount === b.againCount &&
    a.hardCount === b.hardCount &&
    a.goodCount === b.goodCount &&
    a.easyCount === b.easyCount &&
    a.summaryDateKey === b.summaryDateKey
  );
}

export function bucketsFromFolderSummary(summary: FolderSummaryStats): FolderBuckets {
  return finalizeBuckets(
    {
      due: Math.max(0, summary.dueCount),
      again: Math.max(0, summary.againCount),
      hard: Math.max(0, summary.hardCount),
      good: Math.max(0, summary.goodCount),
      easy: Math.max(0, summary.easyCount),
    },
    0,
    Math.max(0, summary.dueCount)
  );
}
