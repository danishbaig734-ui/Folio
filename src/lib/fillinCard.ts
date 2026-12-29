import { shuffleIndices } from './flashcards.ts';

export const FILLIN_TOKEN_START = '\uE000FILLIN';
export const FILLIN_TOKEN_END = '\uE001';
export const FILLIN_PLACEHOLDER_SPLIT = /(\uE000FILLIN\d+\uE001)/g;
export const FILLIN_PLACEHOLDER_EXACT = /^\uE000FILLIN(\d+)\uE001$/;

export interface FillinBlank {
  index: number;
  answer: string;
  options: string[];
  rawToken: string;
  autoAddedAnswer: boolean;
}

export type FillinInvalidReason =
  | 'empty-answer'
  | 'missing-elements'
  | 'empty-elements'
  | 'unclosed';

export interface FillinInvalidToken {
  rawToken: string;
  reason: FillinInvalidReason;
  message: string;
}

export interface ParsedFillinQuestion {
  isFillin: boolean;
  blanks: FillinBlank[];
  invalidTokens: FillinInvalidToken[];
  hasInvalidTokens: boolean;
  hasAutoAddedAnswers: boolean;
  malformedWarning: string | null;
  displayMarkdown: string;
}

export interface FillinPoolChip {
  id: string;
  text: string;
}

export interface FillinSlotEvaluation {
  slotIndex: number;
  chip: FillinPoolChip | null;
  isCorrect: boolean;
  expectedAnswer: string;
}

export interface FillinEvaluationResult {
  slots: FillinSlotEvaluation[];
  correctCount: number;
  totalCount: number;
  allCorrect: boolean;
}

interface TextSegment {
  text: string;
  protected: boolean;
}

export function normalizeFillinText(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Splits Markdown into protected (fenced code blocks / inline code spans) and
 * unprotected segments so `@fillin{...}` inside code examples is ignored.
 */
function splitProtectedCodeSegments(markdown: string): TextSegment[] {
  if (!markdown) return [];

  const segments: TextSegment[] = [];
  let buffer = '';
  let i = 0;
  const len = markdown.length;
  let atLineStart = true;

  const flushPlain = () => {
    if (buffer) {
      segments.push({ text: buffer, protected: false });
      buffer = '';
    }
  };

  while (i < len) {
    if (atLineStart) {
      let wsEnd = i;
      while (wsEnd < len && wsEnd - i < 3 && markdown[wsEnd] === ' ') {
        wsEnd += 1;
      }
      const fenceChar = markdown[wsEnd];
      if (fenceChar === '`' || fenceChar === '~') {
        let fenceLen = 0;
        while (wsEnd + fenceLen < len && markdown[wsEnd + fenceLen] === fenceChar) {
          fenceLen += 1;
        }
        if (fenceLen >= 3) {
          flushPlain();
          const lineEnd = markdown.indexOf('\n', wsEnd + fenceLen);
          if (lineEnd === -1) {
            segments.push({ text: markdown.slice(i), protected: true });
            return segments;
          }
          let block = markdown.slice(i, lineEnd + 1);
          i = lineEnd + 1;

          const closePattern = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
          while (i < len) {
            const nextNl = markdown.indexOf('\n', i);
            const rawLine = nextNl === -1 ? markdown.slice(i) : markdown.slice(i, nextNl);
            const trimmedLine = rawLine.replace(/\r$/, '');
            if (nextNl === -1) {
              block += rawLine;
              i = len;
              break;
            }
            block += rawLine + '\n';
            i = nextNl + 1;
            if (closePattern.test(trimmedLine)) {
              break;
            }
          }
          segments.push({ text: block, protected: true });
          atLineStart = true;
          continue;
        }
      }
    }

    const ch = markdown[i];
    if (ch === '`') {
      let tickLen = 0;
      while (i + tickLen < len && markdown[i + tickLen] === '`') {
        tickLen += 1;
      }
      const ticks = markdown.slice(i, i + tickLen);
      let searchFrom = i + tickLen;
      let foundClose = -1;
      while (searchFrom < len) {
        const candidate = markdown.indexOf(ticks, searchFrom);
        if (candidate === -1) break;
        const after = candidate + tickLen;
        if (markdown[after] !== '`') {
          foundClose = after;
          break;
        }
        let extra = after;
        while (extra < len && markdown[extra] === '`') extra += 1;
        searchFrom = extra;
      }
      if (foundClose !== -1) {
        flushPlain();
        const slice = markdown.slice(i, foundClose);
        segments.push({ text: slice, protected: true });
        atLineStart = slice.endsWith('\n');
        i = foundClose;
        continue;
      }
      buffer += ticks;
      i += tickLen;
      atLineStart = false;
      continue;
    }

    buffer += ch;
    atLineStart = ch === '\n';
    i += 1;
  }

  flushPlain();
  return segments;
}

function hasClosingTokenAhead(text: string, fromIndex: number, token: string): boolean {
  let i = fromIndex;
  while (i < text.length) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 2;
      continue;
    }
    if (text.startsWith(token, i)) {
      return true;
    }
    i += 1;
  }
  return false;
}

