export interface MathSegment {
  type: 'text' | 'math';
  content: string;
  displayMode: boolean;
}

/**
 * Splits a string containing `$$...$$` LaTeX expressions into ordered text and math segments.
 * - Normal single-dollar currency values (e.g. "$5 and $10") are left untouched as plain text.
 * - Escaped `\$$` sequences are rendered literally as `$$`.
 * - Unmatched `$$` delimiters or empty `$$$$` are left safely as plain text.
 * - A `$$...$$` expression renders in `displayMode: true` when it stands alone on its line
 *   (or is the entire content), and `displayMode: false` when embedded inline in a sentence.
 */
export function splitLatexSegments(input: string): MathSegment[] {
  if (!input) return [];

  const segments: MathSegment[] = [];
  let textBuffer = '';
  let index = 0;

  const flushText = () => {
    if (textBuffer.length > 0) {
      segments.push({ type: 'text', content: textBuffer, displayMode: false });
      textBuffer = '';
    }
  };

  while (index < input.length) {
    if (input[index] === '\\' && input[index + 1] === '$' && input[index + 2] === '$') {
      textBuffer += '$$';
      index += 3;
      continue;
    }

    if (input[index] === '$' && input[index + 1] === '$') {
      const start = index;
      let closeIndex = -1;
      let cursor = index + 2;

      while (cursor < input.length - 1) {
        if (input[cursor] === '\\' && input[cursor + 1] === '$' && input[cursor + 2] === '$') {
          cursor += 3;
          continue;
        }
        if (input[cursor] === '$' && input[cursor + 1] === '$') {
          closeIndex = cursor;
          break;
        }
        cursor += 1;
      }

      if (closeIndex === -1) {
        textBuffer += input.slice(start);
        break;
      }

      const rawMath = input.slice(start + 2, closeIndex);
      const trimmedMath = rawMath.trim();

      if (!trimmedMath) {
        textBuffer += input.slice(start, closeIndex + 2);
        index = closeIndex + 2;
        continue;
      }

      const displayMode = isStandaloneLineBlock(input, start, closeIndex + 2, rawMath);
      flushText();
      segments.push({ type: 'math', content: trimmedMath, displayMode });
      index = closeIndex + 2;
      continue;
    }

    textBuffer += input[index];
    index += 1;
  }

  flushText();
  return segments;
}

function isStandaloneLineBlock(
  input: string,
  start: number,
  end: number,
  rawMath: string
): boolean {
  if (rawMath.includes('\n')) return true;

  const lineStart = input.lastIndexOf('\n', start - 1);
  const beforeOnLine = input.slice(lineStart + 1, start);

  const lineEnd = input.indexOf('\n', end);
  const afterOnLine = input.slice(end, lineEnd === -1 ? input.length : lineEnd);

  return beforeOnLine.trim().length === 0 && afterOnLine.trim().length === 0;
}

/**
 * Returns true if the input contains at least one valid `$$...$$` math segment.
 */
export function hasLatex(input: string): boolean {
  return splitLatexSegments(input).some((segment) => segment.type === 'math');
}
