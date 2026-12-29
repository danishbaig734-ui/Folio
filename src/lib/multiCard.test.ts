import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MULTI_TOKEN_END,
  MULTI_TOKEN_START,
  evaluateMultiAttempt,
  parseMultiOptionsList,
  parseMultiQuestion,
} from './multiCard.ts';

test('parseMultiQuestion treats plain questions and code-block tokens as non-multi', () => {
  const plain = parseMultiQuestion('What is benzene?');
  assert.equal(plain.isMulti, false);
  assert.equal(plain.hasMultiToken, false);
  assert.equal(plain.hasInvalidToken, false);

  const inCode = parseMultiQuestion(
    'Syntax example:\n```\n@multi{elements: a, b}{correct: a}\n```\nand `@multi{elements: x, y}{correct: x}`'
  );
  assert.equal(inCode.isMulti, false);
  assert.equal(inCode.hasMultiToken, false);
});

test('parseMultiQuestion parses valid @multi block with optional whitespace and preserves surrounding Markdown', () => {
  const q = [
    'Which effects stabilize a carbocation?',
    '@multi { elements :  Resonance ,  Hyperconjugation , Electromeric  } { correct : Resonance , Hyperconjugation }',
    'Explain why below.',
  ].join('\n');

  const parsed = parseMultiQuestion(q);
  assert.equal(parsed.isMulti, true);
  assert.equal(parsed.hasMultiToken, true);
  assert.equal(parsed.hasInvalidToken, false);
  assert.ok(parsed.activeBlock);
  assert.deepEqual(parsed.activeBlock.elements, [
    'Resonance',
    'Hyperconjugation',
    'Electromeric',
  ]);
  assert.deepEqual(parsed.activeBlock.correct, ['Resonance', 'Hyperconjugation']);
  assert.deepEqual(parsed.activeBlock.correctIndices, [0, 1]);
  assert.equal(parsed.hasAllOptionsCorrect, false);
  assert.ok(parsed.displayMarkdown.includes(`${MULTI_TOKEN_START}0${MULTI_TOKEN_END}`));
  assert.ok(parsed.displayMarkdown.includes('Which effects stabilize a carbocation?'));
  assert.ok(parsed.displayMarkdown.includes('Explain why below.'));
  assert.ok(
    parsed.normalizedQuestion.includes(
      '@multi{elements: Resonance, Hyperconjugation, Electromeric}{correct: Resonance, Hyperconjugation}'
    )
  );
});

test('parseMultiQuestion preserves commas inside LaTeX, mhchem, braces, parens, and inline code', () => {
  const list = parseMultiOptionsList('$f(x, y)$, $\\ce{HF}$, @smiles{c1ccccc1}, `a, b`, Plain');
  assert.deepEqual(list, ['$f(x, y)$', '$\\ce{HF}$', '@smiles{c1ccccc1}', '`a, b`', 'Plain']);
});

test('parseMultiQuestion allows single-answer MCQ and all-options-correct with hint', () => {
  const single = parseMultiQuestion('Pick one:\n@multi{elements: A, B, C}{correct: B}');
  assert.equal(single.isMulti, true);
  assert.deepEqual(single.activeBlock?.correct, ['B']);
  assert.equal(single.hasAllOptionsCorrect, false);

  const all = parseMultiQuestion('Select all noble gases:\n@multi{elements: He, Ne, Ar}{correct: He, Ne, Ar}');
  assert.equal(all.isMulti, true);
  assert.equal(all.hasAllOptionsCorrect, true);
  assert.ok(all.hints.some((h) => h.toLowerCase().includes('all options are correct')));
});

