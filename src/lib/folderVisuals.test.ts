import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUCKET_DETAIL_LABELS,
  BUCKET_ORDER,
  MAX_CRACK_OPACITY,
  MAX_FOG_OPACITY,
  MAX_FROST_BLUR_PX,
  MAX_FROST_OPACITY,
  buildFolderSilhouettePath,
  classifyTapOrDrag,
  computeFolderBuckets,
  computeFolderBucketsIncremental,
  computeFolderCardTheme,
  computeFolderTitleFontSize,
  formatBucketPercentage,
  generateFolderCracks,
  getBucketDetailLabels,
  getContrastRatio,
  getFolderSymbolName,
  getTimeOfDayGradientStops,
  getVisibleDotWindow,
  isCapsuleTapDistance,
  isDragWithinSafeZone,
  mixRgb,
  type FolderBucketKey,
  type FolderBuckets,
} from './folderVisuals';
import {
  CURATED_SCIENCE_ICONS,
  classifyCustomIconValue,
  filterMaterialIcons,
  resolveFolderIcon,
} from './folderIcons';

test('computeFolderBuckets follows exact exhaustive 5-bucket rule in user timezone using lastRating', () => {
  // 2026-12-27T03:00:00Z is Dec 26 22:00 EST in America/New_York
  // and Dec 27 12:00 JST in Asia/Tokyo.
  const now = new Date('2026-12-27T03:00:00.000Z');
  const nyCards = [
    // Due: overdue
    { intervalDays: 3, lastRating: 'hard', nextReviewAt: '2026-12-25T00:00:00.000-05:00' },
    // Due: end of today in NY
    { intervalDays: 1, lastRating: 'again', nextReviewAt: '2026-12-26T23:59:59.000-05:00' },
    // Due: new card with no lastRating (even if future timestamp)
    { intervalDays: 0, lastRating: null, nextReviewAt: '2026-12-30T00:00:00.000-05:00' },
    // Due: missing timestamp
    { intervalDays: 7, lastRating: 'good' },
    // Due: future card with missing lastRating fallback
    { intervalDays: 5, nextReviewAt: '2026-12-29T00:00:00.000-05:00' },
    // Again: lastRating === 'again' and > end of today in NY (Dec 27 00:00 EST)
    { intervalDays: 2, lastRating: 'again', nextReviewAt: '2026-12-27T00:00:00.000-05:00' },
    // Hard: lastRating === 'hard' and not due (custom intervalDays works too)
    { intervalDays: 5, lastRating: 'hard', nextReviewAt: '2026-12-29T00:00:00.000-05:00' },
    // Good: lastRating === 'good' and not due
    { intervalDays: 14, lastRating: 'good', nextReviewAt: '2027-01-02T00:00:00.000-05:00' },
    // Easy: lastRating === 'easy' and not due
    { intervalDays: 30, lastRating: 'easy', nextReviewAt: '2027-01-05T00:00:00.000-05:00' },
  ];

  const nyBuckets = computeFolderBuckets(nyCards, 'America/New_York', now);
  assert.equal(nyBuckets.due, 5);
  assert.equal(nyBuckets.again, 1);
  assert.equal(nyBuckets.hard, 1);
  assert.equal(nyBuckets.good, 1);
  assert.equal(nyBuckets.easy, 1);
  assert.equal(nyBuckets.total, nyCards.length);
  assert.equal(nyBuckets.dominantBucket, 'due');
  assert.equal(nyBuckets.segments.length, 5);
  const sumPercent = nyBuckets.segments.reduce((acc, s) => acc + s.widthPercent, 0);
  assert.ok(Math.abs(sumPercent - 100) < 0.001);

  // Boundary card Dec 27 00:00 EST is Dec 27 14:00 JST -> STILL due in Tokyo
  const boundaryCard = [{ intervalDays: 1, lastRating: 'again', nextReviewAt: '2026-12-27T00:00:00.000-05:00' }];
  assert.equal(computeFolderBuckets(boundaryCard, 'America/New_York', now).again, 1);
  assert.equal(computeFolderBuckets(boundaryCard, 'Asia/Tokyo', now).due, 1);
});

