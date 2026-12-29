import { parseFillinQuestion } from './fillinCard.ts';

export const MULTI_TOKEN_START = '\uE000MULTI_';
export const MULTI_TOKEN_END = '\uE001';
export const MULTI_PLACEHOLDER_EXACT = /^\uE000MULTI_(\d+)\uE001$/;

export interface MultiChoiceOptionEvaluation {
  index: number;
  label: string;
  isCorrect: boolean;
  isSelected: boolean;
  status: 'correct-selected' | 'correct-missed' | 'incorrect-selected' | 'incorrect-unselected';
}

export interface MultiChoiceEvaluationResult {
  options: MultiChoiceOptionEvaluation[];
  allCorrect: boolean;
  correctCount: number;
  selectedCount: number;
  missedLabels: string[];
  wrongPicks: string[];
}

export type MultiChoiceErrorReason =
  | 'empty-elements'
  | 'missing-correct'
  | 'empty-correct'
  | 'correct-not-in-elements'
  | 'unclosed'
  | 'mixed-with-fillin';

export interface MultiChoiceBlockData {
  elements: string[];
  correct: string[];
  correctIndices: number[];
  rawToken: string;
  normalizedToken: string;
}

export interface ParsedMultiQuestion {
  isMulti: boolean;
  hasMultiToken: boolean;
  activeBlock: MultiChoiceBlockData | null;
  hasInvalidToken: boolean;
  errors: Array<{ reason: MultiChoiceErrorReason; message: string }>;
  warnings: string[];
  hints: string[];
  hasDuplicates: boolean;
  hasExtraBlocks: boolean;
  extraBlockCount: number;
  hasAllOptionsCorrect: boolean;
  hasMixedWithFillin: boolean;
  primaryError: string | null;
  displayMarkdown: string;
  normalizedQuestion: string;
}

interface TextSegment {
  text: string;
  protected: boolean;
}

