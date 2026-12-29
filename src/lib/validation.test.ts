import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCHEMA_LIMITS,
  isValidFirestoreId,
  sanitizeCardInput,
  sanitizeDeckInput,
  sanitizeFolderIcon,
  sanitizeFolderInput,
  validateBoundedText,
} from './validation';

test('isValidFirestoreId accepts valid IDs and rejects poisoned values', () => {
  assert.equal(isValidFirestoreId('folder-abc_123'), true);
  assert.equal(isValidFirestoreId(''), false);
  assert.equal(isValidFirestoreId('bad$id!'), false);
  assert.equal(isValidFirestoreId('has space'), false);
  assert.equal(isValidFirestoreId('a'.repeat(SCHEMA_LIMITS.idMaxLength + 1)), false);
});

test('validateBoundedText enforces min and max lengths matching blueprint', () => {
  assert.equal(validateBoundedText('   ', 'Folder name', 1, 80), 'Folder name is required.');
  assert.match(
    validateBoundedText('x'.repeat(81), 'Folder name', 1, 80) ?? '',
    /80 characters or fewer/
  );
  assert.equal(validateBoundedText('Calculus', 'Folder name', 1, 80), null);
});

test('sanitizers trim valid payloads and reject oversized payloads', () => {
  assert.deepEqual(sanitizeFolderInput({ name: '  Math  ', description: '  Algebra  ' }), {
    name: 'Math',
    description: 'Algebra',
    iconType: 'material',
    iconValue: 'folder',
  });
  assert.deepEqual(
    sanitizeFolderInput({
      name: 'Physics',
      description: 'Mechanics',
      iconType: 'ascii',
      iconValue: 'Ω',
    }),
    {
      name: 'Physics',
      description: 'Mechanics',
      iconType: 'ascii',
      iconValue: 'Ω',
    }
  );
  assert.deepEqual(sanitizeDeckInput({ name: '  Matrices  ' }), {
    name: 'Matrices',
    description: '',
  });
  assert.deepEqual(sanitizeCardInput({ question: ' 2+2? ', answer: ' 4 ' }), {
    question: '2+2?',
    answer: '4',
    cardType: 'standard',
    seriesItems: [],
  });
  assert.deepEqual(
    sanitizeCardInput({
      question: '  Benzene?\n\n```smiles\nc1ccccc1\n```  ',
      answer: '  Aromatic ring $$\\ce{C6H6}$$  ',
      cardType: 'yesno',
    }),
    {
      question: 'Benzene?\n\n```smiles\nc1ccccc1\n```',
      answer: 'Aromatic ring $$\\ce{C6H6}$$',
      cardType: 'yesno',
      seriesItems: [],
    }
  );
  assert.deepEqual(
    sanitizeCardInput({
      question: '  ',
      answer: '',
      cardType: 'series',
      seriesItems: ['  F  ', ' O ', ' N ', ''],
    }),
    {
      question: '',
      answer: '',
      cardType: 'series',
      seriesItems: ['F', 'O', 'N'],
    }
  );
  assert.deepEqual(
    sanitizeCardInput({
      question: '  The river @fillin{Seine}{elements:Seine, Thames} flows through Paris.  ',
      answer: '',
      cardType: 'fillin',
    }),
    {
      question: 'The river @fillin{Seine}{elements:Seine, Thames} flows through Paris.',
      answer: '',
      cardType: 'fillin',
      seriesItems: [],
    }
  );
  assert.deepEqual(
    sanitizeCardInput({
      question: '  Capital: @fillin{Paris}{elements:Paris, Lyon}  ',
      answer: '  France capital  ',
      cardType: 'fillin',
    }),
    {
      question: 'Capital: @fillin{Paris}{elements:Paris, Lyon}',
      answer: 'France capital',
      cardType: 'fillin',
      seriesItems: [],
    }
  );
  assert.deepEqual(
    sanitizeCardInput({
      question: '  Noble gases?\n@multi{elements: Helium, Oxygen, Argon}{correct: Helium, Argon}  ',
      answer: '',
      cardType: 'multi',
    }),
    {
      question: 'Noble gases?\n@multi{elements: Helium, Oxygen, Argon}{correct: Helium, Argon}',
      answer: '',
      cardType: 'multi',
      seriesItems: [],
    }
  );
  assert.deepEqual(
    sanitizeCardInput({
      question: '  Noble gases?\n@multi{elements: Helium, Oxygen}{correct: Helium}  ',
      answer: '  Group 18 element  ',
      cardType: 'multi',
    }),
    {
      question: 'Noble gases?\n@multi{elements: Helium, Oxygen}{correct: Helium}',
      answer: 'Group 18 element',
      cardType: 'multi',
      seriesItems: [],
    }
  );

  assert.throws(
    () => sanitizeFolderInput({ name: 'a'.repeat(SCHEMA_LIMITS.folderNameMax + 1) }),
    /80 characters or fewer/
  );
  assert.throws(
    () => sanitizeDeckInput({ name: 'Ok', description: 'd'.repeat(SCHEMA_LIMITS.descriptionMax + 1) }),
    /200 characters or fewer/
  );
  assert.throws(
    () => sanitizeCardInput({ question: 'q'.repeat(SCHEMA_LIMITS.questionMax + 1), answer: 'ok' }),
    /5000 characters or fewer/
  );
  assert.throws(
    () => sanitizeCardInput({ question: 'ok', answer: 'a'.repeat(SCHEMA_LIMITS.answerMax + 1) }),
    /10000 characters or fewer/
  );
  assert.throws(
    () => sanitizeCardInput({ question: 'Order', answer: '', cardType: 'series', seriesItems: ['OnlyOne'] }),
    /at least 2 items/i
  );
});

