import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHAT_SETUP_PROMPT,
  INVALID_RESPONSE_MESSAGE,
  parseBridgeResponse,
} from './aiBridge.ts';
import { SCHEMA_LIMITS } from './validation.ts';

test('CHAT_SETUP_PROMPT matches the exact verbatim setup prompt with no placeholders', () => {
  const expected = `You are my flashcard assistant for a spaced-repetition app.
First reply only with a short confirmation that you understand and are ready.
From now on, in this chat:
1. Answer my questions and explain topics normally, clearly, and naturally.
2. Whenever I ask you to make flashcards (or when flashcards would be useful), after your normal explanation, provide ONE separate ready-to-copy block containing the flashcards.
Copyable flashcard block rules:
- Wrap the entire block in a 4-backtick code fence tagged \`flashcards\` so internal 3-backtick blocks stay intact.
- Inside the block, repeat this exact pattern for every card:
===FRONT===
<front content>
===BACK===
<back content>
===END===
- You may create any number of flashcards I ask for (no upper limit).
- You can create standard Q/A flashcards and Yes/No flashcards.
- For a Yes/No card: put a clear statement or question on the front and add @yesno{yes} or @yesno{no} on its own line at the end of the front content. Put the explanation/reason on the back.
- Only use Yes/No cards when I ask for them or when a true/false claim fits naturally; otherwise default to standard Q/A cards.
- Never put @yesno{...} inside the back.
- You can also create Series flashcards for ordered lists (e.g. electronegativity order, IUPAC priority, reactivity series, functional group priority, reaction/molecule sequences).
- For a Series card: put a short title/prompt on the front, then on its own line write special(series): item1, item2, item3, ... in the correct order (comma-separated, first = highest/first priority). Optionally put an explanation or mnemonic in the back section.
- Series items support inline LaTeX ($...$, $\\ce{...}$) and inline SMILES (@smiles{...}) alongside plain text (e.g. special(series): $\\ce{HF}$, $\\ce{HCl}$, $\\ce{HBr}$, $\\ce{HI}$ or special(series): @smiles{CC}, @smiles{C=C}, @smiles{C#C}).
- Keep item labels concise (1–6 words or one compact formula/structure) and avoid ungrouped commas inside plain-text labels. Minimum 2 items.
- You can also create Fill-in-the-blank flashcards.
- Inside the front content, use @fillin{correct_answer}{elements:option1, option2, option3} for each blank. You can place multiple @fillin{...}{elements:...} tokens in one card.
- The first {...} MUST contain the exact correct answer; the second {elements:...} lists that blank’s options (including the correct answer and distractors), comma-separated.
- Do not leave the first {...} empty. Avoid commas inside answers or option labels. Keep options short (1–5 words).
- The app combines all options across the card into one shared pool; the user fills blanks in order.
- Put explanation/mnemonic in the back section. Use Markdown, $...$, \\ce{...}, @smiles{...}, and \`\`\`mermaid where relevant.
- You can also create Multiple-Choice (select-all-that-apply) flashcards.
- For a multi-choice card, write the question as normal Markdown, then on its own line add: @multi{elements: opt1, opt2, opt3}{correct: opt1, opt3}.
- elements lists every option shown to the user. correct lists only the correct options (a subset of elements, one or more).
- Every item in correct must also appear in elements with the exact same text. Avoid commas inside option labels. Keep options short (1–6 words).
- Use one @multi block per card on its own line. Do not combine @multi and @fillin in the same card.
- Put explanation/reasoning in the back section.
- Use Markdown, $...$, \\ce{...}, @smiles{...}, and  \`\`\`mermaid  where relevant in the question text and answer.
- Still use Markdown, $...$, \\ce{...}, @smiles{...}, and \`\`\`mermaid where relevant in titles/explanations too.
- Both front and back content use GitHub Flavored Markdown (headings, bold, lists, pipe tables).
- Math: use $...$ inline and $$...$$ for display.
- Chemistry formulas/reactions: use mhchem inside math, e.g. $\\ce{H2SO4}$ or $$\\ce{R3C-H -> R3C^{.} + H^{.}}$$. Do NOT double-escape backslashes.
- Specific molecules: use @smiles{SMILES} inline (e.g. @smiles{c1ccccc1}) or a 3-backtick \`smiles\` block for larger drawings (e.g. CC(C)C for isobutane). For generic R-groups/radicals, use mhchem instead of SMILES.
- Classifications/hierarchies/flowcharts: use a 3-backtick \`mermaid\` block with \`flowchart TD\` (max 15 nodes, simple labels, no custom colors).
- No raw HTML.
- Keep the flashcard block clean and separate from your normal conversational text so I can copy it in one tap.
Do not use JSON.`;

  assert.equal(CHAT_SETUP_PROMPT, expected);
  assert.equal(CHAT_SETUP_PROMPT.includes('{{'), false);
});