test('computeFolderBuckets omits zero-count segments and reports null dominant when empty', () => {
  const now = new Date('2026-12-27T12:00:00.000Z');
  const empty = computeFolderBuckets([], 'UTC', now);
  assert.equal(empty.total, 0);
  assert.equal(empty.dueRatio, 0);
  assert.equal(empty.dominantBucket, null);
  assert.deepEqual(empty.segments, []);

  const sparse = computeFolderBuckets(
    [
      { intervalDays: 14, lastRating: 'good', nextReviewAt: '2027-01-03T00:00:00.000Z' },
      { intervalDays: 21, lastRating: 'easy', nextReviewAt: '2027-01-06T00:00:00.000Z' },
      { intervalDays: 21, lastRating: 'easy', nextReviewAt: '2027-01-06T00:00:00.000Z' },
    ],
    'UTC',
    now
  );
  assert.deepEqual(
    sparse.segments.map((s) => ({ key: s.key, count: s.count, tooltip: s.tooltip })),
    [
      { key: 'good', count: 1, tooltip: 'Good: 1' },
      { key: 'easy', count: 2, tooltip: 'Easy: 2' },
    ]
  );
  assert.equal(sparse.dominantBucket, 'easy');
});

test('time-of-day gradient smoothly shifts across 24 hours without discontinuities', () => {
  const morning = getTimeOfDayGradientStops(new Date(2026, 5, 1, 8, 30), false);
  const afternoon = getTimeOfDayGradientStops(new Date(2026, 5, 1, 13, 30), false);
  const evening = getTimeOfDayGradientStops(new Date(2026, 5, 1, 18, 30), false);
  const night = getTimeOfDayGradientStops(new Date(2026, 5, 1, 0, 0), false);

  assert.ok(morning.start.r > morning.start.b, 'morning should be warm cream');
  assert.ok(afternoon.start.b > afternoon.start.r, 'afternoon should be soft sky blue');
  assert.ok(evening.start.r > evening.start.g, 'evening should be sunset orange/pink');
  assert.ok(night.start.b > night.start.r && night.start.r < 90, 'night should be deep indigo');

  const justBeforeMidnight = getTimeOfDayGradientStops(new Date(2026, 5, 1, 23, 59), false);
  assert.ok(Math.abs(justBeforeMidnight.start.r - night.start.r) <= 2);
  assert.ok(Math.abs(justBeforeMidnight.start.b - night.start.b) <= 2);
});