/**
 * Splits a comma-separated option list while preserving commas inside
 * inline math ($...$, $$...$$), braces ({...}), parens ((...)), brackets ([...]),
 * and inline code (`...`). Trims each entry and drops empty entries.
 */
export function parseFillinOptionsList(rawList: string): string[] {
  const segments: string[] = [];
  let current = '';
  let inInlineCode = false;
  let mathDelimiterLen: 0 | 1 | 2 = 0;
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;

  for (let i = 0; i < rawList.length; i += 1) {
    const ch = rawList[i];

    if (ch === '\\' && i + 1 < rawList.length) {
      current += ch + rawList[i + 1];
      i += 1;
      continue;
    }

    if (ch === '`' && mathDelimiterLen === 0) {
      if (inInlineCode) {
        inInlineCode = false;
      } else if (hasClosingTokenAhead(rawList, i + 1, '`')) {
        inInlineCode = true;
      }
      current += ch;
      continue;
    }

    if (ch === '$' && !inInlineCode) {
      const isDouble = rawList[i + 1] === '$';
      if (mathDelimiterLen === 0) {
        if (isDouble && hasClosingTokenAhead(rawList, i + 2, '$$')) {
          mathDelimiterLen = 2;
          current += '$$';
          i += 1;
          continue;
        }
        if (!isDouble && hasClosingTokenAhead(rawList, i + 1, '$')) {
          mathDelimiterLen = 1;
          current += '$';
          continue;
        }
      } else if (mathDelimiterLen === 2 && isDouble) {
        mathDelimiterLen = 0;
        current += '$$';
        i += 1;
        continue;
      } else if (mathDelimiterLen === 1) {
        mathDelimiterLen = 0;
        current += '$';
        continue;
      }
    }

    if (!inInlineCode) {
      if (ch === '{') braceDepth += 1;
      else if (ch === '}' && braceDepth > 0) braceDepth -= 1;
      else if (ch === '(') parenDepth += 1;
      else if (ch === ')' && parenDepth > 0) parenDepth -= 1;
      else if (ch === '[') bracketDepth += 1;
      else if (ch === ']' && bracketDepth > 0) bracketDepth -= 1;
    }

    const atTopLevel =
      !inInlineCode &&
      mathDelimiterLen === 0 &&
      braceDepth === 0 &&
      parenDepth === 0 &&
      bracketDepth === 0;

    if (ch === ',' && atTopLevel) {
      segments.push(current);
      current = '';
      continue;
    }

    current += ch;
  }

  segments.push(current);

  return segments.map((segment) => segment.trim()).filter(Boolean);
}

/**
 * Reads a balanced `{...}` block starting at `openBraceIndex` on a single line.
 * Returns null if unclosed before a newline or EOF.
 */
