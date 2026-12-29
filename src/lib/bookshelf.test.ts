import test from 'node:test';
import assert from 'node:assert/strict';
import type { Deck } from './flashcards';
import {
  BOOK_MATTE_COLORS,
  BOOK_MAX_HEIGHT_PX,
  BOOK_MAX_WIDTH_PX,
  BOOK_MIN_HEIGHT_PX,
  BOOK_MIN_WIDTH_PX,
  COVER_MAX_BYTES,
  DECK_TITLE_FONT_NAMES,
  DEFAULT_DECK_TITLE_FONT,
  DEFAULT_DECK_TITLE_STYLE,
  DOUBLE_TAP_WINDOW_MS,
  buildCoverImagePrompt,
  computeBookThickness,
  computeCenterCropRect,
  computeContrastRatio,
  computeEdgeAutoScrollSpeed,
  computeInsertionIndex,
  computeSpineTopCurvePx,
  computeVerticalTitleLayout,
  estimateDataUrlByteSize,
  evaluateBookTap,
  evaluateTitleContrast,
  generateRandomBookHeight,
  getDeckTitleFontOption,
  getNextPositionOnShelf,
  groupDecksIntoShelves,
  isValidDeckCoverDataUrl,
  moveDeckToShelfAndPosition,
  normalizeDeckTitleStyle,
  pickDefaultBookColor,
  resolveBookAppearance,
  splitTitleIntoTwoLines,
} from './bookshelf';