test('matte plum frosting, zero blur/glow, cracks scaling, and WCAG AA contrast hold across all hours & modes', () => {
  const buckets: Array<FolderBucketKey | null> = [null, 'due', 'again', 'hard', 'good', 'easy'];
  const dueRatios = [0, 0.25, 0.5, 0.75, 1];

  // Top card at 0% due: zero frost, zero cracks, zero blur, zero fog outside
  const zeroDueTop = computeFolderCardTheme({
    date: new Date(2026, 5, 1, 10, 0),
    isDarkMode: false,
    dueRatio: 0,
    dominantBucket: 'good',
    isTopCard: true,
  });
  assert.equal(zeroDueTop.frostOpacity, 0);
  assert.equal(zeroDueTop.frostBlurPx, 0);
  assert.equal(zeroDueTop.fogOpacity, 0);
  assert.equal(zeroDueTop.fogPlumeCss, 'none');
  assert.equal(zeroDueTop.fogRimShadowCss, 'none');
  assert.equal(zeroDueTop.crackOpacity, 0);
  assert.equal(zeroDueTop.crackThreshold, 0);

  // Top card at 100% due: max dry edge frost and angular cracks, still zero blur/glow/outer fog
  const fullDueTop = computeFolderCardTheme({
    date: new Date(2026, 5, 1, 10, 0),
    isDarkMode: false,
    dueRatio: 1,
    dominantBucket: 'due',
    isTopCard: true,
  });
  assert.equal(fullDueTop.frostOpacity, MAX_FROST_OPACITY);
  assert.equal(fullDueTop.frostBlurPx, 0);
  assert.equal(MAX_FROST_BLUR_PX, 0);
  assert.equal(fullDueTop.fogOpacity, MAX_FOG_OPACITY);
  assert.equal(fullDueTop.fogPlumeCss, 'none');
  assert.equal(fullDueTop.fogRimShadowCss, 'none');
  assert.equal(fullDueTop.tabHighlightCss, 'rgba(0, 0, 0, 0)');
  assert.equal(fullDueTop.crackOpacity, MAX_CRACK_OPACITY);
  assert.equal(fullDueTop.crackThreshold, 1);

  const fullDueBehind = computeFolderCardTheme({
    date: new Date(2026, 5, 1, 10, 0),
    isDarkMode: false,
    dueRatio: 1,
    dominantBucket: 'due',
    isTopCard: false,
  });
  assert.equal(fullDueBehind.frostBlurPx, 0);
  assert.equal(fullDueBehind.fogOpacity, MAX_FOG_OPACITY);

  // Check WCAG AA (>= 4.5:1) across every hour, theme, bucket, and due ratio on the clear matte plum center
  for (const isDarkMode of [false, true]) {
    for (let hour = 0; hour < 24; hour += 1) {
      const date = new Date(2026, 5, 1, hour, 0);
      for (const dominantBucket of buckets) {
        for (const dueRatio of dueRatios) {
          const theme = computeFolderCardTheme({
            date,
            isDarkMode,
            dueRatio,
            dominantBucket,
            isTopCard: true,
          });
          assert.equal(theme.isDarkText, false, `Matte plum card must keep warm cream ink (h=${hour}, b=${dominantBucket}, due=${dueRatio})`);
          assert.equal(theme.frostBlurPx, 0);
          assert.equal(theme.fogPlumeCss, 'none');
          assert.equal(theme.fogRimShadowCss, 'none');
          const primaryContrast = Math.min(
            getContrastRatio(theme.primaryTextRgb, theme.gradientStart),
            getContrastRatio(theme.primaryTextRgb, theme.gradientEnd)
          );
          const mutedContrast = Math.min(
            getContrastRatio(theme.mutedTextRgb, theme.gradientStart),
            getContrastRatio(theme.mutedTextRgb, theme.gradientEnd)
          );
          assert.ok(
            primaryContrast >= 4.5,
            `Primary contrast ${primaryContrast.toFixed(2)} < 4.5 (dark=${isDarkMode}, h=${hour}, b=${dominantBucket}, due=${dueRatio})`
          );
          assert.ok(
            mutedContrast >= 4.5,
            `Muted contrast ${mutedContrast.toFixed(2)} < 4.5 (dark=${isDarkMode}, h=${hour}, b=${dominantBucket}, due=${dueRatio})`
          );
        }
      }
    }
  }
});

test('folder silhouette path and semantic icons generate cleanly', () => {
  const path = buildFolderSilhouettePath(480, 260);
  assert.ok(path.startsWith('M 0 '));
  assert.ok(path.endsWith('Z'));
  assert.ok(path.includes('C '));
  assert.equal(getFolderSymbolName('Organic Chemistry'), 'science');
  assert.equal(getFolderSymbolName('Spanish Essentials'), 'translate');
  assert.equal(getFolderSymbolName('World History'), 'history_edu');
  assert.equal(getFolderSymbolName('General Notes'), 'folder');
});

