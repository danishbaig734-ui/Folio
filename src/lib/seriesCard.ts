import { parseFillinQuestion } from './fillinCard.ts';
import { shuffleIndices, type CardType, type Flashcard } from './flashcards.ts';
import { parseMultiQuestion } from './multiCard.ts';
import { SCHEMA_LIMITS } from './validation.ts';
import { parseYesNoQuestion } from './yesNoCard.ts';

export interface SeriesPoolChip {
  id: string;
  text: string;
  canonicalIndex: number;
}

export interface SeriesSlotEvaluation {
  slotIndex: number;
  chip: SeriesPoolChip | null;
  isCorrect: boolean;
  expectedText: string;
}

export interface SeriesEvaluationResult {
  slots: SeriesSlotEvaluation[];
  correctCount: number;
  totalCount: number;
  allCorrect: boolean;
}

export interface ParsedSeriesFront {
  isSeries: boolean;
  title: string;
  seriesItems: string[];
  error: string | null;
}

const SPECIAL_SERIES_LINE_REGEX = /^[ \t]*special\s*\(\s*series\s*\)\s*:\s*(.*)$/i;
const FENCE_LINE_REGEX = /^[ \t]*(`{3,}|~{3,})/;

export function isSeriesCard(
  card: Pick<Flashcard, 'cardType' | 'seriesItems'> | null | undefined
): boolean {
  return Boolean(
    card &&
      card.cardType === 'series' &&
      Array.isArray(card.seriesItems) &&
      card.seriesItems.length >= SCHEMA_LIMITS.seriesMinItems
  );
}

export function resolveCardType(
  card: Pick<Flashcard, 'cardType' | 'question' | 'seriesItems'>
): CardType {
  if (isSeriesCard(card)) {
    return 'series';
  }
  if (card.cardType === 'multi' || parseMultiQuestion(card.question).hasMultiToken) {
    return 'multi';
  }
  if (card.cardType === 'fillin' || parseFillinQuestion(card.question).isFillin) {
    return 'fillin';
  }
  if (card.cardType === 'yesno' || parseYesNoQuestion(card.question).isYesNo) {
    return 'yesno';
  }
  return 'standard';
}

export function validateSeriesItems(items: readonly string[]): {
  valid: boolean;
  items: string[];
  error: string | null;
} {
  const cleaned = items.map((item) => item.trim()).filter(Boolean);
  if (cleaned.length < SCHEMA_LIMITS.seriesMinItems) {
    return {
      valid: false,
      items: cleaned,
      error: `Add at least ${SCHEMA_LIMITS.seriesMinItems} items in the correct order.`,
    };
  }
  if (cleaned.length > SCHEMA_LIMITS.seriesMaxItems) {
    return {
      valid: false,
      items: cleaned,
      error: `Series cards support up to ${SCHEMA_LIMITS.seriesMaxItems} items.`,
    };
  }
  for (const item of cleaned) {
    if (item.length > SCHEMA_LIMITS.seriesItemMaxLength) {
      return {
        valid: false,
        items: cleaned,
        error: `Each item must be ${SCHEMA_LIMITS.seriesItemMaxLength} characters or fewer.`,
      };
    }
  }
  return { valid: true, items: cleaned, error: null };
}

function stripOuterQuotesOrTicks(token: string): string {
  let next = token.trim();
  while (next.length >= 2) {
    const first = next[0];
    const last = next[next.length - 1];
    if ((first === '`' && last === '`') || (first === '"' && last === '"') || (first === "'" && last === "'")) {
      next = next.slice(1, -1).trim();
    } else {
      break;
    }
  }
  return next;
}

function hasClosingTokenAhead(
  text: string,
  fromIndex: number,
  token: string
): boolean {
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

export function parseSeriesItemsList(rawList: string): string[] {
  const segments: string[] = [];
  let current = '';
  let inInlineCode = false;
  let mathDelimiterLen: 0 | 1 | 2 = 0;
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;

  for (let i = 0; i < rawList.length; i += 1) {
    const ch = rawList[i];

    // Preserve escaped characters (e.g. \$, \{, \,) inside LaTeX/text.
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

  return segments
    .map((segment) => stripOuterQuotesOrTicks(segment))
    .filter((segment) => segment.length > 0);
}

export function parseSeriesFrontBlock(rawFront: string): ParsedSeriesFront {
  const lines = rawFront.split(/\r?\n/);
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  let matchedLineIndex = -1;
  let rawItemsText = '';

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fenceMatch = FENCE_LINE_REGEX.exec(line);
    if (fenceMatch) {
      const ch = fenceMatch[1][0];
      const len = fenceMatch[1].length;
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
        fenceLen = len;
      } else if (ch === fenceChar && len >= fenceLen && line.trim().length === len) {
        inFence = false;
      }
      continue;
    }
    if (inFence) continue;

    const match = SPECIAL_SERIES_LINE_REGEX.exec(line);
    if (match) {
      matchedLineIndex = i;
      rawItemsText = match[1] ?? '';
      break;
    }
  }

  if (matchedLineIndex === -1) {
    return {
      isSeries: false,
      title: rawFront.trim(),
      seriesItems: [],
      error: null,
    };
  }

  const remainingLines = lines.filter((_, idx) => idx !== matchedLineIndex);
  const title = remainingLines.join('\n').trim().slice(0, SCHEMA_LIMITS.questionMax);
  const parsedItems = parseSeriesItemsList(rawItemsText);
  const validation = validateSeriesItems(parsedItems);

  return {
    isSeries: true,
    title,
    seriesItems: validation.items,
    error: validation.error,
  };
}

function isSameOrderByTextOrIndex(
  chips: readonly SeriesPoolChip[],
  canonical: readonly string[]
): boolean {
  const hasDistinctTexts = canonical.some((text) => text !== canonical[0]);
  if (hasDistinctTexts) {
    return chips.every((chip, idx) => chip.text === canonical[idx]);
  }
  return chips.every((chip, idx) => chip.canonicalIndex === idx);
}

/**
 * Builds a shuffled pool of unique chip instances guaranteed to differ from the
 * original canonical order whenever `seriesItems.length > 1`.
 */
export function createShuffledSeriesPool(
  seriesItems: readonly string[],
  cardId = 'series',
  rng: () => number = Math.random
): SeriesPoolChip[] {
  const baseChips: SeriesPoolChip[] = seriesItems.map((text, index) => ({
    id: `${cardId}::${index}`,
    text,
    canonicalIndex: index,
  }));

  if (baseChips.length <= 1) {
    return baseChips;
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const order = shuffleIndices(baseChips.length, rng);
    const candidate = order.map((idx) => baseChips[idx]);
    if (!isSameOrderByTextOrIndex(candidate, seriesItems)) {
      return candidate;
    }
  }

  // Deterministic non-identity fallback if RNG produced identity permutations.
  const swapped = [...baseChips];
  const swapIdx = swapped.findIndex((chip, idx) => idx > 0 && chip.text !== swapped[0].text);
  const targetIdx = swapIdx > 0 ? swapIdx : 1;
  [swapped[0], swapped[targetIdx]] = [swapped[targetIdx], swapped[0]];
  return swapped;
}

export function placeChipInTray(
  tray: readonly (SeriesPoolChip | null)[],
  pool: readonly SeriesPoolChip[],
  chipId: string
): { tray: Array<SeriesPoolChip | null>; pool: SeriesPoolChip[] } {
  const emptySlotIndex = tray.findIndex((slot) => slot === null);
  if (emptySlotIndex === -1) {
    return { tray: [...tray], pool: [...pool] };
  }
  const poolIndex = pool.findIndex((chip) => chip.id === chipId);
  if (poolIndex === -1) {
    return { tray: [...tray], pool: [...pool] };
  }

  const nextTray = [...tray];
  nextTray[emptySlotIndex] = pool[poolIndex];
  const nextPool = pool.filter((_, idx) => idx !== poolIndex);
  return { tray: nextTray, pool: nextPool };
}

export function returnChipToPool(
  tray: readonly (SeriesPoolChip | null)[],
  pool: readonly SeriesPoolChip[],
  slotIndex: number
): { tray: Array<SeriesPoolChip | null>; pool: SeriesPoolChip[] } {
  if (slotIndex < 0 || slotIndex >= tray.length) {
    return { tray: [...tray], pool: [...pool] };
  }
  const chip = tray[slotIndex];
  if (!chip) {
    return { tray: [...tray], pool: [...pool] };
  }

  const nextTray = [...tray];
  nextTray[slotIndex] = null;
  const nextPool = [...pool, chip];
  return { tray: nextTray, pool: nextPool };
}

export function evaluateSeriesAttempt(
  tray: readonly (SeriesPoolChip | null)[],
  correctItems: readonly string[]
): SeriesEvaluationResult {
  const slots: SeriesSlotEvaluation[] = correctItems.map((expectedText, slotIndex) => {
    const chip = tray[slotIndex] ?? null;
    const isCorrect = chip !== null && chip.text.trim() === expectedText.trim();
    return {
      slotIndex,
      chip,
      isCorrect,
      expectedText,
    };
  });

  const correctCount = slots.filter((s) => s.isCorrect).length;
  const totalCount = slots.length;
  return {
    slots,
    correctCount,
    totalCount,
    allCorrect: totalCount > 0 && correctCount === totalCount,
  };
}
