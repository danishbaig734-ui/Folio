import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_LIBRARY_STATE,
  addFlashcard,
  createDeck,
  createFolder,
  deleteDeck,
  deleteFlashcard,
  deleteFolder,
  formatCount,
  getFolderStats,
  getLibraryStats,
  resolveRoute,
  shuffleIndices,
  updateDeck,
  updateFlashcard,
  updateFolder,
  validateRequiredText,
} from './flashcards';

test('getLibraryStats and getFolderStats compute accurate nested counts', () => {
  const stats = getLibraryStats(INITIAL_LIBRARY_STATE);
  assert.deepEqual(stats, { folderCount: 3, deckCount: 5, cardCount: 17 });

  const spanishStats = getFolderStats(INITIAL_LIBRARY_STATE.folders[0]);
  assert.deepEqual(spanishStats, { deckCount: 2, cardCount: 7 });
});

test('formatCount handles singular and plural nouns', () => {
  assert.equal(formatCount(0, 'card'), '0 cards');
  assert.equal(formatCount(1, 'card'), '1 card');
  assert.equal(formatCount(4, 'deck'), '4 decks');
  assert.equal(formatCount(1, 'folder'), '1 folder');
});

test('validateRequiredText rejects blank strings and accepts trimmed content', () => {
  assert.equal(validateRequiredText('', 'Folder name'), 'Folder name is required.');
  assert.equal(validateRequiredText('   \n  ', 'Question'), 'Question is required.');
  assert.equal(validateRequiredText('Biology', 'Folder name'), null);
});

test('folder create, update, and delete work immutably', () => {
  const { state: s1, folder } = createFolder(
    { folders: [] },
    { name: '  Music Theory  ', description: '  Scales and chords ' },
    'f-1',
    '2026-01-01T00:00:00.000Z'
  );
  assert.equal(s1.folders.length, 1);
  assert.equal(folder.name, 'Music Theory');
  assert.equal(folder.description, 'Scales and chords');

  const s2 = updateFolder(s1, 'f-1', { name: 'Harmony', description: 'Counterpoint' });
  assert.equal(s2.folders[0].name, 'Harmony');
  assert.equal(s2.folders[0].description, 'Counterpoint');
  assert.equal(s1.folders[0].name, 'Music Theory');

  const s3 = deleteFolder(s2, 'f-1');
  assert.equal(s3.folders.length, 0);
});

test('deck create, update, and delete target only the specified folder', () => {
  const { state: s1 } = createFolder({ folders: [] }, { name: 'Math' }, 'f-math');
  const { state: s2 } = createFolder(s1, { name: 'Physics' }, 'f-phys');
  const { state: s3, deck } = createDeck(
    s2,
    'f-math',
    { name: 'Linear Algebra', description: 'Matrices' },
    'd-la'
  );

  assert.equal(deck.id, 'd-la');
  assert.equal(s3.folders[0].decks.length, 1);
  assert.equal(s3.folders[1].decks.length, 0);

  const s4 = updateDeck(s3, 'f-math', 'd-la', { name: 'Vectors & Matrices' });
  assert.equal(s4.folders[0].decks[0].name, 'Vectors & Matrices');

  const s5 = deleteDeck(s4, 'f-math', 'd-la');
  assert.equal(s5.folders[0].decks.length, 0);
});

test('flashcard add, edit, and delete update nested deck accurately', () => {
  const base = createFolder({ folders: [] }, { name: 'CS' }, 'f-cs').state;
  const withDeck = createDeck(base, 'f-cs', { name: 'Algorithms' }, 'd-alg').state;
  const { state: withCard, card } = addFlashcard(
    withDeck,
    'f-cs',
    'd-alg',
    { question: 'What is BFS?', answer: 'Breadth-first search.' },
    'c-1'
  );

  assert.equal(card.id, 'c-1');
  assert.equal(withCard.folders[0].decks[0].cards.length, 1);

  const updated = updateFlashcard(withCard, 'f-cs', 'd-alg', 'c-1', {
    question: 'What does BFS use?',
    answer: 'A FIFO queue.',
  });
  assert.equal(updated.folders[0].decks[0].cards[0].answer, 'A FIFO queue.');
  assert.equal(withCard.folders[0].decks[0].cards[0].answer, 'Breadth-first search.');

  const removed = deleteFlashcard(updated, 'f-cs', 'd-alg', 'c-1');
  assert.equal(removed.folders[0].decks[0].cards.length, 0);
});

test('resolveRoute gracefully falls back when folder or deck is missing', () => {
  const home = resolveRoute(INITIAL_LIBRARY_STATE, { view: 'home' });
  assert.equal(home.view, 'home');

  const missingFolder = resolveRoute(INITIAL_LIBRARY_STATE, {
    view: 'folder',
    folderId: 'does-not-exist',
  });
  assert.equal(missingFolder.view, 'home');

  const missingDeck = resolveRoute(INITIAL_LIBRARY_STATE, {
    view: 'deck',
    folderId: 'folder-spanish',
    deckId: 'missing-deck',
  });
  assert.equal(missingDeck.view, 'folder');
  assert.equal(missingDeck.folder?.id, 'folder-spanish');
  assert.equal(missingDeck.deck, null);

  const validDeck = resolveRoute(INITIAL_LIBRARY_STATE, {
    view: 'deck',
    folderId: 'folder-spanish',
    deckId: 'deck-travel',
  });
  assert.equal(validDeck.view, 'deck');
  assert.equal(validDeck.deck?.name, 'Travel Phrases');
});

test('createFolder, createDeck, and addFlashcard throw on invalid inputs', () => {
  assert.throws(() => createFolder({ folders: [] }, { name: '   ' }), /required/i);
  assert.throws(
    () => createDeck(INITIAL_LIBRARY_STATE, 'nonexistent', { name: 'Deck' }),
    /not found/i
  );
  assert.throws(
    () =>
      addFlashcard(INITIAL_LIBRARY_STATE, 'folder-spanish', 'deck-travel', {
        question: 'Q',
        answer: '   ',
      }),
    /Answer is required/i
  );
});

test('shuffleIndices returns a permutation of 0..length-1', () => {
  let seed = 0.42;
  const rng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const indices = shuffleIndices(5, rng);
  assert.equal(indices.length, 5);
  assert.deepEqual([...indices].sort((a, b) => a - b), [0, 1, 2, 3, 4]);
});