test('computeFolderBuckets counts tomorrow cards accurately in user timezone', () => {
  // 2026-12-27T03:00:00Z is Dec 26 22:00 EST in America/New_York
  // Tomorrow in NY is Dec 27 00:00 EST -> Dec 27 23:59:59.999 EST
  const now = new Date('2026-12-27T03:00:00.000Z');
  const cards = [
    { intervalDays: 1, lastRating: 'again', nextReviewAt: '2026-12-27T00:00:00.000-05:00' }, // tomorrow (NY)
    { intervalDays: 1, lastRating: 'again', nextReviewAt: '2026-12-27T23:30:00.000-05:00' }, // tomorrow (NY)
    { intervalDays: 3, lastRating: 'hard', nextReviewAt: '2026-12-28T00:00:00.000-05:00' }, // day after tomorrow
    { intervalDays: 1, lastRating: 'again', nextReviewAt: '2026-12-26T23:00:00.000-05:00' }, // today (due)
  ];

  const ny = computeFolderBuckets(cards, 'America/New_York', now);
  assert.equal(ny.tomorrow, 2);
  assert.equal(ny.due, 1);
  assert.equal(ny.again, 2);
  assert.equal(ny.hard, 1);
});

test('computeFolderBucketsIncremental processes >500 cards across multiple chunks to exact totals', async () => {
  const now = new Date('2026-12-27T12:00:00.000Z');
  const cards = Array.from({ length: 950 }, (_, idx) => {
    const mod = idx % 5;
    if (mod === 0) return { intervalDays: 0, lastRating: null, nextReviewAt: '2026-12-27T08:00:00.000Z' }; // due (190)
    if (mod === 1) return { intervalDays: 1, lastRating: 'again', nextReviewAt: '2026-12-28T08:00:00.000Z' }; // again + tomorrow (190)
    if (mod === 2) return { intervalDays: 5, lastRating: 'hard', nextReviewAt: '2026-12-30T08:00:00.000Z' }; // hard (190)
    if (mod === 3) return { intervalDays: 12, lastRating: 'good', nextReviewAt: '2027-01-03T08:00:00.000Z' }; // good (190)
    return { intervalDays: 21, lastRating: 'easy', nextReviewAt: '2027-01-06T08:00:00.000Z' }; // easy (190)
  });

  const updates: Array<{ total: number; done: boolean; buckets: FolderBuckets }> = [];
  await new Promise<void>((resolve) => {
    computeFolderBucketsIncremental(
      cards,
      'UTC',
      now,
      (buckets, done) => {
        updates.push({ total: buckets.total, done, buckets });
        if (done) resolve();
      },
      400
    );
  });

  assert.equal(updates.length, 3);
  assert.equal(updates[0].total, 400);
  assert.equal(updates[0].done, false);
  assert.equal(updates[1].total, 800);
  assert.equal(updates[1].done, false);
  assert.equal(updates[2].total, 950);
  assert.equal(updates[2].done, true);
  assert.deepEqual(
    {
      due: updates[2].buckets.due,
      again: updates[2].buckets.again,
      hard: updates[2].buckets.hard,
      good: updates[2].buckets.good,
      easy: updates[2].buckets.easy,
      tomorrow: updates[2].buckets.tomorrow,
    },
    { due: 190, again: 190, hard: 190, good: 190, easy: 190, tomorrow: 190 }
  );
});

test('isDragWithinSafeZone enforces 20dp edge guard and middle 70% card zone', () => {
  const base = { viewportWidth: 400, cardLeft: 20, cardWidth: 360 };
  // Screen edge guard (<= 20 or >= 380)
  assert.equal(isDragWithinSafeZone({ ...base, clientX: 15 }), false);
  assert.equal(isDragWithinSafeZone({ ...base, clientX: 20 }), false);
  assert.equal(isDragWithinSafeZone({ ...base, clientX: 380 }), false);
  assert.equal(isDragWithinSafeZone({ ...base, clientX: 390 }), false);

  // Outer 15% of card (15% of 360 = 54px -> safe card zone is 74..326)
  assert.equal(isDragWithinSafeZone({ ...base, clientX: 50 }), false);
  assert.equal(isDragWithinSafeZone({ ...base, clientX: 340 }), false);

  // Middle 70% of card
  assert.equal(isDragWithinSafeZone({ ...base, clientX: 74 }), true);
  assert.equal(isDragWithinSafeZone({ ...base, clientX: 200 }), true);
  assert.equal(isDragWithinSafeZone({ ...base, clientX: 326 }), true);
});

