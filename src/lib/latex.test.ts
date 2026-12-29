import assert from 'node:assert/strict';
import test from 'node:test';
import { hasLatex, splitLatexSegments } from './latex.ts';

test('splitLatexSegments keeps plain text and currency values untouched', () => {
  assert.deepEqual(splitLatexSegments('Hello world'), [
    { type: 'text', content: 'Hello world', displayMode: false },
  ]);
  assert.deepEqual(splitLatexSegments('The ticket costs $15 and lunch is $10.'), [
    { type: 'text', content: 'The ticket costs $15 and lunch is $10.', displayMode: false },
  ]);
  assert.equal(hasLatex('Costs $5'), false);
});

test('splitLatexSegments renders standalone $$...$$ as display math', () => {
  assert.deepEqual(splitLatexSegments('$$\\frac{a}{b}$$'), [
    { type: 'math', content: '\\frac{a}{b}', displayMode: true },
  ]);
  assert.deepEqual(splitLatexSegments('Quadratic formula:\n$$x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}$$'), [
    { type: 'text', content: 'Quadratic formula:\n', displayMode: false },
    {
      type: 'math',
      content: 'x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}',
      displayMode: true,
    },
  ]);
  assert.equal(hasLatex('$$x^2$$'), true);
});

test('splitLatexSegments renders inline $$...$$ embedded in a sentence as inline math', () => {
  assert.deepEqual(splitLatexSegments('Solve $$x^2 + 1 = 0$$ for $$x$$.'), [
    { type: 'text', content: 'Solve ', displayMode: false },
    { type: 'math', content: 'x^2 + 1 = 0', displayMode: false },
    { type: 'text', content: ' for ', displayMode: false },
    { type: 'math', content: 'x', displayMode: false },
    { type: 'text', content: '.', displayMode: false },
  ]);
});

test('splitLatexSegments treats multiline math as display mode', () => {
  assert.deepEqual(splitLatexSegments('Result: $$a +\nb$$'), [
    { type: 'text', content: 'Result: ', displayMode: false },
    { type: 'math', content: 'a +\nb', displayMode: true },
  ]);
});

test('splitLatexSegments safely handles escaped, empty, and unmatched delimiters', () => {
  assert.deepEqual(splitLatexSegments('Literal \\$$not math\\$$ here'), [
    { type: 'text', content: 'Literal $$not math$$ here', displayMode: false },
  ]);
  assert.deepEqual(splitLatexSegments('Unclosed $$x + 1'), [
    { type: 'text', content: 'Unclosed $$x + 1', displayMode: false },
  ]);
  assert.deepEqual(splitLatexSegments('Empty $$$$ block'), [
    { type: 'text', content: 'Empty $$$$ block', displayMode: false },
  ]);
  assert.equal(hasLatex('Unclosed $$x + 1'), false);
  assert.equal(hasLatex('Empty $$$$'), false);
});
