import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createShuffledFillinPool,
  evaluateFillinAttempt,
  FILLIN_TOKEN_END,
  FILLIN_TOKEN_START,
  getActiveFillinBlankIndex,
  parseFillinQuestion,
  placeFillinChip,
  returnFillinChip,
} from './fillinCard.ts';

test('parseFillinQuestion parses single and multiple @fillin tokens with optional whitespace', () => {
  const parsed = parseFillinQuestion(
    'The capital of France is @fillin{ Paris }{ elements: Paris, London,  Berlin } on the @fillin{Seine}{elements:Seine, Thames}.'
  );

  assert.equal(parsed.isFillin, true);
  assert.equal(parsed.hasInvalidTokens, false);
  assert.equal(parsed.hasAutoAddedAnswers, false);
  assert.equal(parsed.blanks.length, 2);
  assert.equal(parsed.blanks[0].answer, 'Paris');
  assert.deepEqual(parsed.blanks[0].options, ['Paris', 'London', 'Berlin']);
  assert.equal(parsed.blanks[1].answer, 'Seine');
  assert.deepEqual(parsed.blanks[1].options, ['Seine', 'Thames']);
  assert.equal(
    parsed.displayMarkdown,
    `The capital of France is ${FILLIN_TOKEN_START}0${FILLIN_TOKEN_END} on the ${FILLIN_TOKEN_START}1${FILLIN_TOKEN_END}.`
  );
});

test('parseFillinQuestion preserves nested braces in LaTeX/mhchem/SMILES and ignores code blocks', () => {
  const parsed = parseFillinQuestion(
    [
      'Example code: `@fillin{ignored}{elements:a, b}`',
      '',
      'Reaction: $\\ce{H2O}$ + @fillin{$\\ce{Na}$}{elements:$\\ce{Na}$, $\\ce{K}$} -> @fillin{@smiles{c1ccccc1}}{elements:@smiles{c1ccccc1}, @smiles{CC}}',
    ].join('\n')
  );

  assert.equal(parsed.isFillin, true);
  assert.equal(parsed.hasInvalidTokens, false);
  assert.equal(parsed.blanks.length, 2);
  assert.equal(parsed.blanks[0].answer, '$\\ce{Na}$');
  assert.deepEqual(parsed.blanks[0].options, ['$\\ce{Na}$', '$\\ce{K}$']);
  assert.equal(parsed.blanks[1].answer, '@smiles{c1ccccc1}');
  assert.ok(parsed.displayMarkdown.includes('`@fillin{ignored}{elements:a, b}`'));
});

test('parseFillinQuestion flags empty answer, missing elements block, or empty options without crashing', () => {
  const emptyAnswer = parseFillinQuestion('Blank @fillin{   }{elements:a, b}');
  assert.equal(emptyAnswer.isFillin, false);
  assert.equal(emptyAnswer.hasInvalidTokens, true);
  assert.equal(emptyAnswer.invalidTokens[0].reason, 'empty-answer');

  const missingElements = parseFillinQuestion('Blank @fillin{Paris}');
  assert.equal(missingElements.isFillin, false);
  assert.equal(missingElements.hasInvalidTokens, true);
  assert.equal(missingElements.invalidTokens[0].reason, 'missing-elements');

  const wrongPrefix = parseFillinQuestion('Blank @fillin{Paris}{choices:Paris, London}');
  assert.equal(wrongPrefix.isFillin, false);
  assert.equal(wrongPrefix.hasInvalidTokens, true);
  assert.equal(wrongPrefix.invalidTokens[0].reason, 'missing-elements');

  const emptyOptions = parseFillinQuestion('Blank @fillin{Paris}{elements: ,  }');
  assert.equal(emptyOptions.isFillin, false);
  assert.equal(emptyOptions.hasInvalidTokens, true);
  assert.equal(emptyOptions.invalidTokens[0].reason, 'empty-elements');

  const mixedValidAndInvalid = parseFillinQuestion(
    'One @fillin{Paris}{elements:Paris, Rome} and two @fillin{}{elements:Seine}'
  );
  assert.equal(mixedValidAndInvalid.isFillin, true);
  assert.equal(mixedValidAndInvalid.blanks.length, 1);
  assert.equal(mixedValidAndInvalid.hasInvalidTokens, true);
});