test('parseBridgeResponse imports mixed standard Q/A, Yes/No, and Series cards while skipping malformed series', () => {
  const mixedReply = [
    '````flashcards',
    '===FRONT===',
    'What is the formula for sulfuric acid?',
    '===BACK===',
    '$\\ce{H2SO4}$',
    '===END===',
    '===FRONT===',
    'Is benzene (@smiles{c1ccccc1}) aromatic?',
    '@yesno{yes}',
    '===BACK===',
    'Yes — it has 6 conjugated $\\pi$ electrons satisfying Hückel’s $4n+2$ rule.',
    '===END===',
    '===FRONT===',
    'Arrange in decreasing electronegativity order:',
    'special(series): `F`, "O", \'N\', Cl',
    '===BACK===',
    'Fluorine is the most electronegative element (3.98 on the Pauling scale).',
    '===END===',
    '===FRONT===',
    'special (series): First step, Second step',
    '===BACK===',
    '===END===',
    '===FRONT===',
    'Too short series',
    'special(series): Single item only',
    '===BACK===',
    'Should be skipped',
    '===END===',
    '````',
  ].join('\n');

  const parsed = parseBridgeResponse(mixedReply);
  assert.equal(parsed.drafts.length, 4);
  assert.equal(parsed.skippedCount, 1);
  assert.equal(parsed.drafts[0].cardType, 'standard');
  assert.equal(parsed.drafts[0].question, 'What is the formula for sulfuric acid?');
  assert.equal(parsed.drafts[1].cardType, 'yesno');
  assert.equal(parsed.drafts[1].question, 'Is benzene (@smiles{c1ccccc1}) aromatic?\n@yesno{yes}');
  assert.equal(parsed.drafts[2].cardType, 'series');
  assert.equal(parsed.drafts[2].question, 'Arrange in decreasing electronegativity order:');
  assert.deepEqual(parsed.drafts[2].seriesItems, ['F', 'O', 'N', 'Cl']);
  assert.equal(
    parsed.drafts[2].answer,
    'Fluorine is the most electronegative element (3.98 on the Pauling scale).'
  );
  assert.equal(parsed.drafts[3].cardType, 'series');
  assert.equal(parsed.drafts[3].question, '');
  assert.deepEqual(parsed.drafts[3].seriesItems, ['First step', 'Second step']);
  assert.equal(parsed.drafts[3].answer, '');
});