test('classifyTapOrDrag requires < 10px movement AND < 300ms duration for tap', () => {
  assert.equal(classifyTapOrDrag(0, 0, 120), 'tap');
  assert.equal(classifyTapOrDrag(6, 7, 299), 'tap'); // hypot = ~9.22
  assert.equal(classifyTapOrDrag(6, 8, 100), 'drag'); // hypot = 10
  assert.equal(classifyTapOrDrag(2, 2, 300), 'drag'); // duration = 300ms
});

test('getVisibleDotWindow caps visible dots at 7 with ellipsis when M > 7', () => {
  assert.deepEqual(getVisibleDotWindow(5, 2, 7), {
    indices: [0, 1, 2, 3, 4],
    showLeadingEllipsis: false,
    showTrailingEllipsis: false,
  });
  assert.deepEqual(getVisibleDotWindow(7, 6, 7), {
    indices: [0, 1, 2, 3, 4, 5, 6],
    showLeadingEllipsis: false,
    showTrailingEllipsis: false,
  });
  assert.deepEqual(getVisibleDotWindow(10, 0, 7), {
    indices: [0, 1, 2, 3, 4, 5, 6],
    showLeadingEllipsis: false,
    showTrailingEllipsis: true,
  });
  assert.deepEqual(getVisibleDotWindow(10, 5, 7), {
    indices: [2, 3, 4, 5, 6, 7, 8],
    showLeadingEllipsis: true,
    showTrailingEllipsis: true,
  });
  assert.deepEqual(getVisibleDotWindow(10, 9, 7), {
    indices: [3, 4, 5, 6, 7, 8, 9],
    showLeadingEllipsis: true,
    showTrailingEllipsis: false,
  });
});

test('computeFolderCardTheme hides frost and cracks for empty and zero-due folders', () => {
  const date = new Date(2026, 5, 1, 13, 30);
  const emptyTheme = computeFolderCardTheme({
    date,
    isDarkMode: false,
    dueRatio: 0.9,
    dominantBucket: 'due',
    isTopCard: true,
    isEmptyFolder: true,
  });
  assert.equal(emptyTheme.frostOpacity, 0);
  assert.equal(emptyTheme.crackOpacity, 0);

  const zeroDueTheme = computeFolderCardTheme({
    date,
    isDarkMode: false,
    dueRatio: 0.8,
    dominantBucket: 'good',
    isTopCard: true,
    isZeroDue: true,
  });
  const normalTheme = computeFolderCardTheme({
    date,
    isDarkMode: false,
    dueRatio: 0,
    dominantBucket: 'good',
    isTopCard: true,
    isZeroDue: false,
  });
  assert.equal(zeroDueTheme.frostOpacity, 0);
  assert.equal(zeroDueTheme.fogOpacity, 0);
  assert.equal(zeroDueTheme.crackOpacity, 0);
  assert.notEqual(zeroDueTheme.gradientCss, normalTheme.gradientCss);
});

test('generateFolderCracks creates a few deterministic angular corner cracks strictly outside the text and progress safe zone', () => {
  const chemA = generateFolderCracks('folder-chem-1');
  const chemB = generateFolderCracks('folder-chem-1');
  const physics = generateFolderCracks('folder-physics-2');

  assert.ok(chemA.length >= 3 && chemA.length <= 6, `Expected 3–6 corner crack paths, got ${chemA.length}`);
  assert.deepEqual(chemA, chemB, 'Same seed should produce deterministic fractures');
  assert.notDeepEqual(chemA, physics, 'Different folders should get unique corner fractures');

  const uniqueCorners = new Set(chemA.map((c) => c.cornerId));
  assert.ok(uniqueCorners.size >= 2 && uniqueCorners.size <= 3, `Expected 2–3 corners, got ${uniqueCorners.size}`);
  assert.ok(chemA.some((c) => c.revealThreshold === 0));
  assert.ok(chemA.some((c) => c.revealThreshold >= 0.3));
  assert.ok(chemA.every((c) => c.d.startsWith('M ') && c.strokeWidth >= 0.5 && c.strokeWidth <= 1.2));

  // Verify NO crack vertex enters the central text/progress safe zone (y strictly between 96 and 288)
  for (const crack of chemA) {
    const coords = [...crack.d.matchAll(/[ML]\s+(-?[\d.]+)\s+(-?[\d.]+)/g)];
    for (const m of coords) {
      const y = Number(m[2]);
      assert.ok(
        y <= 94 || y >= 292,
        `Crack vertex y=${y} intruded into text/progress safe zone on ${crack.cornerId}`
      );
    }
  }
});