function readBalancedBraces(
  text: string,
  openBraceIndex: number
): { content: string; endIndex: number } | null {
  if (text[openBraceIndex] !== '{') return null;
  let depth = 1;
  let i = openBraceIndex + 1;

  while (i < text.length) {
    const ch = text[i];
    if (ch === '\n' || ch === '\r') {
      return null;
    }
    if (ch === '\\' && i + 1 < text.length) {
      const next = text[i + 1];
      if (next !== '\n' && next !== '\r') {
        i += 2;
        continue;
      }
    }
    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return {
          content: text.slice(openBraceIndex + 1, i),
          endIndex: i + 1,
        };
      }
    }
    i += 1;
  }

  return null;
}

function parseFillinPlainSegment(
  segment: string,
  startingBlankIndex: number
): {
  blanks: FillinBlank[];
  invalidTokens: FillinInvalidToken[];
  rendered: string;
} {
  const blanks: FillinBlank[] = [];
  const invalidTokens: FillinInvalidToken[] = [];
  let rendered = '';
  let i = 0;

  while (i < segment.length) {
    const atMatch = segment.slice(i, i + 7).toLowerCase() === '@fillin';
    const prevIsWord = i > 0 && /[a-zA-Z0-9_]/.test(segment[i - 1]);

    if (atMatch && !prevIsWord) {
      let cursor = i + 7;
      while (cursor < segment.length && (segment[cursor] === ' ' || segment[cursor] === '\t')) {
        cursor += 1;
      }

      if (segment[cursor] === '{') {
        const firstBlock = readBalancedBraces(segment, cursor);
        if (!firstBlock) {
          const lineEnd = segment.indexOf('\n', i);
          const endIdx = lineEnd === -1 ? segment.length : lineEnd;
          const rawToken = segment.slice(i, endIdx);
          invalidTokens.push({
            rawToken,
            reason: 'unclosed',
            message: 'Unclosed @fillin{...} token.',
          });
          rendered += rawToken;
          i = endIdx;
          continue;
        }

        let afterFirst = firstBlock.endIndex;
        while (
          afterFirst < segment.length &&
          (segment[afterFirst] === ' ' || segment[afterFirst] === '\t')
        ) {
          afterFirst += 1;
        }

        if (segment[afterFirst] !== '{') {
          const rawToken = segment.slice(i, firstBlock.endIndex);
          invalidTokens.push({
            rawToken,
            reason: 'missing-elements',
            message: 'Fill-in token is missing its {elements:...} block.',
          });
          rendered += rawToken;
          i = firstBlock.endIndex;
          continue;
        }

        const secondBlock = readBalancedBraces(segment, afterFirst);
        if (!secondBlock) {
          const lineEnd = segment.indexOf('\n', i);
          const endIdx = lineEnd === -1 ? segment.length : lineEnd;
          const rawToken = segment.slice(i, endIdx);
          invalidTokens.push({
            rawToken,
            reason: 'unclosed',
            message: 'Unclosed {elements:...} block in @fillin token.',
          });
          rendered += rawToken;
          i = endIdx;
          continue;
        }

        const rawToken = segment.slice(i, secondBlock.endIndex);
        const elementsMatch = /^\s*elements\s*:([\s\S]*)$/i.exec(secondBlock.content);
        if (!elementsMatch) {
          invalidTokens.push({
            rawToken,
            reason: 'missing-elements',
            message: 'Second @fillin block must start with elements: (e.g. {elements:opt1, opt2}).',
          });
          rendered += rawToken;
          i = secondBlock.endIndex;
          continue;
        }

        const answer = firstBlock.content.trim();
        if (!answer) {
          invalidTokens.push({
            rawToken,
            reason: 'empty-answer',
            message: '@fillin answer cannot be empty.',
          });
          rendered += rawToken;
          i = secondBlock.endIndex;
          continue;
        }

        const parsedOptions = parseFillinOptionsList(elementsMatch[1]);
        if (parsedOptions.length === 0) {
          invalidTokens.push({
            rawToken,
            reason: 'empty-elements',
            message: '@fillin {elements:...} must include at least 1 option.',
          });
          rendered += rawToken;
          i = secondBlock.endIndex;
          continue;
        }

        const normalizedAnswer = normalizeFillinText(answer);
        const hasAnswerInOptions = parsedOptions.some(
          (opt) => normalizeFillinText(opt) === normalizedAnswer
        );
        const options = hasAnswerInOptions ? parsedOptions : [...parsedOptions, answer];

        const blankIndex = startingBlankIndex + blanks.length;
        blanks.push({
          index: blankIndex,
          answer,
          options,
          rawToken,
          autoAddedAnswer: !hasAnswerInOptions,
        });
        rendered += `${FILLIN_TOKEN_START}${blankIndex}${FILLIN_TOKEN_END}`;
        i = secondBlock.endIndex;
        continue;
      }
    }

    rendered += segment[i];
    i += 1;
  }

  return { blanks, invalidTokens, rendered };
}