test('parseBridgeResponse preserves LaTeX, mhchem, and SMILES elements inside Series cards', () => {
  const reply = [
    '````flashcards',
    '===FRONT===',
    'Order hydrohalic acids by increasing acid strength ($\\text{p}K_a$):',
    'special(series): $\\ce{HF}$, $\\ce{HCl}$, @smiles{Br}, $\\ce{HI}$, "$f(x, y)$"',
    '===BACK===',
    'Bond strength decreases down group 17.',
    '===END===',
    '````',
  ].join('\n');

  const parsed = parseBridgeResponse(reply);
  assert.equal(parsed.skippedCount, 0);
  assert.equal(parsed.drafts.length, 1);
  assert.equal(parsed.drafts[0].cardType, 'series');
  assert.deepEqual(parsed.drafts[0].seriesItems, [
    '$\\ce{HF}$',
    '$\\ce{HCl}$',
    '@smiles{Br}',
    '$\\ce{HI}$',
    '$f(x, y)$',
  ]);
});

test('parseBridgeResponse parses 4-backtick flashcards fence with conversational text and internal 3-backtick blocks', () => {
  const aiMessage = [
    'Here is a breakdown of radical halogenation and aromatic rings:',
    '',
    '```smiles',
    'CCBr',
    '```',
    '',
    '````flashcards',
    '===FRONT===',
    'Draw benzene (@smiles{c1ccccc1}) and write homolytic cleavage of a tertiary C-H bond.',
    '===BACK===',
    'Reaction:',
    '$$\\ce{R3C-H -> R3C^{.} + H^{.}}$$',
    '',
    'Isobutane drawing:',
    '```smiles',
    'CC(C)C',
    '```',
    '',
    'Mechanism overview:',
    '```mermaid',
    'flowchart TD',
    '  A[Alkane] --> B[Radical]',
    '  B --> C[Product]',
    '```',
    '===END===',
    '',
    '===front===',
    '  What acid catalyst is used in nitration?  ',
    '===back===',
    '  Concentrated $\\ce{H2SO4}$ with $\\ce{HNO3}$.  ',
    '===end===',
    '````',
    '',
    'Let me know if you want more practice cards!',
  ].join('\n');

  const parsed = parseBridgeResponse(aiMessage);
  assert.equal(parsed.skippedCount, 0);
  assert.equal(parsed.drafts.length, 2);
  assert.ok(parsed.drafts[0].answer.includes('$$\\ce{R3C-H -> R3C^{.} + H^{.}}$$'));
  assert.ok(parsed.drafts[0].answer.includes('```smiles\nCC(C)C\n```'));
  assert.ok(parsed.drafts[0].answer.includes('```mermaid\nflowchart TD'));
  assert.equal(parsed.drafts[1].question, 'What acid catalyst is used in nitration?');
  assert.equal(parsed.drafts[1].answer, 'Concentrated $\\ce{H2SO4}$ with $\\ce{HNO3}$.');
});

test('parseBridgeResponse accepts inner block without outer fence and tolerates 3-backtick flashcards fences', () => {
  const innerOnly = `
===FRONT===
First card
===BACK===
Line 1
Line 2
===END===
===FRONT===
Second card
===BACK===
Answer 2
===END===
`;
  const r1 = parseBridgeResponse(innerOnly);
  assert.equal(r1.drafts.length, 2);
  assert.equal(r1.skippedCount, 0);
  assert.equal(r1.drafts[0].answer, 'Line 1\nLine 2');

  const threeTickFenceWithNested = [
    '```flashcards',
    '===FRONT===',
    'Show isobutane',
    '===BACK===',
    '```smiles',
    'CC(C)C',
    '```',
    '===END===',
    '```',
  ].join('\n');
  const r2 = parseBridgeResponse(threeTickFenceWithNested);
  assert.equal(r2.drafts.length, 1);
  assert.equal(r2.drafts[0].answer, '```smiles\nCC(C)C\n```');
});

