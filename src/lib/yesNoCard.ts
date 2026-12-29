export type YesNoAnswer = 'yes' | 'no';

export interface ParsedYesNoQuestion {
  isYesNo: boolean;
  correctAnswer: YesNoAnswer | null;
  displayQuestion: string;
  malformedWarning: string | null;
  tokenCount: number;
}

interface TextSegment {
  text: string;
  protected: boolean;
}

/**
 * Splits Markdown into protected (fenced code blocks / inline code spans) and
 * unprotected segments so Yes/No tokens inside code examples are ignored.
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

const CANONICAL_TOKEN_LINE_REGEX = /^[ \t]*@yesno\{\s*(yes|no)\s*\}[ \t]*(?:\r?\n|$)/gim;
const CANONICAL_TOKEN_INLINE_REGEX = /[ \t]*@yesno\{\s*(yes|no)\s*\}[ \t]*/gi;
const ALIAS_TOKEN_LINE_REGEX = /^[ \t]*y\/n:\s*(yes|no)[ \t]*(?:\r?\n|$)/gim;
const ALIAS_TOKEN_INLINE_REGEX = /(?:^|[ \t]+)y\/n:\s*(yes|no)(?=[ \t]*(?:\r?\n|$|[.,;!?]))/gim;

const ANY_YESNO_BRACED_REGEX = /@yesno\{([^}\r\n]*)\}/gi;
const UNCLOSED_YESNO_REGEX = /@yesno\{[^}\r\n]*$/im;
const ANY_YN_LINE_REGEX = /^[ \t]*y\/n:\s*([^\r\n]*)$/gim;

function extractTokensFromPlainSegment(segment: string): {
  answers: YesNoAnswer[];
  stripped: string;
  hasMalformed: boolean;
} {
  const answersWithPos: Array<{ index: number; answer: YesNoAnswer }> = [];

  for (const m of segment.matchAll(/@yesno\{\s*(yes|no)\s*\}/gi)) {
    answersWithPos.push({
      index: m.index ?? 0,
      answer: m[1].toLowerCase() as YesNoAnswer,
    });
  }
  for (const m of segment.matchAll(/(?:^|[\s])y\/n:\s*(yes|no)(?=$|\s|[.,;!?])/gim)) {
    answersWithPos.push({
      index: m.index ?? 0,
      answer: m[1].toLowerCase() as YesNoAnswer,
    });
  }

  answersWithPos.sort((a, b) => a.index - b.index);
  const answers = answersWithPos.map((item) => item.answer);

  // Check for malformed @yesno{...} or y/n: ... syntax
  let hasMalformed = false;
  for (const m of segment.matchAll(ANY_YESNO_BRACED_REGEX)) {
    const val = m[1].trim().toLowerCase();
    if (val !== 'yes' && val !== 'no') {
      hasMalformed = true;
      break;
    }
  }
  if (!hasMalformed) {
    // Check for unclosed @yesno{ without closing }
    const withoutValid = segment.replace(ANY_YESNO_BRACED_REGEX, '');
    if (UNCLOSED_YESNO_REGEX.test(withoutValid)) {
      hasMalformed = true;
    }
  }
  if (!hasMalformed) {
    for (const m of segment.matchAll(ANY_YN_LINE_REGEX)) {
      const val = m[1].trim().toLowerCase();
      if (val !== 'yes' && val !== 'no') {
        hasMalformed = true;
        break;
      }
    }
  }

  // Strip valid tokens cleanly: first remove standalone token lines, then any inline tokens.
  let stripped = segment
    .replace(CANONICAL_TOKEN_LINE_REGEX, '')
    .replace(ALIAS_TOKEN_LINE_REGEX, '');

  stripped = stripped
    .replace(CANONICAL_TOKEN_INLINE_REGEX, ' ')
    .replace(ALIAS_TOKEN_INLINE_REGEX, '');

  return { answers, stripped, hasMalformed };
}

/**
 * Parses a flashcard's `question` field for inline Yes/No syntax:
 * - Primary: `@yesno{yes}` / `@yesno{no}` (case-insensitive)
 * - Alias: standalone `y/n: yes` / `y/n: no` (case-insensitive)
 * Strips all matched tokens for display while preserving original stored text.
 * If multiple tokens appear, the first matched token determines `correctAnswer`.
 * Malformed tokens (e.g. `@yesno{maybe}`) produce a warning and fall back to standard card rendering.
 */
export function parseYesNoQuestion(question: string): ParsedYesNoQuestion {
  const raw = typeof question === 'string' ? question : '';
  if (!raw.trim()) {
    return {
      isYesNo: false,
      correctAnswer: null,
      displayQuestion: raw,
      malformedWarning: null,
      tokenCount: 0,
    };
  }

  const segments = splitProtectedCodeSegments(raw);
  const allAnswers: YesNoAnswer[] = [];
  let hasMalformed = false;
  const rebuiltParts: string[] = [];

  for (const seg of segments) {
    if (seg.protected) {
      rebuiltParts.push(seg.text);
      continue;
    }
    const { answers, stripped, hasMalformed: segMalformed } = extractTokensFromPlainSegment(
      seg.text
    );
    allAnswers.push(...answers);
    if (segMalformed) {
      hasMalformed = true;
    }
    rebuiltParts.push(stripped);
  }

  const malformedWarning = hasMalformed
    ? 'Invalid Yes/No syntax — use @yesno{yes} or @yesno{no}. Showing as a standard card until fixed.'
    : null;

  if (allAnswers.length === 0) {
    return {
      isYesNo: false,
      correctAnswer: null,
      displayQuestion: raw,
      malformedWarning,
      tokenCount: 0,
    };
  }

  const cleaned = rebuiltParts
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    isYesNo: true,
    correctAnswer: allAnswers[0],
    displayQuestion: cleaned,
    malformedWarning,
    tokenCount: allAnswers.length,
  };
}
