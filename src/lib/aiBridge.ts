import { parseFillinQuestion } from './fillinCard.ts';
import type { CardType } from './flashcards.ts';
import { parseMultiQuestion } from './multiCard.ts';
import { parseSeriesFrontBlock, validateSeriesItems } from './seriesCard.ts';
import { SCHEMA_LIMITS } from './validation.ts';
import { parseYesNoQuestion } from './yesNoCard.ts';

export const INVALID_RESPONSE_MESSAGE =
  'Couldn’t find a valid flashcard block. Copy the whole flashcards code block from the AI and paste it here.';

export const CHAT_SETUP_PROMPT = `You are my flashcard assistant for a spaced-repetition app.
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

export interface GeneratedCardDraft {
  draftId: string;
  question: string;
  answer: string;
  cardType?: CardType;
  seriesItems?: string[];
}

export interface ParsedBridgeResponse {
  drafts: GeneratedCardDraft[];
  skippedCount: number;
}

function createDraftId(index: number): string {
  return `draft-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Extracts all fenced `flashcards` blocks from a full AI reply while preserving
 * internal 3-backtick blocks (e.g. ```smiles, ```mermaid) inside 4+-backtick fences,
 * and tolerating accidental 3-backtick `flashcards` fences containing tagged 3-backtick sub-blocks.
 */
function extractFlashcardsFenceBlocks(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const blocks: string[] = [];

  let i = 0;
  while (i < lines.length) {
    const openMatch = /^[ \t]*(`{3,})[ \t]*flashcards\b[^\n]*$/i.exec(lines[i]);
    if (!openMatch) {
      i += 1;
      continue;
    }

    const outerTicksLen = openMatch[1].length;
    const bodyLines: string[] = [];
    let nestedBacktickDepth = 0;
    let closed = false;
    i += 1;

    while (i < lines.length) {
      const line = lines[i];
      const fenceLineMatch = /^[ \t]*(`{3,})(.*)$/.exec(line);
      if (fenceLineMatch) {
        const tickCount = fenceLineMatch[1].length;
        const trailing = fenceLineMatch[2].trim();

        if (tickCount >= outerTicksLen && trailing === '' && (outerTicksLen > 3 || nestedBacktickDepth === 0)) {
          closed = true;
          i += 1;
          break;
        }

        // If AI mistakenly used a 3-backtick flashcards fence with internal ```smiles / ```mermaid blocks:
        if (outerTicksLen === 3 && tickCount === 3) {
          if (trailing.length > 0) {
            nestedBacktickDepth += 1;
          } else if (nestedBacktickDepth > 0) {
            nestedBacktickDepth -= 1;
          }
        }
      }

      bodyLines.push(line);
      i += 1;
    }

    const content = bodyLines.join('\n').trim();
    if (content && (closed || /===FRONT===/i.test(content))) {
      blocks.push(content);
    }
  }

  return blocks;
}

/**
 * Strips a single outer code fence (3+ backticks) when the entire input is wrapped in one,
 * keeping any inner 3-backtick blocks untouched.
 */