test('sanitizeFolderIcon defaults blanks and validates material vs emoji/ascii values', () => {
  assert.deepEqual(sanitizeFolderIcon(), { iconType: 'material', iconValue: 'folder' });
  assert.deepEqual(sanitizeFolderIcon({ iconType: 'material', iconValue: '   ' }), {
    iconType: 'material',
    iconValue: 'folder',
  });
  assert.deepEqual(sanitizeFolderIcon({ iconType: 'material', iconValue: 'Science' }), {
    iconType: 'material',
    iconValue: 'science',
  });
  assert.deepEqual(sanitizeFolderIcon({ iconType: 'emoji', iconValue: '🧪' }), {
    iconType: 'emoji',
    iconValue: '🧪',
  });
  assert.deepEqual(sanitizeFolderIcon({ iconType: 'ascii', iconValue: '∫' }), {
    iconType: 'ascii',
    iconValue: '∫',
  });
  assert.throws(
    () => sanitizeFolderIcon({ iconType: 'material', iconValue: 'bad icon!' }),
    /lowercase letters, numbers, and underscores/
  );
  assert.throws(
    () => sanitizeFolderIcon({ iconType: 'ascii', iconValue: 'x'.repeat(SCHEMA_LIMITS.iconValueMax + 1) }),
    /40 characters or fewer/
  );
});

test('bookshelf sanitizers match blueprint and rules bounds', async () => {
  const {
    sanitizeDeckBookHeight,
    sanitizeDeckColor,
    sanitizeDeckCoverImage,
    sanitizeDeckPlacement,
    sanitizeDeckTitleFont,
    sanitizeDeckTitleStyle,
    sanitizeShelfCount,
  } = await import('./validation');

  assert.equal(sanitizeDeckColor('#4a2c40'), '#4A2C40');
  assert.throws(() => sanitizeDeckColor('plum'), /6-digit hex/i);

  assert.equal(sanitizeDeckBookHeight(220), 220);
  assert.throws(() => sanitizeDeckBookHeight(150), /between 200 and 280/i);
  assert.throws(() => sanitizeDeckBookHeight(220.5), /between 200 and 280/i);

  assert.equal(sanitizeDeckTitleFont(undefined), undefined);
  assert.equal(sanitizeDeckTitleFont(''), undefined);
  assert.equal(sanitizeDeckTitleFont('Playfair Display'), 'Playfair Display');
  assert.equal(sanitizeDeckTitleFont('Caveat'), 'Caveat');
  assert.throws(() => sanitizeDeckTitleFont('Comic Sans'), /not allowed/i);

  assert.deepEqual(
    sanitizeDeckTitleStyle({
      bgColor: '#1b1118',
      transparency: 28,
      textColor: '#f5efe7',
      fontSize: 13,
      position: 'center',
    }),
    {
      bgColor: '#1B1118',
      transparency: 28,
      textColor: '#F5EFE7',
      fontSize: 13,
      position: 'center',
    }
  );
  assert.throws(
    () =>
      sanitizeDeckTitleStyle({
        bgColor: '#1B1118',
        transparency: 101,
        textColor: '#F5EFE7',
        fontSize: 13,
        position: 'center',
      }),
    /between 0 and 100/i
  );
  assert.throws(
    () =>
      sanitizeDeckTitleStyle({
        bgColor: '#1B1118',
        transparency: 20,
        textColor: '#F5EFE7',
        fontSize: 22,
        position: 'center',
      }),
    /between 10 and 20/i
  );
  assert.throws(
    () =>
      sanitizeDeckTitleStyle({
        bgColor: '#1B1118',
        transparency: 20,
        textColor: '#F5EFE7',
        fontSize: 13,
        position: 'middle' as 'center',
      }),
    /top, center, or bottom/i
  );

  const validCover = `data:image/webp;base64,${Buffer.from('webp-data').toString('base64')}`;
  assert.equal(sanitizeDeckCoverImage(null), null);
  assert.equal(sanitizeDeckCoverImage(''), null);
  assert.equal(sanitizeDeckCoverImage(validCover), validCover);
  assert.throws(() => sanitizeDeckCoverImage('data:image/jpeg;base64,AAAA'), /WebP/i);
  const oversized = `data:image/webp;base64,${Buffer.alloc(SCHEMA_LIMITS.deckCoverMaxBytes + 4).toString('base64')}`;
  assert.throws(() => sanitizeDeckCoverImage(oversized), /under 100 KB/i);

  assert.deepEqual(sanitizeDeckPlacement({ shelfIndex: 2, position: 5 }), {
    shelfIndex: 2,
    position: 5,
  });
  assert.throws(() => sanitizeDeckPlacement({ shelfIndex: 50 }), /between 0 and 49/i);
  assert.throws(() => sanitizeDeckPlacement({ position: -1 }), /between 0 and 999/i);

  assert.equal(sanitizeShelfCount(3), 3);
  assert.throws(() => sanitizeShelfCount(0), /between 1 and 50/i);
  assert.throws(() => sanitizeShelfCount(51), /between 1 and 50/i);
});

