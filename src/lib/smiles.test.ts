import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearSmilesCaches,
  getSmilesAriaLabel,
  getSmilesErrorHint,
  getSmilesThemes,
  hasNonEmptySmiles,
  isReactionSmiles,
  isValidSmilesString,
  normalizeSmiles,
  parseSmilesCached,
  resolveSmilesThemeKey,
  sanitizeDraftSmilesWithValidator,
} from './smiles.ts';

test('normalizeSmiles and hasNonEmptySmiles treat empty/whitespace as no structure', () => {
  assert.equal(normalizeSmiles(undefined), '');
  assert.equal(normalizeSmiles(null), '');
  assert.equal(normalizeSmiles('   \n '), '');
  assert.equal(normalizeSmiles('  c1ccccc1  '), 'c1ccccc1');

  assert.equal(hasNonEmptySmiles(''), false);
  assert.equal(hasNonEmptySmiles('   '), false);
  assert.equal(hasNonEmptySmiles('CCO'), true);
});

test('isReactionSmiles detects > and >> reaction strings without affecting molecules', () => {
  assert.equal(isReactionSmiles('c1ccccc1'), false);
  assert.equal(isReactionSmiles('CCO'), false);
  assert.equal(isReactionSmiles(''), false);
  assert.equal(isReactionSmiles('[H]C(*)(*)*>>[C](*)(*)*.[H]'), true);
  assert.equal(isReactionSmiles('CC(=O)O.OCC>[H+]>CC(=O)OCC.O'), true);
  assert.equal(isReactionSmiles('A>B'), true);
});

test('getSmilesErrorHint suggests [CH](*)(*)* or [C+](*)(*)* for bare [C](*)(*)*', () => {
  const hint = getSmilesErrorHint('[H]C(*)(*)*>>[C](*)(*)*.[H]');
  assert.ok(hint && hint.includes('[CH](*)(*)*') && hint.includes('[C+](*)(*)*'));
  assert.equal(getSmilesErrorHint('c1ccccc1'), null);
  assert.equal(getSmilesErrorHint('CC(=O)O>>CC=O'), null);
});

test('getSmilesAriaLabel prefers compoundName, labels reactions clearly, and falls back to SMILES', () => {
  assert.equal(getSmilesAriaLabel('c1ccccc1'), 'Chemical structure: c1ccccc1');
  assert.equal(getSmilesAriaLabel('  c1ccccc1 ', 'Benzene'), 'Chemical structure: Benzene');
  assert.equal(getSmilesAriaLabel('CCO', '   '), 'Chemical structure: CCO');
  assert.equal(
    getSmilesAriaLabel('[H]C(*)(*)*>>[C](*)(*)*.[H]'),
    'Chemical reaction: [H]C(*)(*)*>>[C](*)(*)*.[H]'
  );
});

test('SMILES themes match M3 foregrounds and transparent backgrounds across modes', () => {
  assert.equal(resolveSmilesThemeKey(false, 'default'), 'light-default');
  assert.equal(resolveSmilesThemeKey(true, 'default'), 'dark-default');
  assert.equal(resolveSmilesThemeKey(false, 'primary-container'), 'light-container');
  assert.equal(resolveSmilesThemeKey(true, 'primary-container'), 'dark-container');

  const themes = getSmilesThemes();
  for (const key of Object.keys(themes) as Array<keyof typeof themes>) {
    assert.equal(themes[key].BACKGROUND, 'transparent');
    assert.ok(themes[key].C.startsWith('#'));
    assert.equal(themes[key].C, themes[key].FOREGROUND);
  }
});

test('parseSmilesCached parses valid molecules and reactions, rejects invalid strings, and caches', async () => {
  clearSmilesCaches();

  const emptyResult = await parseSmilesCached('   ');
  assert.deepEqual(emptyResult, { status: 'empty' });

  const benzene1 = await parseSmilesCached('c1ccccc1');
  assert.equal(benzene1.status, 'valid');
  if (benzene1.status === 'valid') {
    assert.equal(benzene1.kind, 'molecule');
  }

  const benzene2 = await parseSmilesCached('  c1ccccc1 ');
  assert.equal(benzene2.status, 'valid');
  if (benzene1.status === 'valid' && benzene2.status === 'valid') {
    assert.equal(benzene1.tree, benzene2.tree);
  }

  const rxnWildcard = await parseSmilesCached('[H]C(*)(*)*>>[C](*)(*)*.[H]');
  assert.equal(rxnWildcard.status, 'valid');
  if (rxnWildcard.status === 'valid') {
    assert.equal(rxnWildcard.kind, 'reaction');
  }
  assert.equal(await isValidSmilesString('[H]C(*)(*)*>>[C](*)(*)*.[H]'), true);
  assert.equal(await isValidSmilesString('CC(=O)O.OCC>[H+]>CC(=O)OCC.O'), true);

  const invalidRxn = await parseSmilesCached('A>>>[C](*)(*)*');
  assert.equal(invalidRxn.status, 'invalid');
  if (invalidRxn.status === 'invalid') {
    assert.equal(invalidRxn.kind, 'reaction');
    assert.ok(invalidRxn.suggestion?.includes('[CH](*)(*)*'));
    assert.ok(invalidRxn.suggestion?.includes('[C+](*)(*)*'));
  }

  const invalid = await parseSmilesCached('not_a_valid_smiles!!!');
  assert.equal(invalid.status, 'invalid');
  assert.equal(await isValidSmilesString(''), true);
  assert.equal(await isValidSmilesString('CCO'), true);
  assert.equal(await isValidSmilesString('benzene'), false);
});

test('sanitizeDraftSmilesWithValidator strips only invalid SMILES fields on approve', async () => {
  const { cleaned, strippedFields } = await sanitizeDraftSmilesWithValidator({
    draftId: 'd-1',
    question: 'Identify the aromatic ring',
    answer: 'Benzene',
    questionSmiles: 'invalid_smiles!!!',
    answerSmiles: 'c1ccccc1',
  });

  assert.equal(cleaned.questionSmiles, '');
  assert.equal(cleaned.answerSmiles, 'c1ccccc1');
  assert.deepEqual(strippedFields, ['questionSmiles']);

  const bothValid = await sanitizeDraftSmilesWithValidator({
    draftId: 'd-2',
    question: 'Ethanol oxidation',
    answer: 'Acetaldehyde',
    questionSmiles: 'CCO',
    answerSmiles: 'CC=O',
  });
  assert.equal(bothValid.cleaned.questionSmiles, 'CCO');
  assert.equal(bothValid.cleaned.answerSmiles, 'CC=O');
  assert.deepEqual(bothValid.strippedFields, []);
});