test('parseBridgeResponse skips malformed delimited entries, allows unlimited cards, and clamps single field maxes', () => {
  const blocks: string[] = [];
  for (let i = 1; i <= 150; i += 1) {
    const answer = i === 1 ? 'x'.repeat(SCHEMA_LIMITS.answerMax + 40) : `Answer ${i}`;
    blocks.push(`===FRONT===\nQuestion ${i}\n===BACK===\n${answer}\n===END===`);
  }
  blocks.push('===FRONT===\nMissing back marker\n===END===');
  blocks.push('===FRONT===\n   \n===BACK===\nEmpty front\n===END===');
  blocks.push('===FRONT===\nEmpty back\n===BACK===\n   \n===END===');

  const parsed = parseBridgeResponse(blocks.join('\n\n'));
  assert.equal(parsed.drafts.length, 150);
  assert.equal(parsed.skippedCount, 3);
  assert.equal(parsed.drafts[0].answer.length, SCHEMA_LIMITS.answerMax);
});

test('parseBridgeResponse supports JSON fallback for {"flashcards":[...]} and bare arrays', () => {
  const objReply = `Here you go:\n\`\`\`json\n{\n  "flashcards": [\n    { "question": "Q1", "answer": "A1" },\n    { "question": "", "answer": "Invalid" },\n  ],\n}\n\`\`\``;
  const r1 = parseBridgeResponse(objReply);
  assert.equal(r1.drafts.length, 1);
  assert.equal(r1.skippedCount, 1);
  assert.equal(r1.drafts[0].question, 'Q1');

  const bareReply = `[\n  { "question": "Q2", "answer": "A2" },\n  { "question": "Q3", "answer": "A3" },\n]`;
  const r2 = parseBridgeResponse(bareReply);
  assert.equal(r2.drafts.length, 2);
  assert.equal(r2.skippedCount, 0);
});

test('parseBridgeResponse throws exact user-friendly error when zero valid cards are found', () => {
  const invalidInputs = [
    '',
    '   ',
    'I understand and am ready!',
    '===FRONT===\nOnly front without back or end',
    '===FRONT===\n   \n===BACK===\n   \n===END===',
    '{"items": [{"question": "Q", "answer": "A"}]}',
    '{"flashcards": []}',
  ];

  for (const input of invalidInputs) {
    assert.throws(
      () => parseBridgeResponse(input),
      (error: unknown) =>
        error instanceof Error && error.message === INVALID_RESPONSE_MESSAGE
    );
  }
});

test('parseBridgeResponse imports mixed standard, Yes/No, Series, and Fill-in cards and skips malformed Fill-in cards', () => {
  const reply = [
    '````flashcards',
    '===FRONT===',
    'What is the capital of France?',
    '===BACK===',
    'Paris.',
    '===END===',
    '===FRONT===',
    'Is water polar?',
    '@yesno{yes}',
    '===BACK===',
    'Yes, due to its bent geometry and electronegative oxygen.',
    '===END===',
    '===FRONT===',
    'Order steps of mitosis:',
    'special(series): Prophase, Metaphase, Anaphase, Telophase',
    '===BACK===',
    'PMAT mnemonic.',
    '===END===',
    '===FRONT===',
    'The capital of France is @fillin{Paris}{elements:London, Paris, Rome}.',
    '===BACK===',
    '===END===',
    '===FRONT===',
    'Reaction of @fillin{$\\ce{H2SO4}$}{elements:$\\ce{HCl}$, $\\ce{H2SO4}$} on @fillin{benzene}{elements:benzene, toluene} with @smiles{c1ccccc1}.',
    '===BACK===',
    '```mermaid',
    'flowchart TD',
    '  A[Benzene] --> B[Sulfonation]',
    '```',
    '===END===',
    '===FRONT===',
    'Broken blank @fillin{   }{elements:a, b}',
    '===BACK===',
    'Should skip empty answer',
    '===END===',
    '===FRONT===',
    'Missing elements @fillin{Paris}',
    '===BACK===',
    'Should skip missing elements',
    '===END===',
    '===FRONT===',
    'Empty options @fillin{Paris}{elements:   ,  }',
    '===BACK===',
    'Should skip empty options',
    '===END===',
    '````',
  ].join('\n');

  const parsed = parseBridgeResponse(reply);
  assert.equal(parsed.drafts.length, 5);
  assert.equal(parsed.skippedCount, 3);
  assert.equal(parsed.drafts[0].cardType, 'standard');
  assert.equal(parsed.drafts[1].cardType, 'yesno');
  assert.equal(parsed.drafts[2].cardType, 'series');
  assert.equal(parsed.drafts[3].cardType, 'fillin');
  assert.equal(parsed.drafts[3].answer, '');
  assert.equal(parsed.drafts[4].cardType, 'fillin');
  assert.ok(parsed.drafts[4].question.includes('@smiles{c1ccccc1}'));
  assert.ok(parsed.drafts[4].answer.includes('```mermaid'));
});