/**
 * Splits Markdown into protected (fenced code blocks / inline code spans) and
 * unprotected segments so `@multi{...}` inside code examples is ignored.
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
export function parseMultiOptionsList(rawList: string): string[] {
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
 * Reads a balanced `{...}` block starting at `openBraceIndex`.
 * Allows single-line or multi-line blocks; returns null if unclosed before EOF.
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
    if (ch === '\\' && i + 1 < text.length) {
      i += 2;
      continue;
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

export function formatMultiToken(elements: readonly string[], correct: readonly string[]): string {
  const cleanElements = elements.map((el) => el.trim()).filter(Boolean);
  const cleanCorrect = correct.map((c) => c.trim()).filter(Boolean);
  return `@multi{elements: ${cleanElements.join(', ')}}{correct: ${cleanCorrect.join(', ')}}`;
}

interface RawMultiCandidate {
  segmentIndex: number;
  startIndex: number;
  endIndex: number;
  rawToken: string;
  firstContent: string | null;
  secondContent: string | null;
  unclosed: boolean;
  missingSecond: boolean;
}

function findMultiCandidatesInSegment(
  segment: string,
  segmentIndex: number
): RawMultiCandidate[] {
  const candidates: RawMultiCandidate[] = [];
  let i = 0;

  while (i < segment.length) {
    const atMatch = segment.slice(i, i + 6).toLowerCase() === '@multi';
    const prevIsWord = i > 0 && /[a-zA-Z0-9_]/.test(segment[i - 1]);

    if (atMatch && !prevIsWord) {
      let cursor = i + 6;
      while (cursor < segment.length && (segment[cursor] === ' ' || segment[cursor] === '\t')) {
        cursor += 1;
      }

      if (segment[cursor] === '{') {
        const firstBlock = readBalancedBraces(segment, cursor);
        if (!firstBlock) {
          const lineEnd = segment.indexOf('\n', i);
          const endIndex = lineEnd === -1 ? segment.length : lineEnd;
          candidates.push({
            segmentIndex,
            startIndex: i,
            endIndex,
            rawToken: segment.slice(i, endIndex),
            firstContent: null,
            secondContent: null,
            unclosed: true,
            missingSecond: false,
          });
          i = endIndex;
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
          candidates.push({
            segmentIndex,
            startIndex: i,
            endIndex: firstBlock.endIndex,
            rawToken: segment.slice(i, firstBlock.endIndex),
            firstContent: firstBlock.content,
            secondContent: null,
            unclosed: false,
            missingSecond: true,
          });
          i = firstBlock.endIndex;
          continue;
        }

        const secondBlock = readBalancedBraces(segment, afterFirst);
        if (!secondBlock) {
          const lineEnd = segment.indexOf('\n', i);
          const endIndex = lineEnd === -1 ? segment.length : lineEnd;
          candidates.push({
            segmentIndex,
            startIndex: i,
            endIndex,
            rawToken: segment.slice(i, endIndex),
            firstContent: firstBlock.content,
            secondContent: null,
            unclosed: true,
            missingSecond: false,
          });
          i = endIndex;
          continue;
        }

        candidates.push({
          segmentIndex,
          startIndex: i,
          endIndex: secondBlock.endIndex,
          rawToken: segment.slice(i, secondBlock.endIndex),
          firstContent: firstBlock.content,
          secondContent: secondBlock.content,
          unclosed: false,
          missingSecond: false,
        });
        i = secondBlock.endIndex;
        continue;
      }
    }

    i += 1;
  }

  return candidates;
}

export function parseMultiQuestion(question: string): ParsedMultiQuestion {
  const raw = typeof question === 'string' ? question : '';
  if (!raw.trim() || !raw.toLowerCase().includes('@multi')) {
    return {
      isMulti: false,
      hasMultiToken: false,
      activeBlock: null,
      hasInvalidToken: false,
      errors: [],
      warnings: [],
      hints: [],
      hasDuplicates: false,
      hasExtraBlocks: false,
      extraBlockCount: 0,
      hasAllOptionsCorrect: false,
      hasMixedWithFillin: false,
      primaryError: null,
      displayMarkdown: raw,
      normalizedQuestion: raw,
    };
  }

  const segments = splitProtectedCodeSegments(raw);
  const candidates: RawMultiCandidate[] = [];
  for (let segIdx = 0; segIdx < segments.length; segIdx += 1) {
    if (segments[segIdx].protected) continue;
    candidates.push(...findMultiCandidatesInSegment(segments[segIdx].text, segIdx));
  }

  if (candidates.length === 0) {
    return {
      isMulti: false,
      hasMultiToken: false,
      activeBlock: null,
      hasInvalidToken: false,
      errors: [],
      warnings: [],
      hints: [],
      hasDuplicates: false,
      hasExtraBlocks: false,
      extraBlockCount: 0,
      hasAllOptionsCorrect: false,
      hasMixedWithFillin: false,
      primaryError: null,
      displayMarkdown: raw,
      normalizedQuestion: raw,
    };
  }

  const first = candidates[0];
  const extraBlockCount = Math.max(0, candidates.length - 1);
  const hasExtraBlocks = extraBlockCount > 0;

  const errors: Array<{ reason: MultiChoiceErrorReason; message: string }> = [];
  const warnings: string[] = [];
  const hints: string[] = [];

  if (hasExtraBlocks) {
    warnings.push(
      `Multiple @multi blocks detected (${candidates.length}). Only the first block is active; the remaining ${extraBlockCount} ${extraBlockCount === 1 ? 'stays' : 'stay'} raw text.`
    );
  }

  // Check if mixed with @fillin tokens outside code spans/blocks.
  const fillinCheck = parseFillinQuestion(raw);
  const hasMixedWithFillin = fillinCheck.isFillin || fillinCheck.hasInvalidTokens;
  if (hasMixedWithFillin) {
    errors.push({
      reason: 'mixed-with-fillin',
      message: 'Do not mix @multi and @fillin in the same card. Keep only one card style.',
    });
  }

  let activeBlock: MultiChoiceBlockData | null = null;
  let hasDuplicates = false;
  let hasAllOptionsCorrect = false;

  if (first.unclosed) {
    errors.push({
      reason: 'unclosed',
      message: 'Unclosed @multi{...}{...} token.',
    });
  } else if (first.missingSecond || first.secondContent === null) {
    errors.push({
      reason: 'missing-correct',
      message: 'Missing {correct:...} block in @multi token.',
    });
  } else {
    const firstContent = first.firstContent ?? '';
    const secondContent = first.secondContent ?? '';
    const elementsMatch = /^\s*elements\s*:([\s\S]*)$/i.exec(firstContent);
    const correctMatch = /^\s*correct\s*:([\s\S]*)$/i.exec(secondContent);

    if (!elementsMatch) {
      errors.push({
        reason: 'empty-elements',
        message: 'First @multi block must start with elements: (e.g. {elements: opt1, opt2}).',
      });
    } else if (!correctMatch) {
      errors.push({
        reason: 'missing-correct',
        message: 'Second @multi block must start with correct: (e.g. {correct: opt1}).',
      });
    } else {
      const rawElements = parseMultiOptionsList(elementsMatch[1]);
      const rawCorrect = parseMultiOptionsList(correctMatch[1]);

      if (rawElements.length === 0) {
        errors.push({
          reason: 'empty-elements',
          message: '@multi {elements:...} must include at least 1 option.',
        });
      }

      if (rawCorrect.length === 0) {
        errors.push({
          reason: 'empty-correct',
          message: '@multi {correct:...} must include at least 1 correct option.',
        });
      }

      // Deduplicate elements keeping first occurrence (case-sensitive match).
      const dedupedElements: string[] = [];
      const seenElements = new Set<string>();
      const duplicateLabels: string[] = [];
      for (const item of rawElements) {
        if (seenElements.has(item)) {
          hasDuplicates = true;
          if (!duplicateLabels.includes(item)) {
            duplicateLabels.push(item);
          }
          continue;
        }
        seenElements.add(item);
        dedupedElements.push(item);
      }

      if (hasDuplicates) {
        warnings.push(
          `Duplicate option${duplicateLabels.length === 1 ? '' : 's'} kept first occurrence: ${duplicateLabels.join(', ')}.`
        );
      }

      // Deduplicate correct entries while verifying every correct item exists in elements (case-sensitive).
      const dedupedCorrect: string[] = [];
      const seenCorrect = new Set<string>();
      const missingInElements: string[] = [];
      for (const item of rawCorrect) {
        if (!seenElements.has(item)) {
          if (!missingInElements.includes(item)) {
            missingInElements.push(item);
          }
        }
        if (!seenCorrect.has(item)) {
          seenCorrect.add(item);
          dedupedCorrect.push(item);
        }
      }

      if (missingInElements.length > 0) {
        errors.push({
          reason: 'correct-not-in-elements',
          message: `Correct option${missingInElements.length === 1 ? '' : 's'} not found in elements (case-sensitive): ${missingInElements.join(', ')}.`,
        });
      }

      if (dedupedElements.length > 0 && dedupedCorrect.length > 0) {
        const correctSet = new Set(dedupedCorrect);
        const correctIndices = dedupedElements
          .map((label, idx) => (correctSet.has(label) ? idx : -1))
          .filter((idx) => idx >= 0);

        hasAllOptionsCorrect =
          missingInElements.length === 0 &&
          correctIndices.length === dedupedElements.length &&
          dedupedElements.length > 0;

        if (hasAllOptionsCorrect) {
          hints.push('All options are correct.');
        }

        const normalizedToken = formatMultiToken(rawElements, rawCorrect);
        activeBlock = {
          elements: dedupedElements,
          correct: dedupedCorrect,
          correctIndices,
          rawToken: first.rawToken,
          normalizedToken,
        };
      }
    }
  }

  // Rebuild displayMarkdown (with the first block replaced by a unique block marker)
  // and normalizedQuestion (with only the active token's whitespace normalized).
  let displayMarkdown = raw;
  let normalizedQuestion = raw;

  if (activeBlock) {
    const displayParts = segments.map((seg, idx) => {
      if (idx !== first.segmentIndex) return seg.text;
      const before = seg.text.slice(0, first.startIndex);
      const after = seg.text.slice(first.endIndex);
      return `${before}\n\n${MULTI_TOKEN_START}0${MULTI_TOKEN_END}\n\n${after}`;
    });
    displayMarkdown = displayParts.join('');

    const normalizedParts = segments.map((seg, idx) => {
      if (idx !== first.segmentIndex) return seg.text;
      const before = seg.text.slice(0, first.startIndex);
      const after = seg.text.slice(first.endIndex);
      return `${before}${activeBlock!.normalizedToken}${after}`;
    });
    normalizedQuestion = normalizedParts.join('');
  }

  const hasInvalidToken = errors.length > 0;
  const primaryError = hasInvalidToken ? errors[0].message : null;

  return {
    isMulti: Boolean(activeBlock && !hasInvalidToken),
    hasMultiToken: true,
    activeBlock,
    hasInvalidToken,
    errors,
    warnings,
    hints,
    hasDuplicates,
    hasExtraBlocks,
    extraBlockCount,
    hasAllOptionsCorrect,
    hasMixedWithFillin,
    primaryError,
    displayMarkdown,
    normalizedQuestion,
  };
}

export function evaluateMultiAttempt(
  elements: readonly string[],
  correctLabels: readonly string[],
  selectedIndices: ReadonlySet<number> | readonly number[]
): MultiChoiceEvaluationResult {
  const selectedSet =
    selectedIndices instanceof Set ? selectedIndices : new Set(selectedIndices);
  const correctSet = new Set(correctLabels);

  const options: MultiChoiceOptionEvaluation[] = elements.map((label, index) => {
    const isCorrect = correctSet.has(label);
    const isSelected = selectedSet.has(index);
    let status: MultiChoiceOptionEvaluation['status'];
    if (isCorrect && isSelected) {
      status = 'correct-selected';
    } else if (isCorrect && !isSelected) {
      status = 'correct-missed';
    } else if (!isCorrect && isSelected) {
      status = 'incorrect-selected';
    } else {
      status = 'incorrect-unselected';
    }
    return { index, label, isCorrect, isSelected, status };
  });

  const missedLabels = options
    .filter((o) => o.status === 'correct-missed')
    .map((o) => o.label);
  const wrongPicks = options
    .filter((o) => o.status === 'incorrect-selected')
    .map((o) => o.label);
  const correctCount = options.filter((o) => o.isCorrect).length;
  const selectedCount = options.filter((o) => o.isSelected).length;
  const allCorrect =
    options.length > 0 &&
    correctCount > 0 &&
    missedLabels.length === 0 &&
    wrongPicks.length === 0;

  return {
    options,
    allCorrect,
    correctCount,
    selectedCount,
    missedLabels,
    wrongPicks,
  };
}