export function parseFillinQuestion(question: string): ParsedFillinQuestion {
  const raw = typeof question === 'string' ? question : '';
  if (!raw.trim() || !raw.toLowerCase().includes('@fillin')) {
    return {
      isFillin: false,
      blanks: [],
      invalidTokens: [],
      hasInvalidTokens: false,
      hasAutoAddedAnswers: false,
      malformedWarning: null,
      displayMarkdown: raw,
    };
  }

  const segments = splitProtectedCodeSegments(raw);
  const allBlanks: FillinBlank[] = [];
  const allInvalid: FillinInvalidToken[] = [];
  const rebuiltParts: string[] = [];

  for (const seg of segments) {
    if (seg.protected) {
      rebuiltParts.push(seg.text);
      continue;
    }
    const parsed = parseFillinPlainSegment(seg.text, allBlanks.length);
    allBlanks.push(...parsed.blanks);
    allInvalid.push(...parsed.invalidTokens);
    rebuiltParts.push(parsed.rendered);
  }

  const hasInvalidTokens = allInvalid.length > 0;
  const malformedWarning = hasInvalidTokens
    ? allInvalid[0].message
    : null;

  return {
    isFillin: allBlanks.length > 0,
    blanks: allBlanks,
    invalidTokens: allInvalid,
    hasInvalidTokens,
    hasAutoAddedAnswers: allBlanks.some((b) => b.autoAddedAnswer),
    malformedWarning,
    displayMarkdown: rebuiltParts.join(''),
  };
}

function isSameOptionOrder(
  pool: readonly FillinPoolChip[],
  optionOrder: readonly string[]
): boolean {
  if (pool.length !== optionOrder.length) return false;
  return pool.every(
    (chip, idx) => normalizeFillinText(chip.text) === normalizeFillinText(optionOrder[idx])
  );
}

/**
 * Builds the single shared element pool across all blanks in a Fill-in card:
 * - Ensures at least N instances for any string that is the correct answer for N blanks
 * - Deduplicates distractors (1 chip per unique distractor)
 * - Shuffles the pool; when there is 1 blank with >1 distinct options, guarantees
 *   the shuffled pool does not match the blank's original option list order.
 */