test('parseBridgeResponse imports mixed 5-type batch including multi-choice and skips malformed or mixed multi cards', () => {
  const reply = [
    '````flashcards',
    '===FRONT===',
    'What is Avogadro’s number?',
    '===BACK===',
    '$6.022 \\times 10^{23}$',
    '===END===',
    '===FRONT===',
    'Is ethanol polar?',
    '@yesno{yes}',
    '===BACK===',
    'Yes, due to the -OH group.',
    '===END===',
    '===FRONT===',
    'Order by increasing size:',
    'special(series): Atom, Molecule, Cell',
    '===BACK===',
    'Hierarchy of matter.',
    '===END===',
    '===FRONT===',
    'Sodium symbol is @fillin{Na}{elements:Na, K, Ca}.',
    '===BACK===',
    'From Latin natrium.',
    '===END===',
    '===FRONT===',
    'Which are noble gases?',
    '@multi{ elements: Helium , Oxygen , Argon }{ correct: Helium , Argon }',
    '===BACK===',
    'Helium and Argon are in Group 18.',
    '===END===',
    '===FRONT===',
    'Single-answer MCQ example:',
    '@multi{elements: H2O, CO2, CH4}{correct: H2O}',
    '===BACK===',
    '===END===',
    '===FRONT===',
    'Which are even primes?',
    '@multi{elements: 2}{correct: 2}',
    '===BACK===',
    'Only 2 is an even prime.',
    '===END===',
    '===FRONT===',
    'Malformed empty correct:',
    '@multi{elements: A, B}{correct: }',
    '===BACK===',
    'Skip me.',
    '===END===',
    '===FRONT===',
    'Case mismatch correct:',
    '@multi{elements: Alpha, Beta}{correct: alpha}',
    '===BACK===',
    'Skip me.',
    '===END===',
    '===FRONT===',
    'Mixed card @fillin{A}{elements:A, B}',
    '@multi{elements: A, B}{correct: A}',
    '===BACK===',
    'Skip mixed style.',
    '===END===',
    '````',
  ].join('\n');

  const parsed = parseBridgeResponse(reply);
  assert.equal(parsed.drafts.length, 7);
  assert.equal(parsed.skippedCount, 3);
  assert.equal(parsed.drafts[0].cardType, 'standard');
  assert.equal(parsed.drafts[1].cardType, 'yesno');
  assert.equal(parsed.drafts[2].cardType, 'series');
  assert.equal(parsed.drafts[3].cardType, 'fillin');
  assert.equal(parsed.drafts[4].cardType, 'multi');
  assert.equal(
    parsed.drafts[4].question,
    'Which are noble gases?\n@multi{elements: Helium, Oxygen, Argon}{correct: Helium, Argon}'
  );
  assert.equal(parsed.drafts[4].answer, 'Helium and Argon are in Group 18.');
  assert.equal(parsed.drafts[5].cardType, 'multi');
  assert.equal(parsed.drafts[5].answer, '');
  assert.equal(parsed.drafts[6].cardType, 'multi');
  assert.equal(parsed.drafts[6].question, 'Which are even primes?\n@multi{elements: 2}{correct: 2}');
});

