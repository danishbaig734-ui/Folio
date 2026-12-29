import { formatCount, type Flashcard } from '../lib/flashcards';
import type { ReviewIntervals, ReviewRating } from '../lib/srs';
import type { DeckStudyMode } from '../lib/studySession';
import { StudySession } from './StudySession';

interface StudyModeProps {
  deckName: string;
  cards: Flashcard[];
  sessionMode?: DeckStudyMode;
  timezone?: string;
  reviewIntervals?: ReviewIntervals;
  isDarkMode?: boolean;
  onRateCard: (card: Flashcard, rating: ReviewRating) => Promise<void>;
  onExit: () => void;
}

export function StudyMode({
  deckName,
  cards,
  sessionMode = 'due',
  timezone,
  reviewIntervals,
  isDarkMode,
  onRateCard,
  onExit,
}: StudyModeProps) {
  const isReviewAll = sessionMode === 'all';

  return (
    <StudySession
      variant="fullscreen"
      cards={cards}
      deckName={deckName}
      timezone={timezone}
      reviewIntervals={reviewIntervals}
      isDarkMode={isDarkMode}
      badgeText={isReviewAll ? 'Review all' : undefined}
      shuffleLabel={isReviewAll ? 'Shuffle cards' : 'Shuffle due cards'}
      completionTitle={isReviewAll ? 'Review complete' : 'All caught up for today'}
      completionDescription={(reviewedCount) =>
        isReviewAll
          ? `You reviewed ${formatCount(reviewedCount, 'card')} across ${deckName}.`
          : `You reviewed ${formatCount(reviewedCount, 'card')} in ${deckName}.`
      }
      exitLabel="Back to deck"
      onRateCard={onRateCard}
      onExit={onExit}
    />
  );
}