export function createShuffledFillinPool(
  blanks: readonly FillinBlank[],
  cardId = 'fillin',
  rng: () => number = Math.random
): FillinPoolChip[] {
  if (blanks.length === 0) return [];

  const answerKeys = new Set<string>();
  const poolTexts: string[] = [];

  for (const blank of blanks) {
    answerKeys.add(normalizeFillinText(blank.answer));
    poolTexts.push(blank.answer);
  }

  const seenDistractorKeys = new Set<string>();
  for (const blank of blanks) {
    for (const option of blank.options) {
      const key = normalizeFillinText(option);
      if (!key || answerKeys.has(key) || seenDistractorKeys.has(key)) {
        continue;
      }
      seenDistractorKeys.add(key);
      poolTexts.push(option);
    }
  }

  const baseChips: FillinPoolChip[] = poolTexts.map((text, idx) => ({
    id: `${cardId}::fillin::${idx}`,
    text,
  }));

  if (baseChips.length <= 1) {
    return baseChips;
  }

  const singleBlankOptions =
    blanks.length === 1 && blanks[0].options.length === baseChips.length
      ? blanks[0].options
      : null;
  const canDifferFromSingleBlank =
    singleBlankOptions !== null &&
    new Set(singleBlankOptions.map(normalizeFillinText)).size > 1;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const order = shuffleIndices(baseChips.length, rng);
    const candidate = order.map((idx) => baseChips[idx]);
    if (!canDifferFromSingleBlank || !isSameOptionOrder(candidate, singleBlankOptions)) {
      return candidate;
    }
  }

  // Deterministic non-identity fallback if RNG matched the single blank's option order.
  const orderedFromBase = [...baseChips];
  const swapIdx = orderedFromBase.findIndex(
    (chip, idx) => idx > 0 && normalizeFillinText(chip.text) !== normalizeFillinText(orderedFromBase[0].text)
  );
  if (swapIdx > 0) {
    [orderedFromBase[0], orderedFromBase[swapIdx]] = [orderedFromBase[swapIdx], orderedFromBase[0]];
  }
  if (
    canDifferFromSingleBlank &&
    singleBlankOptions &&
    isSameOptionOrder(orderedFromBase, singleBlankOptions)
  ) {
    const secondIdx = orderedFromBase.findIndex(
      (chip, idx) =>
        idx > 0 && normalizeFillinText(chip.text) !== normalizeFillinText(orderedFromBase[0].text)
    );
    if (secondIdx > 0) {
      [orderedFromBase[0], orderedFromBase[secondIdx]] = [
        orderedFromBase[secondIdx],
        orderedFromBase[0],
      ];
    }
  }
  return orderedFromBase;
}

export function getActiveFillinBlankIndex(slots: readonly (FillinPoolChip | null)[]): number {
  return slots.findIndex((slot) => slot === null);
}

export function placeFillinChip(
  slots: readonly (FillinPoolChip | null)[],
  pool: readonly FillinPoolChip[],
  chipId: string
): { slots: Array<FillinPoolChip | null>; pool: FillinPoolChip[] } {
  const emptySlotIndex = getActiveFillinBlankIndex(slots);
  if (emptySlotIndex === -1) {
    return { slots: [...slots], pool: [...pool] };
  }
  const poolIndex = pool.findIndex((chip) => chip.id === chipId);
  if (poolIndex === -1) {
    return { slots: [...slots], pool: [...pool] };
  }

  const nextSlots = [...slots];
  nextSlots[emptySlotIndex] = pool[poolIndex];
  const nextPool = pool.filter((_, idx) => idx !== poolIndex);
  return { slots: nextSlots, pool: nextPool };
}

export function returnFillinChip(
  slots: readonly (FillinPoolChip | null)[],
  pool: readonly FillinPoolChip[],
  slotIndex: number
): { slots: Array<FillinPoolChip | null>; pool: FillinPoolChip[] } {
  if (slotIndex < 0 || slotIndex >= slots.length) {
    return { slots: [...slots], pool: [...pool] };
  }
  const chip = slots[slotIndex];
  if (!chip) {
    return { slots: [...slots], pool: [...pool] };
  }

  const nextSlots = [...slots];
  nextSlots[slotIndex] = null;
  const nextPool = [...pool, chip];
  return { slots: nextSlots, pool: nextPool };
}

export function evaluateFillinAttempt(
  slots: readonly (FillinPoolChip | null)[],
  blanks: readonly FillinBlank[]
): FillinEvaluationResult {
  const evaluatedSlots: FillinSlotEvaluation[] = blanks.map((blank, slotIndex) => {
    const chip = slots[slotIndex] ?? null;
    const isCorrect =
      chip !== null &&
      normalizeFillinText(chip.text) === normalizeFillinText(blank.answer);
    return {
      slotIndex,
      chip,
      isCorrect,
      expectedAnswer: blank.answer,
    };
  });

  const correctCount = evaluatedSlots.filter((s) => s.isCorrect).length;
  const totalCount = evaluatedSlots.length;
  return {
    slots: evaluatedSlots,
    correctCount,
    totalCount,
    allCorrect: totalCount > 0 && correctCount === totalCount,
  };
}