test('computeFolderTitleFontSize starts at 34px and shrinks for long folder names', () => {
  assert.equal(computeFolderTitleFontSize('Biology'), 34);
  assert.equal(computeFolderTitleFontSize('Organic Chemistry'), 34);
  assert.ok(computeFolderTitleFontSize('Molecular Pharmacology Basics') < 34);
  assert.ok(computeFolderTitleFontSize('Very Long Comprehensive Organic Chemistry Notes') <= 25);
  assert.equal(computeFolderTitleFontSize('Neuropharmacology'), 26);
  assert.equal(computeFolderTitleFontSize('Biology', true), 23);
});

test('folderIcons helpers classify emoji/ascii, filter curated icons, and resolve legacy folders', () => {
  assert.equal(CURATED_SCIENCE_ICONS.length, 7);
  assert.equal(classifyCustomIconValue('π'), 'ascii');
  assert.equal(classifyCustomIconValue('∑'), 'ascii');
  assert.equal(classifyCustomIconValue('∫'), 'ascii');
  assert.equal(classifyCustomIconValue('Ω'), 'ascii');
  assert.equal(classifyCustomIconValue('∆'), 'ascii');
  assert.equal(classifyCustomIconValue('🧪'), 'emoji');

  const phys = filterMaterialIcons('physics');
  assert.ok(phys.results.some((entry) => entry.name === 'science'));

  const custom = filterMaterialIcons('my_custom_symbol');
  assert.equal(custom.customCandidate, 'my_custom_symbol');

  assert.deepEqual(
    resolveFolderIcon({ name: 'Random Name', iconType: 'ascii', iconValue: 'π' }),
    { iconType: 'ascii', iconValue: 'π' }
  );
  assert.deepEqual(
    resolveFolderIcon({ name: 'Spanish 101' }),
    { iconType: 'material', iconValue: 'translate' }
  );
});

test('capsule progress bar helpers enforce <8px tap rule, category order, and percentage formatting', () => {
  assert.deepEqual(BUCKET_ORDER, ['due', 'again', 'hard', 'good', 'easy']);
  assert.equal(BUCKET_DETAIL_LABELS.due, 'Due');
  assert.equal(BUCKET_DETAIL_LABELS.again, 'Again (1 day)');
  assert.equal(BUCKET_DETAIL_LABELS.hard, 'Hard (3 days)');
  assert.equal(BUCKET_DETAIL_LABELS.good, 'Good (7 days)');
  assert.equal(BUCKET_DETAIL_LABELS.easy, 'Easy (10 days)');

  const customLabels = getBucketDetailLabels({ again: 2, hard: 5, good: 12, easy: 21 });
  assert.equal(customLabels.again, 'Again (2 days)');
  assert.equal(customLabels.hard, 'Hard (5 days)');
  assert.equal(customLabels.good, 'Good (12 days)');
  assert.equal(customLabels.easy, 'Easy (21 days)');

  assert.equal(isCapsuleTapDistance(0, 0), true);
  assert.equal(isCapsuleTapDistance(5, 5), true); // ~7.07px < 8px
  assert.equal(isCapsuleTapDistance(8, 0), false);
  assert.equal(isCapsuleTapDistance(6, 6), false); // ~8.49px >= 8px

  assert.equal(formatBucketPercentage(0, 10), '0%');
  assert.equal(formatBucketPercentage(1, 250), '<1%');
  assert.equal(formatBucketPercentage(1, 3), '33%');
  assert.equal(formatBucketPercentage(2, 3), '67%');
  assert.equal(formatBucketPercentage(10, 10), '100%');
});

