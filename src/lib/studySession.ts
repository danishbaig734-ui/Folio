import type { Flashcard } from './flashcards';
import { formatNextReviewLabel, getDueCards } from './srs';

export type DeckStudyMode = 'due' | 'all';

export interface BuildDeckQueueResult {
  cards: Flashcard[];
  error?: string;
}

/**
 * Builds the card queue for a deck study session.
 * - `due`: includes only overdue and due-today cards (overdue first).
 * - `all`: includes every card in the deck regardless of review schedule.
 */
export function buildDeckStudyQueue(
  deckCards: Flashcard[],
  mode: DeckStudyMode,
  timezone: string,
  options?: {
    focusCardId?: string;
    now?: Date;
  }
): BuildDeckQueueResult {
  const focusCardId = options?.focusCardId;
  const now = options?.now ?? new Date();

  if (deckCards.length === 0) {
    return { cards: [] };
  }

  if (mode === 'all') {
    if (focusCardId) {
      const target = deckCards.find((card) => card.id === focusCardId);
      if (target) {
        return {
          cards: [target, ...deckCards.filter((card) => card.id !== focusCardId)],
        };
      }
    }
    return { cards: [...deckCards] };
  }

  const dueCards = getDueCards(deckCards, timezone, now);
  if (focusCardId) {
    const target = deckCards.find((card) => card.id === focusCardId);
    const isTargetDue = dueCards.some((card) => card.id === focusCardId);
    if (target && !isTargetDue) {
      const label = formatNextReviewLabel(target.nextReviewAt, timezone, now);
      return {
        cards: [],
        error: `This card isn't due yet (${label}).`,
      };
    }
    if (target && isTargetDue) {
      return {
        cards: [target, ...dueCards.filter((card) => card.id !== focusCardId)],
      };
    }
  }

  return { cards: dueCards };
}

export function computeSessionProgress(
  reviewedCount: number,
  remainingCount: number,
  initialTotal: number
): { currentPosition: number; progressPercent: number } {
  const safeReviewed = Math.max(0, reviewedCount);
  const safeTotal = Math.max(0, initialTotal);
  const currentPosition =
    remainingCount > 0 && safeTotal > 0 ? Math.min(safeReviewed + 1, safeTotal) : safeTotal;
  const progressPercent = safeTotal > 0 ? Math.min(100, (safeReviewed / safeTotal) * 100) : 100;

  return { currentPosition, progressPercent };
}
