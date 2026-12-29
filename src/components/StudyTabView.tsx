import { useCallback, useMemo, useState } from 'react';
import { formatCount, type Flashcard, type Folder } from '../lib/flashcards';
import { buildDailyReviewQueue, type ReviewIntervals, type ReviewRating } from '../lib/srs';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';
import { SkeletonList } from './SkeletonList';
import { StudySession } from './StudySession';

interface QueuedCard {
  folderId: string;
  deckId: string;
  deckName: string;
  card: Flashcard;
  nextReviewAt?: string;
  createdAt: string;
}

interface StudyTabViewProps {
  folders: Folder[];
  timezone: string;
  reviewIntervals?: ReviewIntervals;
  isDarkMode?: boolean;
  isLoading: boolean;
  onRateCard: (
    folderId: string,
    deckId: string,
    card: Flashcard,
    rating: ReviewRating
  ) => Promise<void>;
  onGoHome: () => void;
}

export function StudyTabView({
  folders,
  timezone,
  reviewIntervals,
  isDarkMode,
  isLoading,
  onRateCard,
  onGoHome,
}: StudyTabViewProps) {
  const [mode, setMode] = useState<'today' | 'preview'>('today');
  const [previewQueue, setPreviewQueue] = useState<QueuedCard[]>([]);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [reviewedTodayCount, setReviewedTodayCount] = useState(0);

  const allItems = useMemo<QueuedCard[]>(() => {
    const items: QueuedCard[] = [];
    for (const folder of folders) {
      for (const deck of folder.decks) {
        if (!deck.cardsLoaded) continue;
        for (const card of deck.cards) {
          items.push({
            folderId: folder.id,
            deckId: deck.id,
            deckName: deck.name,
            card,
            nextReviewAt: card.nextReviewAt,
            createdAt: card.createdAt,
          });
        }
      }
    }
    return items;
  }, [folders]);

  const dailyQueue = useMemo(
    () => buildDailyReviewQueue(allItems, timezone),
    [allItems, timezone]
  );

  const { counts } = dailyQueue;
  const isPreview = mode === 'preview';

  const activeItems = isPreview ? previewQueue : dailyQueue.dueToday;
  const activeCards = useMemo(() => activeItems.map((item) => item.card), [activeItems]);

  const itemByCardId = useMemo(() => {
    const map = new Map<string, QueuedCard>();
    for (const item of activeItems) {
      map.set(item.card.id, item);
    }
    return map;
  }, [activeItems]);

  const cardDeckNames = useMemo(() => {
    const names: Record<string, string> = {};
    for (const item of activeItems) {
      names[item.card.id] = item.deckName;
    }
    return names;
  }, [activeItems]);

  const todaySessionTotal = reviewedTodayCount + counts.dueToday;

  const handleEnterPreview = () => {
    setPreviewQueue([...dailyQueue.tomorrow]);
    setPreviewIndex(0);
    setMode('preview');
  };

  const handleExitPreview = () => {
    setMode('today');
    setPreviewQueue([]);
    setPreviewIndex(0);
  };

  const handleRateFromSession = useCallback(
    async (card: Flashcard, rating: ReviewRating) => {
      const entry = itemByCardId.get(card.id);
      if (!entry) return;
      await onRateCard(entry.folderId, entry.deckId, entry.card, rating);
      if (!isPreview) {
        setReviewedTodayCount((prev) => prev + 1);
      }
    },
    [itemByCardId, isPreview, onRateCard]
  );

  if (isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonList count={3} variant="card" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Compact daily queue summary at top of Study tab */}
      <div
        aria-label="Daily review summary"
        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--md-surface-container-low)] px-4 py-3 text-[13px] font-medium tabular-nums text-[var(--md-on-surface-variant)]"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-[var(--md-on-surface)]">
            {counts.dueToday} due today
          </span>
          <span aria-hidden="true">·</span>
          <span className={counts.overdue > 0 ? 'font-semibold text-[var(--md-error)]' : ''}>
            {counts.overdue} overdue
          </span>
          <span aria-hidden="true">·</span>
          <span>{counts.tomorrow} tomorrow</span>
        </div>

        {isPreview && (
          <button
            type="button"
            onClick={handleExitPreview}
            className="inline-flex min-h-[36px] cursor-pointer items-center rounded-full px-3 text-[13px] font-semibold text-[var(--md-primary)] transition-colors hover:bg-[var(--md-primary-container)]/40"
          >
            Exit preview
          </button>
        )}
      </div>

      {/* Empty today queue states */}
      {activeCards.length === 0 ? (
        counts.tomorrow > 0 ? (
          <div className="flex flex-col items-center py-8 text-center">
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
              <Icon name="check_circle" filled size={44} />
            </span>
            <h2 className="mt-6 text-[24px] font-semibold leading-tight text-[var(--md-on-surface)]">
              You’re all set for today
            </h2>

            <div className="mt-6 w-full max-w-sm rounded-2xl bg-[var(--md-surface-container-low)] p-5 text-center">
              <p className="text-[16px] font-medium text-[var(--md-on-surface)] tabular-nums">
                {formatCount(counts.tomorrow, 'card')} due tomorrow.
              </p>
              <button
                type="button"
                onClick={handleEnterPreview}
                onPointerDown={triggerRipple}
                className="md-ripple-container mt-4 inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[15px] font-semibold text-[var(--md-on-primary)] transition-transform duration-150 active:scale-[0.98]"
              >
                <Icon name="visibility" size={20} />
                <span>Preview tomorrow’s cards</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center py-10 text-center">
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
              <Icon name="wb_sunny" filled size={42} />
            </span>
            <h2 className="mt-6 max-w-sm text-[22px] font-semibold leading-snug text-[var(--md-on-surface)]">
              You’re all set — no cards due today or tomorrow
            </h2>
            <button
              type="button"
              onClick={onGoHome}
              onPointerDown={triggerRipple}
              className="md-ripple-container mt-6 inline-flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary-container)] px-6 text-[15px] font-semibold text-[var(--md-on-primary-container)] transition-transform duration-150 active:scale-[0.98]"
            >
              <Icon name="home" filled size={20} />
              <span>Back to Home</span>
            </button>
          </div>
        )
      ) : (
        <StudySession
          variant="embedded"
          cards={activeCards}
          cardDeckNames={cardDeckNames}
          timezone={timezone}
          reviewIntervals={reviewIntervals}
          isDarkMode={isDarkMode}
          liveQueue
          activeIndex={isPreview ? previewIndex : 0}
          completedCount={isPreview ? 0 : reviewedTodayCount}
          totalCount={isPreview ? previewQueue.length : todaySessionTotal}
          readOnly={isPreview}
          badgeText={isPreview ? 'Preview · Read-only' : undefined}
          progressLabel="Daily review progress"
          onRateCard={isPreview ? undefined : handleRateFromSession}
          footerExtra={
            isPreview ? (
              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={previewIndex === 0}
                  onClick={() => setPreviewIndex((idx) => Math.max(0, idx - 1))}
                  onPointerDown={triggerRipple}
                  className="md-ripple-container inline-flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-1 rounded-full bg-[var(--md-surface-container-high)] px-4 text-[14px] font-medium text-[var(--md-on-surface)] transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Icon name="chevron_left" size={20} />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={previewIndex >= previewQueue.length - 1}
                  onClick={() =>
                    setPreviewIndex((idx) => Math.min(previewQueue.length - 1, idx + 1))
                  }
                  onPointerDown={triggerRipple}
                  className="md-ripple-container inline-flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-1 rounded-full bg-[var(--md-surface-container-high)] px-4 text-[14px] font-medium text-[var(--md-on-surface)] transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span>Next</span>
                  <Icon name="chevron_right" size={20} />
                </button>
              </div>
            ) : undefined
          }
        />
      )}
    </div>
  );
}
