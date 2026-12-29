import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createShuffledSeriesPool,
  evaluateSeriesAttempt,
  parseSeriesFrontBlock,
  parseSeriesItemsList,
  placeChipInTray,
  returnChipToPool,
  validateSeriesItems,
} from './seriesCard.ts';

test('validateSeriesItems enforces >= 2 non-empty items and trims whitespace', () => {
  const tooFew = validateSeriesItems(['Only one', '   ']);
  assert.equal(tooFew.valid, false);
  assert.ok(tooFew.error);

  const ok = validateSeriesItems(['  F  ', ' O ', ' N ']);
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.items, ['F', 'O', 'N']);
  assert.equal(ok.error, null);
});

test('createShuffledSeriesPool assigns unique IDs and never matches canonical order when length > 1', () => {
  const items = ['F', 'O', 'N', 'Cl'];
  // Constant RNG that would normally yield an identity/predictable permutation
  const zeroRng = () => 0.999999;
  const pool = createShuffledSeriesPool(items, 'card-1', zeroRng);
  assert.equal(pool.length, 4);
  assert.equal(new Set(pool.map((c) => c.id)).size, 4);
  assert.notDeepEqual(
    pool.map((c) => c.text),
    items
  );

  // Even 2-item series must differ from canonical order
  const twoPool = createShuffledSeriesPool(['First', 'Second'], 'card-2', zeroRng);
  assert.deepEqual(
    twoPool.map((c) => c.text),
    ['Second', 'First']
  );

  // Handles duplicate item texts with distinct IDs
  const dupPool = createShuffledSeriesPool(['CH3', 'CH3'], 'card-3', zeroRng);
  assert.equal(new Set(dupPool.map((c) => c.id)).size, 2);
  assert.deepEqual(
    dupPool.map((c) => c.canonicalIndex),
    [1, 0]
  );
});

test('placeChipInTray and returnChipToPool support filling first open slot and fixing misclicks', () => {
  const items = ['A', 'B', 'C'];
  const pool0 = createShuffledSeriesPool(items, 'c1', () => 0.25);
  let tray: Array<(typeof pool0)[number] | null> = [null, null, null];
  let pool = pool0;

  ({ tray, pool } = placeChipInTray(tray, pool, pool[0].id));
  ({ tray, pool } = placeChipInTray(tray, pool, pool[0].id));
  assert.equal(pool.length, 1);
  assert.ok(tray[0] && tray[1] && tray[2] === null);

  // Return slot 0 to pool, then place remaining chip -> goes into slot 0 (lowest empty)
  const returnedChipId = tray[0]!.id;
  ({ tray, pool } = returnChipToPool(tray, pool, 0));
  assert.equal(tray[0], null);
  assert.equal(pool.length, 2);
  assert.ok(pool.some((c) => c.id === returnedChipId));

  ({ tray, pool } = placeChipInTray(tray, pool, pool[0].id));
  assert.ok(tray[0] !== null);
  assert.equal(tray[2], null);
});

test('evaluateSeriesAttempt grades each tray position against seriesItems', () => {
  const items = ['F', 'O', 'N'];
  const chips = items.map((text, idx) => ({ id: `c::${idx}`, text, canonicalIndex: idx }));
  const attempt = [chips[0], chips[2], chips[1]]; // F (right), N (wrong), O (wrong)
  const result = evaluateSeriesAttempt(attempt, items);

  assert.equal(result.correctCount, 1);
  assert.equal(result.totalCount, 3);
  assert.equal(result.allCorrect, false);
  assert.deepEqual(
    result.slots.map((s) => s.isCorrect),
    [true, false, false]
  );

  const perfect = evaluateSeriesAttempt(chips, items);
  assert.equal(perfect.allCorrect, true);
  assert.equal(perfect.correctCount, 3);
});

test('parseSeriesItemsList trims and strips backticks/quotes around items', () => {
  assert.deepEqual(parseSeriesItemsList('`F`, "O", \'N\',   Cl  '), ['F', 'O', 'N', 'Cl']);
});

test('parseSeriesItemsList preserves commas inside LaTeX math, braces, parens, and SMILES tokens', () => {
  assert.deepEqual(
    parseSeriesItemsList(
      '$f(x, y)$, $\\ce{H2O}$, @smiles{CC(=O)O}, "$1, 2$-diol", [0, 1]'
    ),
    ['$f(x, y)$', '$\\ce{H2O}$', '@smiles{CC(=O)O}', '$1, 2$-diol', '[0, 1]']
  );

  // Unmatched dollar sign does not swallow subsequent top-level commas
  assert.deepEqual(parseSeriesItemsList('$5, Step 2, Step 3'), ['$5', 'Step 2', 'Step 3']);
});

test('parseSeriesFrontBlock parses special(series): case-insensitively with optional spaces and title', () => {
  const withTitle = parseSeriesFrontBlock(
    'Arrange in decreasing electronegativity\nspecial (Series): `F`, O, "N", Cl'
  );
  assert.equal(withTitle.isSeries, true);
  assert.equal(withTitle.title, 'Arrange in decreasing electronegativity');
  assert.deepEqual(withTitle.seriesItems, ['F', 'O', 'N', 'Cl']);
  assert.equal(withTitle.error, null);

  const richSeries = parseSeriesFrontBlock(
    'Arrange by bond order ($1 \\to 3$):\nspecial(series): @smiles{CC}, @smiles{C=C}, $\\ce{HC#CH}$'
  );
  assert.equal(richSeries.isSeries, true);
  assert.equal(richSeries.title, 'Arrange by bond order ($1 \\to 3$):');
  assert.deepEqual(richSeries.seriesItems, ['@smiles{CC}', '@smiles{C=C}', '$\\ce{HC#CH}$']);
  assert.equal(richSeries.error, null);

  const noTitle = parseSeriesFrontBlock('special(series): Alpha, Beta');
  assert.equal(noTitle.isSeries, true);
  assert.equal(noTitle.title, '');
  assert.deepEqual(noTitle.seriesItems, ['Alpha', 'Beta']);
  assert.equal(noTitle.error, null);

  const tooFew = parseSeriesFrontBlock('Title\nspecial(series): OnlyOne');
  assert.equal(tooFew.isSeries, true);
  assert.ok(tooFew.error);

  const normal = parseSeriesFrontBlock('Regular question?\n@yesno{yes}');
  assert.equal(normal.isSeries, false);
});