test('parseFillinQuestion auto-adds missing ANSWER to options with hint flag', () => {
  const parsed = parseFillinQuestion('River: @fillin{Seine}{elements:Thames, Danube}');
  assert.equal(parsed.isFillin, true);
  assert.equal(parsed.hasInvalidTokens, false);
  assert.equal(parsed.hasAutoAddedAnswers, true);
  assert.equal(parsed.blanks[0].autoAddedAnswer, true);
  assert.deepEqual(parsed.blanks[0].options, ['Thames', 'Danube', 'Seine']);
});

test('createShuffledFillinPool deduplicates distractors, preserves N instances of repeated answers, and shuffles single-blank pools', () => {
  // Repeated correct answer across 2 blanks + duplicate distractors across blanks
  const multi = parseFillinQuestion(
    'First @fillin{ATP}{elements:ATP, ADP, AMP} and second @fillin{ATP}{elements:ATP, ADP, GTP}.'
  );
  const pool = createShuffledFillinPool(multi.blanks, 'card-1', () => 0.3);
  const texts = pool.map((c) => c.text);

  assert.equal(new Set(pool.map((c) => c.id)).size, pool.length);
  assert.equal(texts.filter((t) => t === 'ATP').length, 2);
  assert.equal(texts.filter((t) => t === 'ADP').length, 1);
  assert.equal(texts.filter((t) => t === 'AMP').length, 1);
  assert.equal(texts.filter((t) => t === 'GTP').length, 1);
  assert.equal(pool.length, 5);

  // Single blank with >1 options must not match original option order even with identity RNG
  const single = parseFillinQuestion('City: @fillin{Paris}{elements:Paris, London, Berlin}');
  const singlePool = createShuffledFillinPool(single.blanks, 'card-2', () => 0.999999);
  assert.notDeepEqual(
    singlePool.map((c) => c.text),
    ['Paris', 'London', 'Berlin']
  );

  // Single blank with 2 options
  const twoOpt = parseFillinQuestion('Pick: @fillin{Alpha}{elements:Alpha, Beta}');
  const twoPool = createShuffledFillinPool(twoOpt.blanks, 'card-3', () => 0.999999);
  assert.deepEqual(
    twoPool.map((c) => c.text),
    ['Beta', 'Alpha']
  );
});

test('placeFillinChip, returnFillinChip, and evaluateFillinAttempt support tap-to-place, tap-to-return, and case-insensitive check', () => {
  const parsed = parseFillinQuestion(
    'A @fillin{Paris}{elements:Paris, London} B @fillin{Seine}{elements:Seine}'
  );
  let pool = createShuffledFillinPool(parsed.blanks, 'c1', () => 0.25);
  let slots: Array<(typeof pool)[number] | null> = [null, null];

  assert.equal(getActiveFillinBlankIndex(slots), 0);

  const londonChip = pool.find((c) => c.text === 'London')!;
  ({ slots, pool } = placeFillinChip(slots, pool, londonChip.id));
  assert.equal(slots[0]?.text, 'London');
  assert.equal(getActiveFillinBlankIndex(slots), 1);

  // Return slot 0 back to pool -> slot 0 becomes active again
  ({ slots, pool } = returnFillinChip(slots, pool, 0));
  assert.equal(slots[0], null);
  assert.equal(getActiveFillinBlankIndex(slots), 0);
  assert.ok(pool.some((c) => c.id === londonChip.id));

  // Place lowercase 'paris' into slot 0 and 'Seine' into slot 1 -> case-insensitive match succeeds
  const parisChip = { id: 'custom-paris', text: '  paris ' };
  const seineChip = pool.find((c) => c.text === 'Seine')!;
  const result = evaluateFillinAttempt([parisChip, seineChip], parsed.blanks);

  assert.equal(result.allCorrect, true);
  assert.equal(result.correctCount, 2);
  assert.equal(result.slots[0].isCorrect, true);
  assert.equal(result.slots[1].isCorrect, true);
});
