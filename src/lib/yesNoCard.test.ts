import assert from 'node:assert/strict';
import test from 'node:test';
import { parseYesNoQuestion } from './yesNoCard.ts';

test('parseYesNoQuestion treats plain questions without tokens as standard cards', () => {
  const res = parseYesNoQuestion('What is the hybridization of benzene carbons?');
  assert.equal(res.isYesNo, false);
  assert.equal(res.correctAnswer, null);
  assert.equal(res.displayQuestion, 'What is the hybridization of benzene carbons?');
  assert.equal(res.malformedWarning, null);
  assert.equal(res.tokenCount, 0);
});

test('parseYesNoQuestion detects @yesno{yes} and @yesno{no} case-insensitively and strips token', () => {
  const q1 = 'Is benzene (@smiles{c1ccccc1}) aromatic?\n@yesno{yes}';
  const r1 = parseYesNoQuestion(q1);
  assert.equal(r1.isYesNo, true);
  assert.equal(r1.correctAnswer, 'yes');
  assert.equal(r1.displayQuestion, 'Is benzene (@smiles{c1ccccc1}) aromatic?');
  assert.equal(r1.malformedWarning, null);

  const q2 = 'Does $\\ce{SN1}$ proceed with inversion only? @YesNo{ NO }';
  const r2 = parseYesNoQuestion(q2);
  assert.equal(r2.isYesNo, true);
  assert.equal(r2.correctAnswer, 'no');
  assert.equal(r2.displayQuestion, 'Does $\\ce{SN1}$ proceed with inversion only?');
  assert.equal(r2.malformedWarning, null);
});

test('parseYesNoQuestion detects y/n: yes and y/n: no alias case-insensitively', () => {
  const q1 = 'Water expands when it freezes.\nY/N: YES';
  const r1 = parseYesNoQuestion(q1);
  assert.equal(r1.isYesNo, true);
  assert.equal(r1.correctAnswer, 'yes');
  assert.equal(r1.displayQuestion, 'Water expands when it freezes.');

  const q2 = 'Is $\\ce{CH4}$ a polar molecule? y/n: no';
  const r2 = parseYesNoQuestion(q2);
  assert.equal(r2.isYesNo, true);
  assert.equal(r2.correctAnswer, 'no');
  assert.equal(r2.displayQuestion, 'Is $\\ce{CH4}$ a polar molecule?');
});

test('parseYesNoQuestion uses first token when multiple appear and strips all matched tokens', () => {
  const q = 'First check: @yesno{no}\nSecond line y/n: yes\nKeep this line.';
  const r = parseYesNoQuestion(q);
  assert.equal(r.isYesNo, true);
  assert.equal(r.correctAnswer, 'no');
  assert.equal(r.tokenCount, 2);
  assert.equal(r.displayQuestion, 'First check:\nSecond line\nKeep this line.');
});

test('parseYesNoQuestion ignores tokens inside inline code spans and fenced code blocks', () => {
  const q = 'Use `@yesno{yes}` in Markdown.\n```mermaid\nflowchart TD\n  A --> B\n```';
  const r = parseYesNoQuestion(q);
  assert.equal(r.isYesNo, false);
  assert.equal(r.correctAnswer, null);
  assert.equal(r.displayQuestion, q);
  assert.equal(r.malformedWarning, null);
});

test('parseYesNoQuestion warns on malformed tokens and treats as standard card showing raw text', () => {
  const q = 'Is this valid? @yesno{maybe}';
  const r = parseYesNoQuestion(q);
  assert.equal(r.isYesNo, false);
  assert.equal(r.correctAnswer, null);
  assert.equal(r.displayQuestion, q);
  assert.ok(r.malformedWarning);

  const q2 = 'Unclosed token @yesno{yes';
  const r2 = parseYesNoQuestion(q2);
  assert.equal(r2.isYesNo, false);
  assert.equal(r2.displayQuestion, q2);
  assert.ok(r2.malformedWarning);
});