function makeDeck(overrides: Partial<Deck> & { id: string }): Deck {
  return {
    name: overrides.id,
    description: '',
    cards: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

test('DECK_TITLE_FONT_NAMES includes the exact 6 bundled title fonts', () => {
  assert.deepEqual(
    [...DECK_TITLE_FONT_NAMES],
    ['Inter', 'Playfair Display', 'Cinzel', 'Lora', 'Bebas Neue', 'Caveat']
  );
  assert.equal(DEFAULT_DECK_TITLE_FONT, 'Inter');
});

test('BOOK_MATTE_COLORS contains unique valid 6-digit hex colors', () => {
  const seen = new Set<string>();
  for (const color of BOOK_MATTE_COLORS) {
    assert.match(color.hex, /^#[0-9A-F]{6}$/);
    assert.equal(seen.has(color.hex), false);
    seen.add(color.hex);
  }
  assert.ok(BOOK_MATTE_COLORS.length >= 8);
});

test('buildCoverImagePrompt includes required style constraints and handles custom vs default subject', () => {
  const defaultPrompt = buildCoverImagePrompt('Organic Chemistry');
  assert.match(defaultPrompt, /9:21/);
  assert.match(defaultPrompt, /cloth|leather|aged paper|linen/i);
  assert.match(defaultPrompt, /matte/i);
  assert.match(defaultPrompt, /deep, muted colors/i);
  assert.match(defaultPrompt, /centered/i);
  assert.match(defaultPrompt, /middle area/i);
  assert.match(defaultPrompt, /no text/i);
  assert.match(defaultPrompt, /no logos/i);
  assert.match(defaultPrompt, /no borders/i);
  assert.match(defaultPrompt, /no 3D book mockup/i);
  assert.match(defaultPrompt, /Organic Chemistry/);

  const customPrompt = buildCoverImagePrompt('Organic Chemistry', 'Botanical pressed ferns on linen');
  assert.match(customPrompt, /Botanical pressed ferns on linen/);
  assert.doesNotMatch(customPrompt, /Artwork inspired by the subject/);
});

test('computeCenterCropRect center-crops wide and tall sources to 300x700 aspect ratio', () => {
  const wide = computeCenterCropRect(1400, 700, 300, 700);
  assert.equal(wide.sh, 700);
  assert.equal(wide.sy, 0);
  assert.equal(wide.sw, 300);
  assert.equal(wide.sx, 550);

  const tall = computeCenterCropRect(300, 1200, 300, 700);
  assert.equal(tall.sw, 300);
  assert.equal(tall.sx, 0);
  assert.equal(tall.sh, 700);
  assert.equal(tall.sy, 250);
});

test('isValidDeckCoverDataUrl enforces WebP format and 100 KB byte limit', () => {
  const valid = `data:image/webp;base64,${Buffer.from('hello-webp').toString('base64')}`;
  assert.equal(estimateDataUrlByteSize(valid), 10);
  assert.equal(isValidDeckCoverDataUrl(valid), true);

  assert.equal(isValidDeckCoverDataUrl('data:image/png;base64,AAAA'), false);
  assert.equal(isValidDeckCoverDataUrl('https://example.com/cover.webp'), false);

  const oversized = `data:image/webp;base64,${Buffer.alloc(COVER_MAX_BYTES + 10).toString('base64')}`;
  assert.equal(isValidDeckCoverDataUrl(oversized), false);
});

test('normalizeDeckTitleStyle clamps values and defaults cleanly', () => {
  assert.deepEqual(normalizeDeckTitleStyle(undefined), DEFAULT_DECK_TITLE_STYLE);
  assert.deepEqual(
    normalizeDeckTitleStyle({
      bgColor: '#f4ede0',
      transparency: 150,
      textColor: '#231a20',
      fontSize: 6,
      position: 'top',
    }),
    {
      bgColor: '#F4EDE0',
      transparency: 100,
      textColor: '#231A20',
      fontSize: 10,
      position: 'top',
    }
  );
});

test('evaluateTitleContrast flags low contrast and passes high contrast combinations', () => {
  assert.ok(computeContrastRatio('#FFFFFF', '#000000') > 20);
  const good = evaluateTitleContrast(DEFAULT_DECK_TITLE_STYLE, '#4A2C40');
  assert.equal(good.isLow, false);
  assert.ok(good.ratio >= 4.5);

  const low = evaluateTitleContrast(
    { ...DEFAULT_DECK_TITLE_STYLE, bgColor: '#231A20', textColor: '#3A2C34', transparency: 0 },
    '#4A2C40'
  );
  assert.equal(low.isLow, true);
  assert.ok(low.ratio < 4.5);

  const transparentLow = evaluateTitleContrast(
    { ...DEFAULT_DECK_TITLE_STYLE, bgColor: '#FFFFFF', textColor: '#4A2C40', transparency: 100 },
    '#4A2C40'
  );
  assert.equal(transparentLow.isLow, true);
});

test('computeVerticalTitleLayout caps at 60%, reduces slightly, and uses 2 vertical lines on wide books', () => {
  const inter = getDeckTitleFontOption('Inter');
  const shortLayout = computeVerticalTitleLayout('Notes', inter, 13, 48, 220);
  assert.equal(shortLayout.lines.length, 1);
  assert.equal(shortLayout.fontSizePx, 13);
  assert.equal(shortLayout.maxLabelHeightPx, Math.round(220 * 0.6));

  const wideLong = computeVerticalTitleLayout(
    'Organic Chemistry & Reactions',
    inter,
    13,
    84,
    240
  );
  assert.equal(wideLong.lines.length, 2);
  assert.ok(wideLong.fontSizePx >= 10 && wideLong.fontSizePx <= 13);

  const narrowLong = computeVerticalTitleLayout(
    'Organic Chemistry & Reactions',
    inter,
    13,
    48,
    220
  );
  assert.equal(narrowLong.lines.length, 1);
  assert.equal(narrowLong.fontSizePx, 11);

  assert.deepEqual(splitTitleIntoTwoLines('One Two Three Four'), ['One Two', 'Three Four']);
});

test('computeBookThickness enforces 48dp min and 96dp max reached at 60 cards', () => {
  assert.equal(computeBookThickness(-5), BOOK_MIN_WIDTH_PX);
  assert.equal(computeBookThickness(0), 48);
  assert.equal(computeBookThickness(30), 72);
  assert.equal(computeBookThickness(60), 96);
  assert.equal(computeBookThickness(150), BOOK_MAX_WIDTH_PX);
  assert.equal(computeBookThickness(Number.NaN), 48);
});

test('generateRandomBookHeight stays within [min, max] and varies with rng', () => {
  const low = generateRandomBookHeight(() => 0);
  const mid = generateRandomBookHeight(() => 0.5);
  const high = generateRandomBookHeight(() => 0.999);
  assert.equal(low, BOOK_MIN_HEIGHT_PX);
  assert.equal(high, BOOK_MAX_HEIGHT_PX);
  assert.ok(mid > low && mid < high);
});

test('pickDefaultBookColor avoids previous neighbor hex', () => {
  const avoid = BOOK_MATTE_COLORS[0].hex;
  const picked = pickDefaultBookColor(avoid, () => 0);
  assert.notEqual(picked.toUpperCase(), avoid.toUpperCase());
});

test('resolveBookAppearance preserves saved attributes and creates deterministic fallbacks for legacy decks', () => {
  const sampleCover = `data:image/webp;base64,${Buffer.from('webp-bytes').toString('base64')}`;
  const customStyle = {
    bgColor: '#F4EDE0',
    transparency: 15,
    textColor: '#231A20',
    fontSize: 15,
    position: 'bottom' as const,
  };
  const saved = resolveBookAppearance({
    id: 'deck-a',
    color: '#5d3549',
    bookHeight: 234,
    titleFont: 'Cinzel',
    titleStyle: customStyle,
    coverImage: sampleCover,
  });
  assert.equal(saved.color, '#5D3549');
  assert.equal(saved.height, 234);
  assert.equal(saved.titleFont, 'Cinzel');
  assert.deepEqual(saved.titleStyle, customStyle);
  assert.equal(saved.coverImage, sampleCover);

  const legacy1 = resolveBookAppearance({ id: 'legacy-1' });
  const legacy2 = resolveBookAppearance({ id: 'legacy-1' });
  assert.deepEqual(legacy1, legacy2);
  assert.equal(legacy1.titleFont, 'Inter');
  assert.deepEqual(legacy1.titleStyle, DEFAULT_DECK_TITLE_STYLE);
  assert.equal(legacy1.coverImage, null);
  assert.ok(legacy1.height >= BOOK_MIN_HEIGHT_PX && legacy1.height <= BOOK_MAX_HEIGHT_PX);
});

test('groupDecksIntoShelves starts with one shelf, keeps empty added shelves, and sorts by position then createdAt', () => {
  assert.deepEqual(groupDecksIntoShelves([], 1), [[]]);
  assert.deepEqual(groupDecksIntoShelves([], 3), [[], [], []]);

  const decks: Deck[] = [
    makeDeck({ id: 'b', shelfIndex: 0, position: 1 }),
    makeDeck({ id: 'a', shelfIndex: 0, position: 0 }),
    makeDeck({ id: 'legacy', createdAt: '2026-12-02T00:00:00.000Z' }),
    makeDeck({ id: 's2', shelfIndex: 2, position: 0 }),
  ];

  const shelves = groupDecksIntoShelves(decks, 2);
  assert.equal(shelves.length, 3);
  assert.deepEqual(
    shelves[0].map((d) => d.id),
    ['a', 'b', 'legacy']
  );
  assert.deepEqual(shelves[1], []);
  assert.deepEqual(
    shelves[2].map((d) => d.id),
    ['s2']
  );
});

test('moveDeckToShelfAndPosition handles intra-shelf reorder and cross-shelf moves with minimal diff updates', () => {
  const initial = groupDecksIntoShelves(
    [
      makeDeck({ id: 'd1', shelfIndex: 0, position: 0 }),
      makeDeck({ id: 'd2', shelfIndex: 0, position: 1 }),
      makeDeck({ id: 'd3', shelfIndex: 0, position: 2 }),
      makeDeck({ id: 'd4', shelfIndex: 1, position: 0 }),
    ],
    2
  );

  // Move d1 to index 2 on shelf 0 -> [d2, d3, d1]
  const intra = moveDeckToShelfAndPosition(initial, 'd1', 0, 2);
  assert.deepEqual(
    intra.shelves[0].map((d) => d.id),
    ['d2', 'd3', 'd1']
  );
  assert.deepEqual(intra.updates, [
    { deckId: 'd2', shelfIndex: 0, position: 0 },
    { deckId: 'd3', shelfIndex: 0, position: 1 },
    { deckId: 'd1', shelfIndex: 0, position: 2 },
  ]);

  // No-op move emits zero updates
  const noop = moveDeckToShelfAndPosition(initial, 'd2', 0, 1);
  assert.deepEqual(noop.updates, []);

  // Move d2 to shelf 1 at index 0 -> shelf 0: [d1, d3], shelf 1: [d2, d4]
  const cross = moveDeckToShelfAndPosition(initial, 'd2', 1, 0);
  assert.deepEqual(
    cross.shelves[0].map((d) => d.id),
    ['d1', 'd3']
  );
  assert.deepEqual(
    cross.shelves[1].map((d) => d.id),
    ['d2', 'd4']
  );
  assert.deepEqual(cross.updates, [
    { deckId: 'd3', shelfIndex: 0, position: 1 },
    { deckId: 'd2', shelfIndex: 1, position: 0 },
    { deckId: 'd4', shelfIndex: 1, position: 1 },
  ]);
});

test('computeInsertionIndex maps pointer X to correct slot', () => {
  const centers = [40, 110, 180];
  assert.equal(computeInsertionIndex(10, centers), 0);
  assert.equal(computeInsertionIndex(60, centers), 1);
  assert.equal(computeInsertionIndex(150, centers), 2);
  assert.equal(computeInsertionIndex(220, centers), 3);
});

test('computeEdgeAutoScrollSpeed triggers only inside edge zones', () => {
  assert.equal(computeEdgeAutoScrollSpeed(200, 0, 400, 56, 11), 0);
  assert.ok(computeEdgeAutoScrollSpeed(10, 0, 400, 56, 11) < 0);
  assert.ok(computeEdgeAutoScrollSpeed(390, 0, 400, 56, 11) > 0);
});

test('getNextPositionOnShelf appends cleanly', () => {
  assert.equal(getNextPositionOnShelf([], 0), 0);
  assert.equal(
    getNextPositionOnShelf(
      [
        makeDeck({ id: 'a', shelfIndex: 0, position: 0 }),
        makeDeck({ id: 'b', shelfIndex: 0, position: 4 }),
        makeDeck({ id: 'c', shelfIndex: 1, position: 9 }),
      ],
      0
    ),
    5
  );
});

test('computeSpineTopCurvePx scales subtly from 4px on thin books to 6px on thick books', () => {
  assert.equal(computeSpineTopCurvePx(48), 4);
  assert.equal(computeSpineTopCurvePx(72), 5);
  assert.equal(computeSpineTopCurvePx(96), 6);
  assert.equal(computeSpineTopCurvePx(20), 4);
  assert.equal(computeSpineTopCurvePx(200), 6);
  assert.equal(computeSpineTopCurvePx(Number.NaN), 4);
});

test('evaluateBookTap opens only on two taps of the same book within 300ms and resets afterwards', () => {
  assert.equal(DOUBLE_TAP_WINDOW_MS, 300);

  // First tap selects and records timestamp
  const first = evaluateBookTap(null, 'd1', 1000);
  assert.equal(first.action, 'select');
  assert.deepEqual(first.nextLastTap, { deckId: 'd1', timestampMs: 1000 });

  // Second tap on same deck at exactly 300ms opens and clears lastTap
  const secondOpen = evaluateBookTap(first.nextLastTap, 'd1', 1300);
  assert.equal(secondOpen.action, 'open');
  assert.equal(secondOpen.nextLastTap, null);

  // Triple tap after open starts fresh with 'select'
  const third = evaluateBookTap(secondOpen.nextLastTap, 'd1', 1420);
  assert.equal(third.action, 'select');

  // Tap after 300ms does not open
  const tooSlow = evaluateBookTap(first.nextLastTap, 'd1', 1301);
  assert.equal(tooSlow.action, 'select');
  assert.deepEqual(tooSlow.nextLastTap, { deckId: 'd1', timestampMs: 1301 });

  // Fast tap on a different deck selects the new deck instead of opening
  const differentDeck = evaluateBookTap(first.nextLastTap, 'd2', 1120);
  assert.equal(differentDeck.action, 'select');
  assert.deepEqual(differentDeck.nextLastTap, { deckId: 'd2', timestampMs: 1120 });

  // Clock skew backwards does not falsely open
  const clockBack = evaluateBookTap(first.nextLastTap, 'd1', 900);
  assert.equal(clockBack.action, 'select');
});