test('parseMultiQuestion enforces case-sensitive correct matching, deduplicates elements with warning, and flags invalid tokens', () => {
  const dup = parseMultiQuestion('Pick:\n@multi{elements: A, B, A, C}{correct: A}');
  assert.equal(dup.isMulti, true);
  assert.equal(dup.hasDuplicates, true);
  assert.deepEqual(dup.activeBlock?.elements, ['A', 'B', 'C']);
  assert.ok(dup.warnings.some((w) => w.toLowerCase().includes('duplicate')));

  const caseMismatch = parseMultiQuestion('Pick:\n@multi{elements: Paris, London}{correct: paris}');
  assert.equal(caseMismatch.isMulti, false);
  assert.equal(caseMismatch.hasInvalidToken, true);
  assert.ok(caseMismatch.errors.some((e) => e.reason === 'correct-not-in-elements'));

  const emptyCorrect = parseMultiQuestion('Pick:\n@multi{elements: A, B}{correct:   }');
  assert.equal(emptyCorrect.isMulti, false);
  assert.equal(emptyCorrect.hasInvalidToken, true);
  assert.ok(emptyCorrect.errors.some((e) => e.reason === 'empty-correct'));

  const missingCorrect = parseMultiQuestion('Pick:\n@multi{elements: A, B}');
  assert.equal(missingCorrect.isMulti, false);
  assert.equal(missingCorrect.hasInvalidToken, true);
  assert.ok(missingCorrect.errors.some((e) => e.reason === 'missing-correct'));

  const emptyElements = parseMultiQuestion('Pick:\n@multi{elements:  , }{correct: A}');
  assert.equal(emptyElements.isMulti, false);
  assert.equal(emptyElements.hasInvalidToken, true);
  assert.ok(emptyElements.errors.some((e) => e.reason === 'empty-elements'));

  const unclosed = parseMultiQuestion('Pick:\n@multi{elements: A, B}{correct: A');
  assert.equal(unclosed.isMulti, false);
  assert.equal(unclosed.hasInvalidToken, true);
  assert.ok(unclosed.errors.some((e) => e.reason === 'unclosed'));
});

test('parseMultiQuestion warns about multiple @multi blocks and flags mixing with @fillin', () => {
  const twoBlocks = parseMultiQuestion(
    'Q:\n@multi{elements: A, B}{correct: A}\n@multi{elements: C, D}{correct: D}'
  );
  assert.equal(twoBlocks.isMulti, true);
  assert.equal(twoBlocks.hasExtraBlocks, true);
  assert.equal(twoBlocks.extraBlockCount, 1);
  assert.deepEqual(twoBlocks.activeBlock?.elements, ['A', 'B']);
  assert.ok(twoBlocks.displayMarkdown.includes('@multi{elements: C, D}{correct: D}'));

  const mixed = parseMultiQuestion(
    'Fill @fillin{Paris}{elements: Paris, Lyon}\n@multi{elements: A, B}{correct: A}'
  );
  assert.equal(mixed.hasMixedWithFillin, true);
  assert.equal(mixed.hasInvalidToken, true);
  assert.equal(mixed.isMulti, false);
});

test('evaluateMultiAttempt grades exact match, missed correct options, and wrong picks', () => {
  const elements = ['Resonance', 'Hyperconjugation', 'Electromeric', 'Inductive'];
  const correct = ['Resonance', 'Hyperconjugation'];

  const exact = evaluateMultiAttempt(elements, correct, new Set([0, 1]));
  assert.equal(exact.allCorrect, true);
  assert.deepEqual(exact.missedLabels, []);
  assert.deepEqual(exact.wrongPicks, []);
  assert.equal(exact.options[0].status, 'correct-selected');
  assert.equal(exact.options[2].status, 'incorrect-unselected');

  const partial = evaluateMultiAttempt(elements, correct, new Set([0, 2]));
  assert.equal(partial.allCorrect, false);
  assert.deepEqual(partial.missedLabels, ['Hyperconjugation']);
  assert.deepEqual(partial.wrongPicks, ['Electromeric']);
  assert.equal(partial.options[0].status, 'correct-selected');
  assert.equal(partial.options[1].status, 'correct-missed');
  assert.equal(partial.options[2].status, 'incorrect-selected');
  assert.equal(partial.options[3].status, 'incorrect-unselected');
});
