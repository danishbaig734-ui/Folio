import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateCardMigration } from './cardMigration.ts';

test('evaluateCardMigration skips documents already containing only question and answer', () => {
  const result = evaluateCardMigration({
    question: 'What is photosynthesis?',
    answer: 'Process by which plants convert light to energy.',
  });
  assert.equal(result.needsMigration, false);
  assert.equal(result.fieldsToDelete.length, 0);
  assert.equal(result.migratedQuestion, 'What is photosynthesis?');
  assert.equal(result.migratedAnswer, 'Process by which plants convert light to energy.');
});

test('evaluateCardMigration appends non-empty questionSmiles and answerSmiles as fenced smiles blocks and marks for deletion', () => {
  const result = evaluateCardMigration({
    question: 'What is benzene?',
    answer: 'Aromatic hydrocarbon.',
    questionSmiles: 'c1ccccc1',
    answerSmiles: 'c1ccccc1',
  });
  assert.equal(result.needsMigration, true);
  assert.deepEqual(result.fieldsToDelete, ['questionSmiles', 'answerSmiles']);
  assert.ok(result.migratedQuestion.includes('```smiles\nc1ccccc1\n```'));
  assert.ok(result.migratedAnswer.includes('```smiles\nc1ccccc1\n```'));
});

test('evaluateCardMigration appends questionLatex and answerLatex wrapped in $$...$$ and cleans empty smiles', () => {
  const result = evaluateCardMigration({
    question: 'Solve for x',
    answer: 'Using the quadratic formula',
    questionLatex: 'ax^2 + bx + c = 0',
    answerLatex: 'x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}',
    questionSmiles: '',
    answerSmiles: '   ',
  });
  assert.equal(result.needsMigration, true);
  assert.ok(result.migratedQuestion.includes('$$ax^2 + bx + c = 0$$'));
  assert.ok(result.migratedAnswer.includes('$$x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}$$'));
  assert.ok(result.fieldsToDelete.includes('questionSmiles'));
  assert.ok(result.fieldsToDelete.includes('answerSmiles'));
  assert.ok(result.fieldsToDelete.includes('questionLatex'));
  assert.ok(result.fieldsToDelete.includes('answerLatex'));
});

test('evaluateCardMigration converts legacy tree diagram to Mermaid flowchart TD block', () => {
  const result = evaluateCardMigration({
    question: 'Data Structures',
    answer: 'Hierarchy overview:',
    diagram: {
      label: 'Data Structures',
      children: [
        { label: 'Linear', children: [{ label: 'Arrays' }, { label: 'Linked Lists' }] },
        { label: 'Non-Linear', children: [{ label: 'Trees' }, { label: 'Graphs' }] },
      ],
    },
  });
  assert.equal(result.needsMigration, true);
  assert.ok(result.migratedAnswer.includes('```mermaid\nflowchart TD'));
  assert.ok(result.migratedAnswer.includes('Linear'));
  assert.ok(result.migratedAnswer.includes('Non-Linear'));
  assert.ok(result.fieldsToDelete.includes('diagram'));
});