function stripWrappingCodeFence(text: string): string {
  const trimmed = text.trim();
  const lines = trimmed.split(/\r?\n/);
  if (lines.length < 2) return trimmed;

  const openMatch = /^[ \t]*(`{3,})[^\n]*$/.exec(lines[0]);
  if (!openMatch) return trimmed;

  const outerTicksLen = openMatch[1].length;
  const lastLineMatch = /^[ \t]*(`{3,})[ \t]*$/.exec(lines[lines.length - 1]);
  if (!lastLineMatch || lastLineMatch[1].length < outerTicksLen) {
    return trimmed;
  }

  // Ensure the fence wasn't actually closed earlier and reopened later in conversational text.
  let nestedDepth = 0;
  for (let idx = 1; idx < lines.length - 1; idx += 1) {
    const lineMatch = /^[ \t]*(`{3,})(.*)$/.exec(lines[idx]);
    if (!lineMatch) continue;
    const ticksLen = lineMatch[1].length;
    const info = lineMatch[2].trim();
    if (ticksLen >= outerTicksLen && info === '' && (outerTicksLen > 3 || nestedDepth === 0)) {
      return trimmed;
    }
    if (outerTicksLen === 3 && ticksLen === 3) {
      if (info.length > 0) nestedDepth += 1;
      else if (nestedDepth > 0) nestedDepth -= 1;
    }
  }

  return lines.slice(1, -1).join('\n').trim();
}

const FRONT_MARKER_REGEX = /===FRONT===/i;
const BACK_MARKER_REGEX = /===BACK===/i;
const END_MARKER_REGEX = /===END===/i;

/**
 * Parses `===FRONT=== ... ===BACK=== ... ===END===` card blocks (case-insensitive).
 * Any prose before the first `===FRONT===` or after each `===END===` is ignored.
 */
function parseDelimitedFlashcardBlocks(
  text: string,
  allowUnclosedFinalEnd: boolean
): ParsedBridgeResponse | null {
  if (!FRONT_MARKER_REGEX.test(text)) {
    return null;
  }

  const parts = text.split(/===FRONT===/i);
  const rawSegments = parts.slice(1);
  const drafts: GeneratedCardDraft[] = [];
  let skippedCount = 0;

  for (let idx = 0; idx < rawSegments.length; idx += 1) {
    const segment = rawSegments[idx];
    const isLastSegment = idx === rawSegments.length - 1;
    const endMatch = END_MARKER_REGEX.exec(segment);

    if (!endMatch && !(allowUnclosedFinalEnd && isLastSegment)) {
      skippedCount += 1;
      continue;
    }

    const cardBody = endMatch ? segment.slice(0, endMatch.index) : segment;
    const backMatch = BACK_MARKER_REGEX.exec(cardBody);
    const rawFront = backMatch ? cardBody.slice(0, backMatch.index) : cardBody;
    const rawBack = backMatch ? cardBody.slice(backMatch.index + backMatch[0].length) : '';

    const parsedSeries = parseSeriesFrontBlock(rawFront);
    if (parsedSeries.isSeries) {
      if (parsedSeries.error || parsedSeries.seriesItems.length < SCHEMA_LIMITS.seriesMinItems) {
        skippedCount += 1;
        continue;
      }
      const answer = rawBack.trim().slice(0, SCHEMA_LIMITS.answerMax);
      drafts.push({
        draftId: createDraftId(idx),
        question: parsedSeries.title,
        answer,
        cardType: 'series',
        seriesItems: parsedSeries.seriesItems,
      });
      continue;
    }

    const parsedMulti = parseMultiQuestion(rawFront);
    if (parsedMulti.hasMultiToken) {
      if (parsedMulti.hasInvalidToken || !parsedMulti.isMulti) {
        skippedCount += 1;
        continue;
      }
      const question = parsedMulti.normalizedQuestion.trim().slice(0, SCHEMA_LIMITS.questionMax);
      const recheck = parseMultiQuestion(question);
      if (!question || recheck.hasInvalidToken || !recheck.isMulti) {
        skippedCount += 1;
        continue;
      }
      const answer = rawBack.trim().slice(0, SCHEMA_LIMITS.answerMax);
      drafts.push({
        draftId: createDraftId(idx),
        question,
        answer,
        cardType: 'multi',
        seriesItems: [],
      });
      continue;
    }

    const parsedFillin = parseFillinQuestion(rawFront);
    if (parsedFillin.isFillin || parsedFillin.hasInvalidTokens) {
      if (parsedFillin.hasInvalidTokens || !parsedFillin.isFillin) {
        skippedCount += 1;
        continue;
      }
      const question = rawFront.trim().slice(0, SCHEMA_LIMITS.questionMax);
      const recheck = parseFillinQuestion(question);
      if (!question || recheck.hasInvalidTokens || !recheck.isFillin) {
        skippedCount += 1;
        continue;
      }
      const answer = rawBack.trim().slice(0, SCHEMA_LIMITS.answerMax);
      drafts.push({
        draftId: createDraftId(idx),
        question,
        answer,
        cardType: 'fillin',
        seriesItems: [],
      });
      continue;
    }

    if (!backMatch) {
      skippedCount += 1;
      continue;
    }

    const question = rawFront.trim().slice(0, SCHEMA_LIMITS.questionMax);
    const answer = rawBack.trim().slice(0, SCHEMA_LIMITS.answerMax);

    if (!question || !answer) {
      skippedCount += 1;
      continue;
    }

    const cardType: CardType = parseYesNoQuestion(question).isYesNo ? 'yesno' : 'standard';

    drafts.push({
      draftId: createDraftId(idx),
      question,
      answer,
      cardType,
      seriesItems: [],
    });
  }

  return { drafts, skippedCount };
}

/**
 * Removes trailing commas before `}` or `]` outside of JSON string literals.
 */
function stripTrailingCommas(jsonText: string): string {
  let result = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < jsonText.length; i += 1) {
    const ch = jsonText[i];

    if (inString) {
      result += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      result += ch;
      continue;
    }

    if (ch === ',') {
      let lookahead = i + 1;
      while (lookahead < jsonText.length && /\s/.test(jsonText[lookahead])) {
        lookahead += 1;
      }
      const nextCh = jsonText[lookahead];
      if (nextCh === '}' || nextCh === ']') {
        continue;
      }
    }

    result += ch;
  }

  return result;
}

function tryParseJsonWithRepair(candidate: string): { ok: true; value: unknown } | { ok: false } {
  const trimmed = candidate.trim();
  if (!trimmed) return { ok: false };

  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    // Fall through to trailing-comma repair.
  }

  try {
    const repaired = stripTrailingCommas(trimmed);
    return { ok: true, value: JSON.parse(repaired) };
  } catch {
    return { ok: false };
  }
}

function extractRawCardsArray(parsed: unknown): unknown[] | null {
  if (Array.isArray(parsed)) {
    return parsed;
  }
  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    'flashcards' in parsed &&
    Array.isArray((parsed as { flashcards: unknown }).flashcards)
  ) {
    return (parsed as { flashcards: unknown[] }).flashcards;
  }
  return null;
}

function parseRootOrExtractedJson(rawText: string): unknown[] | null {
  const trimmed = rawText.trim();
  const unfenced = stripWrappingCodeFence(trimmed);

  const directCandidates = unfenced !== trimmed ? [trimmed, unfenced] : [trimmed];
  for (const candidate of directCandidates) {
    const attempt = tryParseJsonWithRepair(candidate);
    if (attempt.ok) {
      return extractRawCardsArray(attempt.value);
    }
  }

  const firstBrace = unfenced.indexOf('{');
  const lastBrace = unfenced.lastIndexOf('}');
  const firstBracket = unfenced.indexOf('[');
  const lastBracket = unfenced.lastIndexOf(']');

  const objCandidate =
    firstBrace !== -1 && lastBrace > firstBrace
      ? { start: firstBrace, end: lastBrace, text: unfenced.slice(firstBrace, lastBrace + 1) }
      : null;
  const arrCandidate =
    firstBracket !== -1 && lastBracket > firstBracket
      ? { start: firstBracket, end: lastBracket, text: unfenced.slice(firstBracket, lastBracket + 1) }
      : null;

  const ordered = [objCandidate, arrCandidate]
    .filter((c): c is { start: number; end: number; text: string } => c !== null)
    .sort((a, b) => a.start - b.start);

  for (const candidate of ordered) {
    const attempt = tryParseJsonWithRepair(candidate.text);
    if (!attempt.ok) continue;
    const extracted = extractRawCardsArray(attempt.value);
    if (extracted !== null) {
      return extracted;
    }
    if (
      candidate === objCandidate &&
      arrCandidate &&
      arrCandidate.start > objCandidate.start &&
      arrCandidate.end < objCandidate.end
    ) {
      return null;
    }
  }

  return null;
}

function parseJsonFallbackResponse(text: string): ParsedBridgeResponse | null {
  const rawCards = parseRootOrExtractedJson(text);
  if (!rawCards) return null;

  const drafts: GeneratedCardDraft[] = [];
  let skippedCount = 0;

  for (let i = 0; i < rawCards.length; i += 1) {
    const item = rawCards[i];
    if (typeof item !== 'object' || item === null) {
      skippedCount += 1;
      continue;
    }

    const record = item as Record<string, unknown>;
    const rawQuestion = typeof record.question === 'string' ? record.question : '';
    const rawAnswer = typeof record.answer === 'string' ? record.answer : '';
    const rawCardType = record.cardType;
    const rawSeriesItems = Array.isArray(record.seriesItems) ? record.seriesItems : null;

    if (rawCardType === 'series' && rawSeriesItems) {
      const validation = validateSeriesItems(rawSeriesItems.map((entry) => String(entry ?? '')));
      if (!validation.valid) {
        skippedCount += 1;
        continue;
      }
      drafts.push({
        draftId: createDraftId(i),
        question: rawQuestion.trim().slice(0, SCHEMA_LIMITS.questionMax),
        answer: rawAnswer.trim().slice(0, SCHEMA_LIMITS.answerMax),
        cardType: 'series',
        seriesItems: validation.items,
      });
      continue;
    }

    const parsedJsonMulti = parseMultiQuestion(rawQuestion);
    if (rawCardType === 'multi' || parsedJsonMulti.hasMultiToken) {
      const question = parsedJsonMulti.normalizedQuestion
        .trim()
        .slice(0, SCHEMA_LIMITS.questionMax);
      const recheck = parseMultiQuestion(question);
      if (!question || recheck.hasInvalidToken || !recheck.isMulti) {
        skippedCount += 1;
        continue;
      }
      const answer = rawAnswer.trim().slice(0, SCHEMA_LIMITS.answerMax);
      drafts.push({
        draftId: createDraftId(i),
        question,
        answer,
        cardType: 'multi',
        seriesItems: [],
      });
      continue;
    }

    const parsedJsonFillin = parseFillinQuestion(rawQuestion);
    if (
      rawCardType === 'fillin' ||
      parsedJsonFillin.isFillin ||
      parsedJsonFillin.hasInvalidTokens
    ) {
      const question = rawQuestion.trim().slice(0, SCHEMA_LIMITS.questionMax);
      const recheck = parseFillinQuestion(question);
      if (!question || recheck.hasInvalidTokens || !recheck.isFillin) {
        skippedCount += 1;
        continue;
      }
      const answer = rawAnswer.trim().slice(0, SCHEMA_LIMITS.answerMax);
      drafts.push({
        draftId: createDraftId(i),
        question,
        answer,
        cardType: 'fillin',
        seriesItems: [],
      });
      continue;
    }

    if (typeof record.question !== 'string' || typeof record.answer !== 'string') {
      skippedCount += 1;
      continue;
    }

    const question = rawQuestion.trim().slice(0, SCHEMA_LIMITS.questionMax);
    const answer = rawAnswer.trim().slice(0, SCHEMA_LIMITS.answerMax);
    if (!question || !answer) {
      skippedCount += 1;
      continue;
    }

    const cardType: CardType = parseYesNoQuestion(question).isYesNo ? 'yesno' : 'standard';

    drafts.push({
      draftId: createDraftId(i),
      question,
      answer,
      cardType,
      seriesItems: [],
    });
  }

  return { drafts, skippedCount };
}

/**
 * Parses an AI flashcard block using the primary `===FRONT===/===BACK===/===END===` format
 * (with or without outer 4-backtick `flashcards` code fence and surrounding chat prose),
 * and falls back to JSON (`{"flashcards":[...]}` or `[...]`) if present.
 * Allows unlimited cards and skips malformed entries while reporting `skippedCount`.
 */
export function parseBridgeResponse(rawText: string): ParsedBridgeResponse {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error(INVALID_RESPONSE_MESSAGE);
  }

  // 1. Prefer explicit `flashcards` code fence(s) if present anywhere in the pasted message.
  const fencedBlocks = extractFlashcardsFenceBlocks(trimmed);
  if (fencedBlocks.length > 0) {
    const combined = fencedBlocks.join('\n');
    const delimited = parseDelimitedFlashcardBlocks(combined, true);
    if (delimited && delimited.drafts.length > 0) {
      return delimited;
    }
    const jsonInFence = parseJsonFallbackResponse(combined);
    if (jsonInFence && jsonInFence.drafts.length > 0) {
      return jsonInFence;
    }
  }

  // 2. Try stripping an outer wrapping fence or parsing raw `===FRONT===/===BACK===/===END===`.
  const unfenced = stripWrappingCodeFence(trimmed);
  const wasWrapped = unfenced !== trimmed;
  const delimitedDirect = parseDelimitedFlashcardBlocks(unfenced, wasWrapped);
  if (delimitedDirect && delimitedDirect.drafts.length > 0) {
    return delimitedDirect;
  }

  // 3. Fallback: parse JSON `{ "flashcards": [...] }` or bare `[...]` if present.
  const jsonFallback = parseJsonFallbackResponse(trimmed);
  if (jsonFallback && jsonFallback.drafts.length > 0) {
    return jsonFallback;
  }

  throw new Error(INVALID_RESPONSE_MESSAGE);
}

/**
 * Copies text to clipboard with a textarea fallback for sandboxed iframe environments.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below when Clipboard API is blocked in an iframe.
    }
  }

  if (typeof document === 'undefined') return false;

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}