test('computeFolderBuckets tracks overdue backlog vs today-only due cards and softens frost, blur, and cracks', () => {
  const now = new Date('2026-12-27T12:00:00.000Z');

  // 1) Today-only due cards (no backlog)
  const todayOnlyCards = Array.from({ length: 8 }, () => ({
    intervalDays: 0,
    nextReviewAt: '2026-12-27T00:00:00.000Z',
  }));
  const todayOnlyBuckets = computeFolderBuckets(todayOnlyCards, 'UTC', now);
  assert.equal(todayOnlyBuckets.due, 8);
  assert.equal(todayOnlyBuckets.overdue, 0);

  // 2) Backlogged due cards (>= 5 due, with overdue)
  const backlogCards = Array.from({ length: 8 }, () => ({
    intervalDays: 1,
    nextReviewAt: '2026-12-25T00:00:00.000Z',
  }));
  const backlogBuckets = computeFolderBuckets(backlogCards, 'UTC', now);
  assert.equal(backlogBuckets.due, 8);
  assert.equal(backlogBuckets.overdue, 8);

  const date = new Date(2026, 5, 1, 13, 30);
  const fullBacklogTheme = computeFolderCardTheme({
    date,
    isDarkMode: false,
    dueRatio: backlogBuckets.dueRatio,
    dueCount: backlogBuckets.due,
    overdueCount: backlogBuckets.overdue,
    dominantBucket: 'due',
    isTopCard: true,
  });
  const todayOnlyTheme = computeFolderCardTheme({
    date,
    isDarkMode: false,
    dueRatio: todayOnlyBuckets.dueRatio,
    dueCount: todayOnlyBuckets.due,
    overdueCount: todayOnlyBuckets.overdue,
    dominantBucket: 'due',
    isTopCard: true,
  });
  const smallBacklogTheme = computeFolderCardTheme({
    date,
    isDarkMode: false,
    dueRatio: 1,
    dueCount: 3,
    overdueCount: 3,
    dominantBucket: 'due',
    isTopCard: true,
  });
  const smallTodayOnlyTheme = computeFolderCardTheme({
    date,
    isDarkMode: false,
    dueRatio: 1,
    dueCount: 2,
    overdueCount: 0,
    dominantBucket: 'due',
    isTopCard: true,
  });

  // Today-only (no backlog) gets significantly less frost, fog, and cracks (and zero blur for matte ice)
  assert.ok(todayOnlyTheme.frostOpacity < fullBacklogTheme.frostOpacity);
  assert.equal(todayOnlyTheme.frostBlurPx, 0);
  assert.equal(fullBacklogTheme.frostBlurPx, 0);
  assert.ok(todayOnlyTheme.fogOpacity < fullBacklogTheme.fogOpacity);
  assert.ok(todayOnlyTheme.crackOpacity < fullBacklogTheme.crackOpacity);
  assert.ok(todayOnlyTheme.crackThreshold < fullBacklogTheme.crackThreshold);

  // Net due < 5 cards gets significantly less frost, fog, and cracks
  assert.ok(smallBacklogTheme.frostOpacity < fullBacklogTheme.frostOpacity);
  assert.ok(smallBacklogTheme.fogOpacity < fullBacklogTheme.fogOpacity);
  assert.ok(smallBacklogTheme.crackOpacity < fullBacklogTheme.crackOpacity);
  assert.ok(smallBacklogTheme.crackThreshold < fullBacklogTheme.crackThreshold);

  // Both conditions combined (< 5 due AND no backlog) is even lighter, yet non-zero
  assert.ok(smallTodayOnlyTheme.frostOpacity > 0 && smallTodayOnlyTheme.frostOpacity < smallBacklogTheme.frostOpacity);
  assert.equal(smallTodayOnlyTheme.frostBlurPx, 0);
  assert.ok(smallTodayOnlyTheme.crackOpacity > 0 && smallTodayOnlyTheme.crackOpacity < smallBacklogTheme.crackOpacity);
});


