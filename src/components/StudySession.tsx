import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  createShuffledFillinPool,
  evaluateFillinAttempt,
  getActiveFillinBlankIndex,
  parseFillinQuestion,
  placeFillinChip,
  returnFillinChip,
  type FillinPoolChip,
} from '../lib/fillinCard';
import { formatCount, shuffleIndices, type Flashcard } from '../lib/flashcards';
import { evaluateMultiAttempt, parseMultiQuestion } from '../lib/multiCard';
import {
  createShuffledSeriesPool,
  evaluateSeriesAttempt,
  isSeriesCard,
  placeChipInTray,
  returnChipToPool,
  type SeriesPoolChip,
} from '../lib/seriesCard';
import {
  DEFAULT_REVIEW_INTERVALS,
  getRatingOptions,
  isCardOverdue,
  type ReviewIntervals,
  type ReviewRating,
} from '../lib/srs';
import { computeSessionProgress } from '../lib/studySession';
import { parseYesNoQuestion, type YesNoAnswer } from '../lib/yesNoCard';
import { Icon } from './Icon';
import { MarkdownView } from './MarkdownView';
import { MultiChoiceBlock } from './MultiChoiceBlock';
import { triggerRipple } from './Ripple';
import { TopAppBar } from './TopAppBar';

const RICH_CONTENT_REGEX = /```(?:smiles|mermaid|tree)|@smiles\{|\$\$|^\s*\|/m;
const YESNO_FLIP_DELAY_MS = 150;

const RATING_STYLE: Record<ReviewRating, string> = {
  again: 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)]',
  hard: 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] border border-[var(--md-outline-variant)]',
  good: 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]',
  easy: 'bg-[var(--md-primary)] text-[var(--md-on-primary)]',
};

const KEY_TO_RATING: Record<string, ReviewRating> = {
  '1': 'again',
  '2': 'hard',
  '3': 'good',
  '4': 'easy',
};

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface StudySessionProps {
  cards: Flashcard[];
  deckName?: string;
  cardDeckNames?: Record<string, string>;
  timezone?: string;
  reviewIntervals?: ReviewIntervals;
  isDarkMode?: boolean;
  /** `fullscreen` is used by the Deck and Special screens; `embedded` is used inside the Study tab. */
  variant?: 'fullscreen' | 'embedded';
  /** When true, displays `cards[activeIndex]` reactively without snapshotting/removing rated cards internally. */
  liveQueue?: boolean;
  /** Optional controlled index for embedded read-only preview navigation. */
  activeIndex?: number;
  /** Optional externally tracked progress counts (used when `liveQueue` is true). */
  completedCount?: number;
  totalCount?: number;
  /** When true, hides rating controls and allows flip/check-only preview. */
  readOnly?: boolean;
  badgeText?: string;
  progressLabel?: string;
  completionTitle?: string;
  completionDescription?: (reviewedCount: number) => string;
  shuffleLabel?: string;
  exitLabel?: string;
  footerExtra?: ReactNode;
  onRateCard?: (card: Flashcard, rating: ReviewRating) => Promise<void>;
  onRated?: (card: Flashcard, rating: ReviewRating) => void;
  onExit?: () => void;
}

export function StudySession({
  cards,
  deckName = '',
  cardDeckNames,
  timezone,
  reviewIntervals = DEFAULT_REVIEW_INTERVALS,
  isDarkMode,
  variant = 'fullscreen',
  liveQueue = false,
  activeIndex = 0,
  completedCount: externalCompletedCount,
  totalCount: externalTotalCount,
  readOnly = false,
  badgeText,
  progressLabel = 'Session progress',
  completionTitle = 'All caught up for today',
  completionDescription,
  shuffleLabel = 'Shuffle cards',
  exitLabel = 'Back to deck',
  footerExtra,
  onRateCard,
  onRated,
  onExit,
}: StudySessionProps) {
  const [snapshotQueue, setSnapshotQueue] = useState<Flashcard[]>(() => [...cards]);
  const [initialTotal] = useState(() => cards.length);
  const [isFlipped, setIsFlipped] = useState(false);
  const [yesNoChoice, setYesNoChoice] = useState<YesNoAnswer | null>(null);
  const [seriesPool, setSeriesPool] = useState<SeriesPoolChip[]>([]);
  const [seriesTray, setSeriesTray] = useState<Array<SeriesPoolChip | null>>([]);
  const [seriesChecked, setSeriesChecked] = useState(false);
  const [fillinPool, setFillinPool] = useState<FillinPoolChip[]>([]);
  const [fillinSlots, setFillinSlots] = useState<Array<FillinPoolChip | null>>([]);
  const [fillinChecked, setFillinChecked] = useState(false);
  const [multiSelectedIndices, setMultiSelectedIndices] = useState<Set<number>>(() => new Set());
  const [multiChecked, setMultiChecked] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);
  const flipTimerRef = useRef<number | null>(null);

  const clearPendingFlip = useCallback(() => {
    if (flipTimerRef.current !== null) {
      window.clearTimeout(flipTimerRef.current);
      flipTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearPendingFlip();
  }, [clearPendingFlip]);

  const isFullscreen = variant === 'fullscreen';
  const ratingOptions = useMemo(() => getRatingOptions(reviewIntervals), [reviewIntervals]);
  const activeQueue = liveQueue ? cards : snapshotQueue;
  const remaining = activeQueue.length;
  const effectiveTotal = externalTotalCount ?? initialTotal;
  const reviewedCount =
    externalCompletedCount ?? Math.max(0, effectiveTotal - remaining);

  const clampedIndex =
    readOnly && activeQueue.length > 0
      ? Math.min(Math.max(0, activeIndex), activeQueue.length - 1)
      : 0;
  const activeCard = !sessionEnded && remaining > 0 ? activeQueue[clampedIndex] : null;
  const activeCardId = activeCard?.id ?? null;

  const isSeriesActive = isSeriesCard(activeCard);
  const seriesItems = activeCard?.seriesItems ?? [];
  const seriesItemsKey = isSeriesActive ? seriesItems.join('\u0000') : '';

  const parsedMulti = useMemo(
    () => parseMultiQuestion(isSeriesActive ? '' : (activeCard?.question ?? '')),
    [activeCard?.question, isSeriesActive]
  );
  const isMultiActive =
    !isSeriesActive &&
    (parsedMulti.hasMultiToken || activeCard?.cardType === 'multi');
  const multiHasBlockingError =
    isMultiActive &&
    (parsedMulti.hasInvalidToken || !parsedMulti.isMulti || !parsedMulti.activeBlock);
  const multiBlock = parsedMulti.activeBlock;
  const multiQuestionKey = isMultiActive ? (activeCard?.question ?? '') : '';

  const parsedFillin = useMemo(
    () =>
      parseFillinQuestion(isSeriesActive || isMultiActive ? '' : (activeCard?.question ?? '')),
    [activeCard?.question, isSeriesActive, isMultiActive]
  );
  const isFillinActive =
    !isSeriesActive &&
    !isMultiActive &&
    (parsedFillin.isFillin || parsedFillin.hasInvalidTokens || activeCard?.cardType === 'fillin');
  const fillinHasBlockingError = isFillinActive && (parsedFillin.hasInvalidTokens || !parsedFillin.isFillin);
  const fillinBlanks = parsedFillin.blanks;
  const fillinQuestionKey = isFillinActive ? (activeCard?.question ?? '') : '';

  const parsedYesNo = useMemo(
    () =>
      isSeriesActive || isMultiActive || isFillinActive
        ? { isYesNo: false, correctAnswer: null, displayQuestion: activeCard?.question ?? '', malformedWarning: null }
        : parseYesNoQuestion(activeCard?.question ?? ''),
    [activeCard?.question, isSeriesActive, isMultiActive, isFillinActive]
  );
  const isYesNoActive =
    !readOnly && !isSeriesActive && !isMultiActive && !isFillinActive && parsedYesNo.isYesNo;
  const displayQuestion = parsedYesNo.displayQuestion;

  const activeDeckName =
    (activeCard && cardDeckNames?.[activeCard.id]) || deckName;
  const activeOverdue =
    Boolean(activeCard && !readOnly && timezone && isCardOverdue(activeCard, timezone));
  const hasCardRichContent = Boolean(
    activeCard &&
      (RICH_CONTENT_REGEX.test(displayQuestion) ||
        RICH_CONTENT_REGEX.test(activeCard.answer))
  );

  const { currentPosition: computedPosition, progressPercent: computedPercent } =
    computeSessionProgress(reviewedCount, remaining, effectiveTotal);

  const currentPosition = readOnly && remaining > 0 ? clampedIndex + 1 : computedPosition;
  const progressPercent =
    readOnly && remaining > 0
      ? (currentPosition / remaining) * 100
      : computedPercent;

  const resetSeriesState = useCallback(
    (card: Flashcard | null) => {
      if (card && isSeriesCard(card)) {
        const items = card.seriesItems ?? [];
        setSeriesPool(createShuffledSeriesPool(items, card.id));
        setSeriesTray(items.map(() => null));
        setSeriesChecked(false);
      } else {
        setSeriesPool([]);
        setSeriesTray([]);
        setSeriesChecked(false);
      }
    },
    []
  );

  const resetFillinState = useCallback(
    (card: Flashcard | null) => {
      if (card && !isSeriesCard(card) && !parseMultiQuestion(card.question).hasMultiToken) {
        const parsed = parseFillinQuestion(card.question);
        if (parsed.isFillin) {
          setFillinPool(createShuffledFillinPool(parsed.blanks, card.id));
          setFillinSlots(parsed.blanks.map(() => null));
          setFillinChecked(false);
          return;
        }
      }
      setFillinPool([]);
      setFillinSlots([]);
      setFillinChecked(false);
    },
    []
  );

  const resetMultiState = useCallback(() => {
    setMultiSelectedIndices(new Set());
    setMultiChecked(false);
  }, []);

  // Reset flip, Yes/No, Series, Multi-choice, Fill-in state, and transient error whenever the visible card changes.
  useEffect(() => {
    clearPendingFlip();
    setIsFlipped(false);
    setYesNoChoice(null);
    setRateError(null);
    resetSeriesState(activeCard);
    resetFillinState(activeCard);
    resetMultiState();
  }, [
    activeCardId,
    seriesItemsKey,
    multiQuestionKey,
    fillinQuestionKey,
    readOnly,
    clearPendingFlip,
    resetSeriesState,
    resetFillinState,
    resetMultiState,
  ]);

  const handleShuffle = useCallback(() => {
    if (liveQueue) return;
    clearPendingFlip();
    let nextTopCard: Flashcard | null = null;
    setSnapshotQueue((prev) => {
      if (prev.length <= 1) {
        nextTopCard = prev[0] ?? null;
        return prev;
      }
      const order = shuffleIndices(prev.length);
      const next = order.map((idx) => prev[idx]);
      nextTopCard = next[0] ?? null;
      return next;
    });
    setIsFlipped(false);
    setYesNoChoice(null);
    setRateError(null);
    resetSeriesState(nextTopCard);
    resetFillinState(nextTopCard);
    resetMultiState();
  }, [liveQueue, clearPendingFlip, resetSeriesState, resetFillinState, resetMultiState]);

  const handleEndSession = useCallback(() => {
    clearPendingFlip();
    setSessionEnded(true);
    setRateError(null);
  }, [clearPendingFlip]);

  const canManualFlip = Boolean(
    activeCard &&
      !isSeriesActive &&
      !isMultiActive &&
      !isFillinActive &&
      (!isYesNoActive || yesNoChoice !== null)
  );

  const handleFlip = useCallback(() => {
    if (isSaving || !activeCard || isSeriesActive || isMultiActive || isFillinActive) return;
    if (isYesNoActive && yesNoChoice === null) return;
    setIsFlipped((prev) => !prev);
  }, [isSaving, activeCard, isSeriesActive, isMultiActive, isFillinActive, isYesNoActive, yesNoChoice]);

  const handleSelectYesNo = useCallback(
    (choice: YesNoAnswer) => {
      if (!isYesNoActive || yesNoChoice !== null || isSaving || !activeCard) return;
      clearPendingFlip();
      setYesNoChoice(choice);
      if (prefersReducedMotion()) {
        setIsFlipped(true);
      } else {
        flipTimerRef.current = window.setTimeout(() => {
          flipTimerRef.current = null;
          setIsFlipped(true);
        }, YESNO_FLIP_DELAY_MS);
      }
    },
    [isYesNoActive, yesNoChoice, isSaving, activeCard, clearPendingFlip]
  );

  const handleSeriesPickFromPool = useCallback(
    (chipId: string) => {
      if (!isSeriesActive || seriesChecked || isSaving) return;
      const next = placeChipInTray(seriesTray, seriesPool, chipId);
      setSeriesTray(next.tray);
      setSeriesPool(next.pool);
    },
    [isSeriesActive, seriesChecked, isSaving, seriesTray, seriesPool]
  );

  const handleSeriesReturnFromTray = useCallback(
    (slotIndex: number) => {
      if (!isSeriesActive || seriesChecked || isSaving) return;
      const next = returnChipToPool(seriesTray, seriesPool, slotIndex);
      setSeriesTray(next.tray);
      setSeriesPool(next.pool);
    },
    [isSeriesActive, seriesChecked, isSaving, seriesTray, seriesPool]
  );

  const handleSeriesClear = useCallback(() => {
    if (!isSeriesActive || seriesChecked || isSaving) return;
    const placedChips = seriesTray.filter((c): c is SeriesPoolChip => c !== null);
    if (placedChips.length === 0) return;
    setSeriesTray(seriesItems.map(() => null));
    setSeriesPool((prev) => [...prev, ...placedChips]);
  }, [isSeriesActive, seriesChecked, isSaving, seriesTray, seriesItems]);

  const handleSeriesCheck = useCallback(() => {
    if (!isSeriesActive || seriesChecked || seriesPool.length > 0 || isSaving) return;
    setSeriesChecked(true);
  }, [isSeriesActive, seriesChecked, seriesPool.length, isSaving]);

  const seriesEvaluation = useMemo(
    () => (isSeriesActive ? evaluateSeriesAttempt(seriesTray, seriesItems) : null),
    [isSeriesActive, seriesTray, seriesItems]
  );

  const handleFillinPickFromPool = useCallback(
    (chipId: string) => {
      if (!isFillinActive || fillinChecked || fillinHasBlockingError || isSaving) return;
      const next = placeFillinChip(fillinSlots, fillinPool, chipId);
      setFillinSlots(next.slots);
      setFillinPool(next.pool);
    },
    [isFillinActive, fillinChecked, fillinHasBlockingError, isSaving, fillinSlots, fillinPool]
  );

  const handleFillinReturnFromSlot = useCallback(
    (slotIndex: number) => {
      if (!isFillinActive || fillinChecked || fillinHasBlockingError || isSaving) return;
      const next = returnFillinChip(fillinSlots, fillinPool, slotIndex);
      setFillinSlots(next.slots);
      setFillinPool(next.pool);
    },
    [isFillinActive, fillinChecked, fillinHasBlockingError, isSaving, fillinSlots, fillinPool]
  );

  const handleFillinClear = useCallback(() => {
    if (!isFillinActive || fillinChecked || isSaving) return;
    const placedChips = fillinSlots.filter((c): c is FillinPoolChip => c !== null);
    if (placedChips.length === 0) return;
    setFillinSlots(fillinBlanks.map(() => null));
    setFillinPool((prev) => [...prev, ...placedChips]);
  }, [isFillinActive, fillinChecked, isSaving, fillinSlots, fillinBlanks]);

  const activeFillinBlankIndex = getActiveFillinBlankIndex(fillinSlots);
  const allFillinSlotsFilled =
    fillinBlanks.length > 0 &&
    fillinSlots.length === fillinBlanks.length &&
    activeFillinBlankIndex === -1;

  const handleFillinCheck = useCallback(() => {
    if (
      !isFillinActive ||
      fillinChecked ||
      fillinHasBlockingError ||
      !allFillinSlotsFilled ||
      isSaving
    ) {
      return;
    }
    setFillinChecked(true);
  }, [isFillinActive, fillinChecked, fillinHasBlockingError, allFillinSlotsFilled, isSaving]);

  const fillinEvaluation = useMemo(
    () => (isFillinActive && fillinBlanks.length > 0 ? evaluateFillinAttempt(fillinSlots, fillinBlanks) : null),
    [isFillinActive, fillinSlots, fillinBlanks]
  );

  const handleMultiToggleOption = useCallback(
    (index: number) => {
      if (!isMultiActive || multiChecked || multiHasBlockingError || isSaving) return;
      setMultiSelectedIndices((prev) => {
        const next = new Set(prev);
        if (next.has(index)) {
          next.delete(index);
        } else {
          next.add(index);
        }
        return next;
      });
    },
    [isMultiActive, multiChecked, multiHasBlockingError, isSaving]
  );

  const handleMultiClear = useCallback(() => {
    if (!isMultiActive || multiChecked || isSaving) return;
    setMultiSelectedIndices(new Set());
  }, [isMultiActive, multiChecked, isSaving]);

  const handleMultiCheck = useCallback(() => {
    if (
      !isMultiActive ||
      multiChecked ||
      multiHasBlockingError ||
      multiSelectedIndices.size === 0 ||
      isSaving
    ) {
      return;
    }
    setMultiChecked(true);
  }, [
    isMultiActive,
    multiChecked,
    multiHasBlockingError,
    multiSelectedIndices.size,
    isSaving,
  ]);

  const multiEvaluation = useMemo(
    () =>
      isMultiActive && multiBlock
        ? evaluateMultiAttempt(multiBlock.elements, multiBlock.correct, multiSelectedIndices)
        : null,
    [isMultiActive, multiBlock, multiSelectedIndices]
  );

  const canRateCurrentCard = Boolean(
    !readOnly &&
      activeCard &&
      !isSaving &&
      onRateCard &&
      (isSeriesActive
        ? seriesChecked
        : isMultiActive
          ? multiChecked && !multiHasBlockingError
          : isFillinActive
            ? fillinChecked && !fillinHasBlockingError
            : isFlipped)
  );

  const handleRate = useCallback(
    async (rating: ReviewRating) => {
      if (!canRateCurrentCard || !activeCard || !onRateCard) return;
      setIsSaving(true);
      setRateError(null);
      try {
        await onRateCard(activeCard, rating);
        clearPendingFlip();
        setIsFlipped(false);
        setYesNoChoice(null);
        setSeriesChecked(false);
        setFillinChecked(false);
        setMultiChecked(false);
        setMultiSelectedIndices(new Set());
        if (!liveQueue) {
          setSnapshotQueue((prev) => prev.filter((item) => item.id !== activeCard.id));
        }
        onRated?.(activeCard, rating);
      } catch (error) {
        setRateError(
          error instanceof Error ? error.message : 'Could not save your review. Please try again.'
        );
      } finally {
        setIsSaving(false);
      }
    },
    [canRateCurrentCard, activeCard, onRateCard, liveQueue, onRated, clearPendingFlip]
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (document.body.dataset.diagramModalOpen === 'true') return;
      if (isFullscreen && onExit && event.key === 'Escape') {
        event.preventDefault();
        onExit();
        return;
      }
      if (!activeCard) return;

      if (isSeriesActive) {
        if (!seriesChecked && seriesPool.length === 0 && event.key === 'Enter') {
          event.preventDefault();
          handleSeriesCheck();
          return;
        }
        if (seriesChecked && !readOnly && !isSaving) {
          const mapped = KEY_TO_RATING[event.key];
          if (mapped) {
            event.preventDefault();
            void handleRate(mapped);
          }
        }
        return;
      }

      if (isMultiActive) {
        if (
          !multiChecked &&
          !multiHasBlockingError &&
          multiSelectedIndices.size > 0 &&
          event.key === 'Enter'
        ) {
          event.preventDefault();
          handleMultiCheck();
          return;
        }
        if (multiChecked && !multiHasBlockingError && !readOnly && !isSaving) {
          const mapped = KEY_TO_RATING[event.key];
          if (mapped) {
            event.preventDefault();
            void handleRate(mapped);
          }
        }
        return;
      }

      if (isFillinActive) {
        if (!fillinChecked && !fillinHasBlockingError && allFillinSlotsFilled && event.key === 'Enter') {
          event.preventDefault();
          handleFillinCheck();
          return;
        }
        if (fillinChecked && !fillinHasBlockingError && !readOnly && !isSaving) {
          const mapped = KEY_TO_RATING[event.key];
          if (mapped) {
            event.preventDefault();
            void handleRate(mapped);
          }
        }
        return;
      }

      if (isYesNoActive && yesNoChoice === null) {
        if (event.key === 'y' || event.key === 'Y') {
          event.preventDefault();
          handleSelectYesNo('yes');
          return;
        }
        if (event.key === 'n' || event.key === 'N') {
          event.preventDefault();
          handleSelectYesNo('no');
          return;
        }
        return;
      }

      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        handleFlip();
        return;
      }

      if (!readOnly && isFlipped && !isSaving) {
        const mapped = KEY_TO_RATING[event.key];
        if (mapped) {
          event.preventDefault();
          void handleRate(mapped);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isFullscreen,
    onExit,
    activeCard,
    isSeriesActive,
    seriesChecked,
    seriesPool.length,
    isMultiActive,
    multiChecked,
    multiHasBlockingError,
    multiSelectedIndices.size,
    isFillinActive,
    fillinChecked,
    fillinHasBlockingError,
    allFillinSlotsFilled,
    isYesNoActive,
    yesNoChoice,
    readOnly,
    isFlipped,
    isSaving,
    handleSeriesCheck,
    handleMultiCheck,
    handleFillinCheck,
    handleSelectYesNo,
    handleFlip,
    handleRate,
  ]);

  const placedTrayCount = seriesTray.filter((c) => c !== null).length;

  const seriesSurface =
    activeCard && isSeriesActive ? (
      <div
        key={`${readOnly ? 'preview' : 'study'}-series-${activeCard.id}`}
        role="region"
        aria-label="Ordered series flashcard"
        className={`md-elev-1 animate-md-fade flex w-full flex-col overflow-y-auto rounded-[24px] bg-[var(--md-surface-container-low)] p-4 sm:p-6 ${
          isFullscreen
            ? 'min-h-0 flex-1'
            : 'max-h-[min(64dvh,540px)] min-h-[320px]'
        }`}
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <div className="space-y-4">
          {/* Prompt / Title */}
          <div className="space-y-1">
            <span className="inline-block text-[11px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
              Series · Arrange {seriesItems.length} items
            </span>
            {activeCard.question.trim() ? (
              <div className="min-w-0 font-medium text-[var(--md-on-surface)] break-words">
                <MarkdownView
                  content={activeCard.question}
                  theme={isDarkMode ? 'dark' : 'light'}
                  surface="default"
                  className="text-left text-[18px] sm:text-[20px]"
                />
              </div>
            ) : (
              <p className="text-[16px] font-medium text-[var(--md-on-surface)]">
                Place the items in exact order from 1 to {seriesItems.length}.
              </p>
            )}
          </div>

          {/* Answer Tray (Slots 1..N) */}
          <div className="space-y-2 rounded-2xl bg-[var(--md-surface-container)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--md-on-surface-variant)]">
                Your order
              </span>
              <span className="text-[12px] font-medium tabular-nums text-[var(--md-on-surface-variant)]">
                {placedTrayCount} / {seriesItems.length}
              </span>
            </div>

            <div
              role="list"
              aria-label="Answer tray slots"
              className="flex flex-wrap gap-2"
            >
              {seriesTray.map((chip, slotIndex) => {
                const slotEval = seriesEvaluation?.slots[slotIndex];
                const isSlotCorrect = seriesChecked && Boolean(slotEval?.isCorrect);
                const isSlotWrong = seriesChecked && !slotEval?.isCorrect;

                if (!chip) {
                  return (
                    <div
                      key={`slot-empty-${slotIndex}`}
                      role="listitem"
                      aria-label={`Slot ${slotIndex + 1}, empty`}
                      className="inline-flex min-h-[48px] min-w-[78px] items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--md-outline-variant)] bg-[var(--md-surface-container-low)] px-3 py-2 text-[13px] font-medium text-[var(--md-on-surface-variant)]"
                    >
                      <span className="text-[12px] font-bold tabular-nums opacity-75">
                        {slotIndex + 1}
                      </span>
                      <span className="opacity-50">·</span>
                    </div>
                  );
                }

                const toneClass = isSlotCorrect
                  ? 'border-[var(--md-success)] bg-[var(--md-success-container)] text-[var(--md-on-success-container)]'
                  : isSlotWrong
                    ? 'border-[var(--md-error)] bg-[var(--md-error-container)] text-[var(--md-on-error-container)]'
                    : 'border-[var(--md-primary)]/40 bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] hover:opacity-95';

                return (
                  <button
                    key={`slot-filled-${slotIndex}-${chip.id}`}
                    type="button"
                    role="listitem"
                    disabled={seriesChecked || isSaving}
                    onClick={() => handleSeriesReturnFromTray(slotIndex)}
                    onPointerDown={!seriesChecked ? triggerRipple : undefined}
                    aria-label={
                      seriesChecked
                        ? `Slot ${slotIndex + 1}: ${chip.text}. ${isSlotCorrect ? 'Correct' : 'Incorrect'}`
                        : `Slot ${slotIndex + 1}: ${chip.text}. Tap to return to pool.`
                    }
                    className={`md-ripple-container inline-flex min-h-[48px] max-w-full items-center gap-1.5 rounded-xl border px-3 py-2 text-left text-[14px] font-semibold transition-transform ${
                      seriesChecked ? 'cursor-default' : 'cursor-pointer active:scale-[0.97]'
                    } ${toneClass}`}
                  >
                    <span className="shrink-0 text-[12px] font-bold tabular-nums opacity-85">
                      {slotIndex + 1}.
                    </span>
                    <MarkdownView
                      content={chip.text}
                      theme={isDarkMode === undefined ? undefined : isDarkMode ? 'dark' : 'light'}
                      surface={seriesChecked ? 'default' : 'primary-container'}
                      interactiveEmbeds={false}
                      inline
                      compact
                      className="min-w-0 text-[14px] font-semibold"
                    />
                    {seriesChecked && (
                      <Icon
                        name={isSlotCorrect ? 'check_circle' : 'cancel'}
                        filled
                        size={17}
                        className="shrink-0"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Shuffled Chip Pool (hidden once checked & empty, or show subtle status) */}
          {!seriesChecked && (
            <div className="space-y-2">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--md-on-surface-variant)]">
                Tap items to place in order
              </span>
              {seriesPool.length === 0 ? (
                <p className="rounded-xl bg-[var(--md-surface-container)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--md-primary)]">
                  All items placed — tap Check to verify your sequence.
                </p>
              ) : (
                <div
                  role="group"
                  aria-label="Available items to order"
                  className="flex flex-wrap gap-2"
                >
                  {seriesPool.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleSeriesPickFromPool(chip.id)}
                      onPointerDown={triggerRipple}
                      aria-label={`Place ${chip.text}`}
                      className="md-ripple-container inline-flex min-h-[48px] max-w-full cursor-pointer items-center rounded-xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-high)] px-3.5 py-2 text-left text-[14px] font-semibold text-[var(--md-on-surface)] transition-transform hover:border-[var(--md-primary)]/60 hover:bg-[var(--md-surface-container-highest)] active:scale-[0.97]"
                    >
                      <MarkdownView
                        content={chip.text}
                        theme={isDarkMode === undefined ? undefined : isDarkMode ? 'dark' : 'light'}
                        surface="default"
                        interactiveEmbeds={false}
                        inline
                        compact
                        className="min-w-0 text-[14px] font-semibold"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Post-Check Evaluation, Correct Sequence & Optional Explanation */}
          {seriesChecked && seriesEvaluation && (
            <div className="animate-md-fade space-y-3">
              <div
                role="status"
                className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-[14px] font-semibold ${
                  seriesEvaluation.allCorrect
                    ? 'bg-[var(--md-success-container)] text-[var(--md-on-success-container)]'
                    : 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)]'
                }`}
              >
                <Icon
                  name={seriesEvaluation.allCorrect ? 'check_circle' : 'info'}
                  filled
                  size={20}
                />
                <span className="tabular-nums">
                  {seriesEvaluation.allCorrect
                    ? 'Exact sequence!'
                    : `${seriesEvaluation.correctCount} of ${seriesEvaluation.totalCount} in exact position`}
                </span>
              </div>

              <div className="space-y-2 rounded-2xl bg-[var(--md-surface-container)] p-3.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                  Correct arrangement
                </span>
                <ol className="flex flex-wrap gap-2">
                  {seriesItems.map((item, idx) => (
                    <li
                      key={`correct-${idx}-${item}`}
                      className="inline-flex min-h-[40px] max-w-full items-center gap-1.5 rounded-xl border border-[var(--md-outline-variant)]/70 bg-[var(--md-surface-container-low)] px-3 py-1.5 text-[13px] font-medium text-[var(--md-on-surface)]"
                    >
                      <span className="shrink-0 text-[12px] font-bold tabular-nums text-[var(--md-primary)]">
                        {idx + 1}.
                      </span>
                      <MarkdownView
                        content={item}
                        theme={isDarkMode === undefined ? undefined : isDarkMode ? 'dark' : 'light'}
                        surface="default"
                        interactiveEmbeds={false}
                        inline
                        compact
                        className="min-w-0 text-[13px] font-medium"
                      />
                    </li>
                  ))}
                </ol>
              </div>

              {activeCard.answer.trim() && (
                <div className="space-y-1.5 rounded-2xl bg-[var(--md-primary-container)] p-4 text-[var(--md-on-primary-container)]">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider opacity-80">
                    Explanation
                  </span>
                  <MarkdownView
                    content={activeCard.answer}
                    theme={isDarkMode ? 'dark' : 'light'}
                    surface="primary-container"
                    className="text-left text-[15px] sm:text-[17px]"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    ) : null;

  const renderFillinSlot = useCallback(
    (blankIndex: number) => {
      const chip = fillinSlots[blankIndex] ?? null;
      const slotEval = fillinEvaluation?.slots[blankIndex];
      const isSlotCorrect = fillinChecked && Boolean(slotEval?.isCorrect);
      const isSlotWrong = fillinChecked && !slotEval?.isCorrect;
      const isActive = !fillinChecked && !fillinHasBlockingError && activeFillinBlankIndex === blankIndex;

      if (!chip) {
        return (
          <span
            data-fillin-slot={blankIndex}
            data-fillin-active={isActive ? 'true' : 'false'}
            aria-label={`Blank ${blankIndex + 1}, empty${isActive ? ', active' : ''}`}
            className={`mx-1 my-1 inline-flex min-h-[48px] min-w-[84px] max-w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 align-middle text-[14px] font-semibold transition-colors ${
              isActive
                ? 'border-2 border-[var(--md-primary)] bg-[var(--md-primary-container)]/45 text-[var(--md-primary)] ring-2 ring-[var(--md-primary)]/20'
                : 'border-dashed border-[var(--md-outline-variant)] bg-[var(--md-surface-container)] text-[var(--md-on-surface-variant)]'
            }`}
          >
            <span className="text-[12px] font-bold tabular-nums opacity-85">
              {blankIndex + 1}
            </span>
            <span className="opacity-55">___</span>
          </span>
        );
      }

      const toneClass = isSlotCorrect
        ? 'border-[var(--md-success)] bg-[var(--md-success-container)] text-[var(--md-on-success-container)]'
        : isSlotWrong
          ? 'border-[var(--md-error)] bg-[var(--md-error-container)] text-[var(--md-on-error-container)]'
          : 'border-[var(--md-primary)]/50 bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] hover:opacity-95';

      return (
        <button
          type="button"
          data-fillin-slot={blankIndex}
          disabled={fillinChecked || fillinHasBlockingError || isSaving}
          onClick={() => handleFillinReturnFromSlot(blankIndex)}
          onPointerDown={!fillinChecked ? triggerRipple : undefined}
          aria-label={
            fillinChecked
              ? `Blank ${blankIndex + 1}: ${chip.text}. ${isSlotCorrect ? 'Correct' : 'Incorrect'}`
              : `Blank ${blankIndex + 1}: ${chip.text}. Tap to return to pool.`
          }
          className={`md-ripple-container mx-1 my-1 inline-flex min-h-[48px] max-w-full items-center gap-1.5 rounded-xl border px-3 py-1.5 align-middle text-left text-[15px] font-semibold transition-transform ${
            fillinChecked ? 'cursor-default' : 'cursor-pointer active:scale-[0.97]'
          } ${toneClass}`}
        >
          <span className="shrink-0 text-[12px] font-bold tabular-nums opacity-85">
            {blankIndex + 1}.
          </span>
          <MarkdownView
            content={chip.text}
            theme={isDarkMode === undefined ? undefined : isDarkMode ? 'dark' : 'light'}
            surface={fillinChecked ? 'default' : 'primary-container'}
            interactiveEmbeds={false}
            inline
            compact
            className="min-w-0 text-[15px] font-semibold"
          />
          {fillinChecked && (
            <Icon
              name={isSlotCorrect ? 'check_circle' : 'cancel'}
              filled
              size={18}
              className="shrink-0"
            />
          )}
        </button>
      );
    },
    [
      fillinSlots,
      fillinEvaluation,
      fillinChecked,
      fillinHasBlockingError,
      activeFillinBlankIndex,
      isSaving,
      handleFillinReturnFromSlot,
      isDarkMode,
    ]
  );

  const placedFillinCount = fillinSlots.filter((c) => c !== null).length;

  const fillinSurface =
    activeCard && isFillinActive ? (
      <div
        key={`${readOnly ? 'preview' : 'study'}-fillin-${activeCard.id}`}
        role="region"
        aria-label="Fill in the blanks flashcard"
        className={`md-elev-1 animate-md-fade flex w-full flex-col overflow-y-auto rounded-[24px] bg-[var(--md-surface-container-low)] p-4 sm:p-6 ${
          isFullscreen
            ? 'min-h-0 flex-1'
            : 'max-h-[min(64dvh,540px)] min-h-[320px]'
        }`}
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-block text-[11px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
              {fillinBlanks.length > 0
                ? `Fill-in-the-blanks · ${formatCount(fillinBlanks.length, 'blank')}`
                : 'Fill-in-the-blanks'}
            </span>
            {fillinBlanks.length > 0 && (
              <span className="text-[12px] font-medium tabular-nums text-[var(--md-on-surface-variant)]">
                {placedFillinCount} / {fillinBlanks.length} filled
              </span>
            )}
          </div>

          {fillinHasBlockingError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-[var(--md-error)]/40 bg-[var(--md-error-container)] px-4 py-3 text-[13px] font-medium text-[var(--md-on-error-container)]"
            >
              <Icon name="warning" filled size={18} className="mt-0.5 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Invalid fill-in syntax — grading is disabled until fixed in the card editor.
                </p>
                {parsedFillin.malformedWarning && (
                  <p className="opacity-90">{parsedFillin.malformedWarning}</p>
                )}
              </div>
            </div>
          )}

          <div className="min-w-0 font-medium text-[var(--md-on-surface)] break-words">
            <MarkdownView
              content={parsedFillin.displayMarkdown}
              theme={isDarkMode ? 'dark' : 'light'}
              surface="default"
              className="text-left text-[17px] leading-relaxed sm:text-[19px]"
              renderFillinSlot={renderFillinSlot}
            />
          </div>

          {/* Shared Element Pool */}
          {!fillinChecked && !fillinHasBlockingError && fillinBlanks.length > 0 && (
            <div className="space-y-2 rounded-2xl bg-[var(--md-surface-container)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--md-on-surface-variant)]">
                  Element pool · Tap to fill{' '}
                  {activeFillinBlankIndex >= 0 ? `blank ${activeFillinBlankIndex + 1}` : ''}
                </span>
                <span className="text-[11px] font-medium text-[var(--md-on-surface-variant)]">
                  Tap filled slot to undo
                </span>
              </div>

              {fillinPool.length === 0 ? (
                <p className="rounded-xl bg-[var(--md-surface-container-low)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--md-primary)]">
                  All chips placed — tap Check to verify your answers.
                </p>
              ) : (
                <div
                  role="group"
                  aria-label="Shared element pool"
                  className="flex max-h-[200px] flex-wrap gap-2 overflow-y-auto overscroll-contain pr-0.5"
                  style={{ WebkitOverflowScrolling: 'touch' }}
                >
                  {fillinPool.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      disabled={isSaving || activeFillinBlankIndex === -1}
                      onClick={() => handleFillinPickFromPool(chip.id)}
                      onPointerDown={activeFillinBlankIndex !== -1 ? triggerRipple : undefined}
                      aria-label={`Place ${chip.text}`}
                      className="md-ripple-container inline-flex min-h-[48px] max-w-full cursor-pointer items-center rounded-xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-high)] px-3.5 py-2 text-left text-[14px] font-semibold text-[var(--md-on-surface)] transition-transform hover:border-[var(--md-primary)]/60 hover:bg-[var(--md-surface-container-highest)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <MarkdownView
                        content={chip.text}
                        theme={isDarkMode === undefined ? undefined : isDarkMode ? 'dark' : 'light'}
                        surface="default"
                        interactiveEmbeds={false}
                        inline
                        compact
                        className="min-w-0 text-[14px] font-semibold"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Post-Check Evaluation, Correct Configuration & Optional Explanation */}
          {fillinChecked && fillinEvaluation && (
            <div className="animate-md-fade space-y-3">
              <div
                role="status"
                className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-[14px] font-semibold ${
                  fillinEvaluation.allCorrect
                    ? 'bg-[var(--md-success-container)] text-[var(--md-on-success-container)]'
                    : 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)]'
                }`}
              >
                <Icon
                  name={fillinEvaluation.allCorrect ? 'check_circle' : 'info'}
                  filled
                  size={20}
                />
                <span className="tabular-nums">
                  {fillinEvaluation.allCorrect
                    ? 'All blanks correct!'
                    : `${fillinEvaluation.correctCount} of ${fillinEvaluation.totalCount} blanks correct`}
                </span>
              </div>

              <div className="space-y-2 rounded-2xl bg-[var(--md-surface-container)] p-3.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                  Correct answers
                </span>
                <ol className="flex flex-wrap gap-2">
                  {fillinBlanks.map((blank, idx) => (
                    <li
                      key={`fillin-correct-${idx}`}
                      className="inline-flex min-h-[40px] max-w-full items-center gap-1.5 rounded-xl border border-[var(--md-outline-variant)]/70 bg-[var(--md-surface-container-low)] px-3 py-1.5 text-[13px] font-medium text-[var(--md-on-surface)]"
                    >
                      <span className="shrink-0 text-[12px] font-bold tabular-nums text-[var(--md-primary)]">
                        {idx + 1}.
                      </span>
                      <MarkdownView
                        content={blank.answer}
                        theme={isDarkMode === undefined ? undefined : isDarkMode ? 'dark' : 'light'}
                        surface="default"
                        interactiveEmbeds={false}
                        inline
                        compact
                        className="min-w-0 text-[13px] font-medium"
                      />
                    </li>
                  ))}
                </ol>
              </div>

              {activeCard.answer.trim() && (
                <div className="space-y-1.5 rounded-2xl bg-[var(--md-primary-container)] p-4 text-[var(--md-on-primary-container)]">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider opacity-80">
                    Explanation
                  </span>
                  <MarkdownView
                    content={activeCard.answer}
                    theme={isDarkMode ? 'dark' : 'light'}
                    surface="primary-container"
                    className="text-left text-[15px] sm:text-[17px]"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    ) : null;

  const renderMultiBlock = useCallback(
    () => {
      if (!multiBlock) return null;
      return (
        <MultiChoiceBlock
          elements={multiBlock.elements}
          selectedIndices={multiSelectedIndices}
          checked={multiChecked}
          disabled={multiHasBlockingError || isSaving}
          evaluation={multiChecked ? multiEvaluation?.options ?? null : null}
          onToggleOption={handleMultiToggleOption}
        />
      );
    },
    [
      multiBlock,
      multiSelectedIndices,
      multiChecked,
      multiHasBlockingError,
      isSaving,
      multiEvaluation,
      handleMultiToggleOption,
    ]
  );

  const multiSurface =
    activeCard && isMultiActive ? (
      <div
        key={`${readOnly ? 'preview' : 'study'}-multi-${activeCard.id}`}
        role="region"
        aria-label="Multiple choice flashcard"
        className={`md-elev-1 animate-md-fade flex w-full flex-col overflow-y-auto rounded-[24px] bg-[var(--md-surface-container-low)] p-4 sm:p-6 ${
          isFullscreen
            ? 'min-h-0 flex-1'
            : 'max-h-[min(64dvh,540px)] min-h-[320px]'
        }`}
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-block text-[11px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
              {multiBlock
                ? `Multiple choice · ${formatCount(multiBlock.elements.length, 'option')} · ${multiBlock.correct.length} correct`
                : 'Multiple choice'}
            </span>
            {multiBlock && !multiHasBlockingError && (
              <span className="text-[12px] font-medium tabular-nums text-[var(--md-on-surface-variant)]">
                {multiSelectedIndices.size} selected
              </span>
            )}
          </div>

          {multiHasBlockingError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-[var(--md-error)]/40 bg-[var(--md-error-container)] px-4 py-3 text-[13px] font-medium text-[var(--md-on-error-container)]"
            >
              <Icon name="warning" filled size={18} className="mt-0.5 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Invalid multi-choice syntax — grading is disabled until fixed in the card editor.
                </p>
                {parsedMulti.errors.map((err, idx) => (
                  <p key={`multi-err-${idx}`} className="opacity-90">
                    {err.message}
                  </p>
                ))}
              </div>
            </div>
          )}

          {!multiHasBlockingError && parsedMulti.warnings.length > 0 && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/12 px-3.5 py-2.5 text-[12px] font-medium text-amber-950 dark:text-amber-100"
            >
              <Icon name="warning" size={16} className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-300" />
              <div className="space-y-0.5">
                {parsedMulti.warnings.map((warn, idx) => (
                  <p key={`multi-warn-${idx}`}>{warn}</p>
                ))}
              </div>
            </div>
          )}

          {!multiHasBlockingError && parsedMulti.hasAllOptionsCorrect && !multiChecked && (
            <p className="text-[12px] font-medium text-[var(--md-on-surface-variant)]">
              Select all that apply — all options are correct.
            </p>
          )}

          <div className="min-w-0 font-medium text-[var(--md-on-surface)] break-words">
            <MarkdownView
              content={parsedMulti.displayMarkdown}
              theme={isDarkMode ? 'dark' : 'light'}
              surface="default"
              className="text-left text-[17px] leading-relaxed sm:text-[19px]"
              renderMultiBlock={renderMultiBlock}
            />
          </div>

          {multiChecked && multiEvaluation && (
            <div className="animate-md-fade space-y-3">
              <div
                role="status"
                className={`flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[14px] font-semibold ${
                  multiEvaluation.allCorrect
                    ? 'bg-[var(--md-success-container)] text-[var(--md-on-success-container)]'
                    : 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)]'
                }`}
              >
                <Icon
                  name={multiEvaluation.allCorrect ? 'check_circle' : 'cancel'}
                  filled
                  size={20}
                  className="mt-0.5 shrink-0"
                />
                <div className="min-w-0 space-y-0.5">
                  <p>{multiEvaluation.allCorrect ? 'Correct' : 'Incorrect'}</p>
                  {!multiEvaluation.allCorrect && (
                    <div className="space-y-0.5 text-[13px] font-normal opacity-95">
                      {multiEvaluation.missedLabels.length > 0 && (
                        <p className="break-words">
                          Missed: {multiEvaluation.missedLabels.join(', ')}
                        </p>
                      )}
                      {multiEvaluation.wrongPicks.length > 0 && (
                        <p className="break-words">
                          Wrong picks: {multiEvaluation.wrongPicks.join(', ')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {activeCard.answer.trim() && (
                <div className="space-y-1.5 rounded-2xl bg-[var(--md-primary-container)] p-4 text-[var(--md-on-primary-container)]">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider opacity-80">
                    Explanation
                  </span>
                  <MarkdownView
                    content={activeCard.answer}
                    theme={isDarkMode ? 'dark' : 'light'}
                    surface="primary-container"
                    className="text-left text-[15px] sm:text-[17px]"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    ) : null;

  const cardSurface = activeCard ? (
    isSeriesActive ? (
      seriesSurface
    ) : isMultiActive ? (
      multiSurface
    ) : isFillinActive ? (
      fillinSurface
    ) : (
      <div
        key={`${readOnly ? 'preview' : 'study'}-${activeCard.id}`}
        onClick={canManualFlip ? handleFlip : undefined}
        role={canManualFlip ? 'button' : 'region'}
        tabIndex={canManualFlip ? 0 : undefined}
        aria-label={
          canManualFlip
            ? isFlipped
              ? 'Showing answer. Tap to flip back to question.'
              : 'Showing question. Tap to flip to answer.'
            : 'Yes or No flashcard question'
        }
        onKeyDown={
          canManualFlip
            ? (event) => {
                if (document.body.dataset.diagramModalOpen === 'true') return;
                if (event.key === ' ' || event.key === 'Enter') {
                  event.preventDefault();
                  event.stopPropagation();
                  handleFlip();
                }
              }
            : undefined
        }
        className={`perspective-1200 animate-md-fade w-full select-none outline-none ${
          canManualFlip ? 'cursor-pointer' : 'cursor-default'
        } ${isFullscreen ? 'min-h-0 flex-1' : ''}`}
      >
        <div
          className={`preserve-3d flip-transition relative w-full ${
            isFullscreen
              ? 'h-full'
              : hasCardRichContent
                ? 'h-[min(56dvh,460px)] min-h-[340px]'
                : 'h-[min(44dvh,360px)] min-h-[260px]'
          } ${isFlipped ? 'rotate-y-180' : ''}`}
        >
          {/* Front / Question */}
          <div
            aria-hidden={isFlipped}
            className={`md-elev-1 backface-hidden absolute inset-0 flex flex-col overflow-y-auto rounded-[24px] bg-[var(--md-surface-container-low)] p-5 sm:p-8 ${
              isFlipped ? 'pointer-events-none' : ''
            }`}
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            <div
              className={`my-auto w-full min-w-0 text-center font-medium text-[var(--md-on-surface)] break-words ${
                hasCardRichContent ? '' : 'py-2'
              }`}
            >
              <MarkdownView
                content={displayQuestion}
                theme={isDarkMode ? 'dark' : 'light'}
                surface="default"
                className="text-center text-[20px] sm:text-[24px]"
              />
            </div>
          </div>

          {/* Back / Answer */}
          <div
            aria-hidden={!isFlipped}
            className={`md-elev-1 backface-hidden rotate-y-180 absolute inset-0 flex flex-col overflow-y-auto rounded-[24px] bg-[var(--md-primary-container)] p-5 text-[var(--md-on-primary-container)] sm:p-8 ${
              !isFlipped ? 'pointer-events-none' : ''
            }`}
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            <div className="my-auto w-full min-w-0 text-center font-normal break-words">
              <MarkdownView
                content={activeCard.answer}
                theme={isDarkMode ? 'dark' : 'light'}
                surface="primary-container"
                className="text-center text-[17px] sm:text-[21px]"
              />
            </div>
          </div>
        </div>
      </div>
    )
  ) : null;

  const isYesNoAnswered = isYesNoActive && yesNoChoice !== null;
  const isYesNoCorrect =
    isYesNoAnswered && yesNoChoice === parsedYesNo.correctAnswer;
  const suggestedRating: ReviewRating | null = isYesNoAnswered
    ? isYesNoCorrect
      ? 'good'
      : 'again'
    : null;

  const yesNoButtonsRow = isYesNoActive ? (
    <div
      role="group"
      aria-label={isYesNoAnswered ? 'Yes or No feedback' : 'Choose Yes or No'}
      data-yesno-state={isYesNoAnswered ? (isYesNoCorrect ? 'correct' : 'incorrect') : 'pending'}
      className={`yesno-panel-transition grid grid-cols-2 gap-2.5 ${
        isYesNoAnswered ? 'mb-2.5' : ''
      }`}
    >
      {(['yes', 'no'] as const).map((option) => {
        const isCorrectOption = parsedYesNo.correctAnswer === option;
        const isSelected = yesNoChoice === option;
        const label = option === 'yes' ? 'Yes' : 'No';

        let toneClass =
          'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] border border-[var(--md-outline-variant)] hover:bg-[var(--md-primary-container)] hover:text-[var(--md-on-primary-container)] hover:border-transparent';
        let iconName = option === 'yes' ? 'check_circle_outline' : 'highlight_off';

        if (isYesNoAnswered) {
          if (isCorrectOption) {
            toneClass =
              'bg-[var(--md-success-container)] text-[var(--md-on-success-container)] border border-[var(--md-success)]';
            iconName = 'check_circle';
          } else {
            toneClass = isSelected
              ? 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)] border border-[var(--md-error)]'
              : 'bg-[var(--md-error-container)]/75 text-[var(--md-on-error-container)] border border-[var(--md-error)]/40 opacity-85';
            iconName = 'cancel';
          }
        }

        return (
          <button
            key={option}
            type="button"
            disabled={isYesNoAnswered || isSaving}
            onClick={() => handleSelectYesNo(option)}
            onPointerDown={!isYesNoAnswered ? triggerRipple : undefined}
            aria-pressed={isSelected}
            className={`md-ripple-container yesno-choice-btn inline-flex w-full items-center justify-center gap-2 rounded-2xl font-semibold ${
              isYesNoAnswered
                ? 'min-h-[40px] cursor-default px-3 py-1.5 text-[14px]'
                : 'min-h-[56px] cursor-pointer px-5 py-3 text-[16px] active:scale-[0.98]'
            } ${toneClass}`}
          >
            <Icon name={iconName} filled={isYesNoAnswered} size={isYesNoAnswered ? 18 : 22} />
            <span>{label}</span>
            {isYesNoAnswered && isSelected && (
              <span className="text-[11px] font-bold uppercase tracking-wide opacity-80">
                {isCorrectOption ? '· Correct' : '· Your pick'}
              </span>
            )}
          </button>
        );
      })}
    </div>
  ) : null;

  const ratingButtonsGrid = (
    <div
      className="animate-md-fade grid grid-cols-1 gap-2 sm:grid-cols-2"
      role="group"
      aria-label="Rate flashcard recall"
    >
      {ratingOptions.map((option) => {
        const isSuggested = suggestedRating === option.rating;
        return (
          <button
            key={option.rating}
            type="button"
            disabled={isSaving}
            onClick={() => void handleRate(option.rating)}
            onPointerDown={triggerRipple}
            className={`md-ripple-container relative flex min-h-[56px] w-full cursor-pointer items-center justify-between rounded-2xl px-5 py-3 text-left transition-transform duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[68px] sm:flex-col sm:items-center sm:justify-center sm:text-center ${RATING_STYLE[option.rating]} ${
              isSuggested
                ? 'ring-2 ring-[var(--md-primary)] ring-offset-2 ring-offset-[var(--md-surface)]'
                : ''
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="text-[16px] font-semibold leading-tight">{option.label}</span>
              {isSuggested && (
                <span className="rounded-md bg-[var(--md-surface)]/75 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--md-on-surface)]">
                  Suggested
                </span>
              )}
            </div>
            <span className="text-[13px] font-medium leading-tight opacity-85 sm:mt-1">
              {option.subLabel}
            </span>
          </button>
        );
      })}
    </div>
  );

  const actionControls = !activeCard ? null : isSeriesActive ? (
    !seriesChecked ? (
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          disabled={placedTrayCount === 0 || isSaving}
          onClick={handleSeriesClear}
          onPointerDown={placedTrayCount > 0 ? triggerRipple : undefined}
          className="md-ripple-container inline-flex min-h-[52px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--md-surface-container-high)] px-5 text-[15px] font-medium text-[var(--md-on-surface)] transition-transform duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon name="restart_alt" size={20} />
          <span>Clear</span>
        </button>
        <button
          type="button"
          disabled={seriesPool.length > 0 || isSaving}
          onClick={handleSeriesCheck}
          onPointerDown={seriesPool.length === 0 ? triggerRipple : undefined}
          className="md-ripple-container inline-flex min-h-[52px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[16px] font-semibold text-[var(--md-on-primary)] transition-transform duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Icon name="check" size={22} />
          <span>Check</span>
        </button>
      </div>
    ) : readOnly ? (
      <button
        type="button"
        onClick={() => resetSeriesState(activeCard)}
        onPointerDown={triggerRipple}
        className="md-ripple-container inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary-container)] px-6 text-[15px] font-semibold text-[var(--md-on-primary-container)] transition-transform duration-150 active:scale-[0.98]"
      >
        <Icon name="refresh" size={20} />
        <span>Try sequence again</span>
      </button>
    ) : (
      ratingButtonsGrid
    )
  ) : isMultiActive ? (
    !multiChecked ? (
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          disabled={multiSelectedIndices.size === 0 || isSaving || multiHasBlockingError}
          onClick={handleMultiClear}
          onPointerDown={multiSelectedIndices.size > 0 && !multiHasBlockingError ? triggerRipple : undefined}
          className="md-ripple-container inline-flex min-h-[52px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--md-surface-container-high)] px-5 text-[15px] font-medium text-[var(--md-on-surface)] transition-transform duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon name="restart_alt" size={20} />
          <span>Clear</span>
        </button>
        <button
          type="button"
          disabled={multiSelectedIndices.size === 0 || multiHasBlockingError || isSaving}
          onClick={handleMultiCheck}
          onPointerDown={multiSelectedIndices.size > 0 && !multiHasBlockingError ? triggerRipple : undefined}
          className="md-ripple-container inline-flex min-h-[52px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[16px] font-semibold text-[var(--md-on-primary)] transition-transform duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Icon name="check" size={22} />
          <span>Check</span>
        </button>
      </div>
    ) : readOnly ? (
      <button
        type="button"
        onClick={resetMultiState}
        onPointerDown={triggerRipple}
        className="md-ripple-container inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary-container)] px-6 text-[15px] font-semibold text-[var(--md-on-primary-container)] transition-transform duration-150 active:scale-[0.98]"
      >
        <Icon name="refresh" size={20} />
        <span>Try options again</span>
      </button>
    ) : (
      ratingButtonsGrid
    )
  ) : isFillinActive ? (
    !fillinChecked ? (
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          disabled={placedFillinCount === 0 || isSaving || fillinHasBlockingError}
          onClick={handleFillinClear}
          onPointerDown={placedFillinCount > 0 ? triggerRipple : undefined}
          className="md-ripple-container inline-flex min-h-[52px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--md-surface-container-high)] px-5 text-[15px] font-medium text-[var(--md-on-surface)] transition-transform duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon name="restart_alt" size={20} />
          <span>Clear</span>
        </button>
        <button
          type="button"
          disabled={!allFillinSlotsFilled || fillinHasBlockingError || isSaving}
          onClick={handleFillinCheck}
          onPointerDown={allFillinSlotsFilled && !fillinHasBlockingError ? triggerRipple : undefined}
          className="md-ripple-container inline-flex min-h-[52px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[16px] font-semibold text-[var(--md-on-primary)] transition-transform duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Icon name="check" size={22} />
          <span>Check</span>
        </button>
      </div>
    ) : readOnly ? (
      <button
        type="button"
        onClick={() => resetFillinState(activeCard)}
        onPointerDown={triggerRipple}
        className="md-ripple-container inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary-container)] px-6 text-[15px] font-semibold text-[var(--md-on-primary-container)] transition-transform duration-150 active:scale-[0.98]"
      >
        <Icon name="refresh" size={20} />
        <span>Try blanks again</span>
      </button>
    ) : (
      ratingButtonsGrid
    )
  ) : readOnly ? (
    <button
      type="button"
      onClick={handleFlip}
      onPointerDown={triggerRipple}
      className={`md-ripple-container inline-flex min-h-[56px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-[16px] font-semibold transition-transform duration-150 active:scale-[0.98] ${
        isFlipped
          ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
          : 'bg-[var(--md-primary)] text-[var(--md-on-primary)]'
      }`}
    >
      <Icon name="flip" size={22} />
      <span>{isFlipped ? 'Show question' : 'Flip'}</span>
    </button>
  ) : isYesNoActive ? (
    <div>
      {yesNoButtonsRow}
      {isFlipped && ratingButtonsGrid}
    </div>
  ) : !isFlipped ? (
    <button
      type="button"
      onClick={handleFlip}
      onPointerDown={triggerRipple}
      className="md-ripple-container inline-flex min-h-[56px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[16px] font-semibold text-[var(--md-on-primary)] transition-transform duration-150 active:scale-[0.98]"
    >
      <Icon name="flip" size={22} />
      <span>Flip</span>
    </button>
  ) : (
    ratingButtonsGrid
  );

  // Embedded mode (used inside StudyTabView)
  if (!isFullscreen) {
    if (!activeCard) return null;

    return (
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="text-[14px] font-semibold text-[var(--md-on-surface)] tabular-nums">
                {`${currentPosition} of ${readOnly ? remaining : effectiveTotal}`}
              </span>
              {activeOverdue && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--md-error-container)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--md-on-error-container)]">
                  <Icon name="schedule" size={14} />
                  Overdue
                </span>
              )}
              {badgeText && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--md-surface-container-high)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                  {badgeText}
                </span>
              )}
            </div>
            <span className="truncate text-[12px] font-medium text-[var(--md-on-surface-variant)]">
              {activeDeckName}
            </span>
          </div>

          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--md-surface-container-highest)]"
            role="progressbar"
            aria-valuenow={readOnly ? currentPosition : reviewedCount}
            aria-valuemin={0}
            aria-valuemax={Math.max(readOnly ? remaining : effectiveTotal, 1)}
            aria-label={progressLabel}
          >
            <div
              className="h-full rounded-full bg-[var(--md-primary)] transition-[width] duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {rateError && (
          <div
            role="alert"
            className="rounded-2xl bg-[var(--md-error-container)] px-4 py-3 text-[13px] text-[var(--md-on-error-container)]"
          >
            {rateError}
          </div>
        )}

        {cardSurface}
        {actionControls}
        {footerExtra}
      </div>
    );
  }

  // Fullscreen mode (used by Deck screen and Special Flashcards review)
  const isComplete = !sessionEnded && remaining === 0;
  const titleText = activeCard
    ? `${currentPosition} of ${effectiveTotal}`
    : isComplete
      ? completionTitle
      : 'Session ended';

  const resolvedCompletionDescription = completionDescription
    ? completionDescription(reviewedCount)
    : `You reviewed ${formatCount(reviewedCount, 'card')} in ${deckName}.`;

  return (
    <div className="animate-md-fade flex h-[100dvh] flex-col overflow-hidden bg-[var(--md-surface)] text-[var(--md-on-surface)]">
      <div className="shrink-0">
        <TopAppBar
          title={titleText}
          showBack
          backLabel={exitLabel}
          onBack={onExit}
          compactOnly
          trailingAction={
            activeCard ? (
              <button
                type="button"
                onClick={handleEndSession}
                onPointerDown={triggerRipple}
                className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center rounded-full px-3 text-[14px] font-semibold text-[var(--md-primary)] transition-colors hover:bg-[var(--md-primary-container)]/40"
              >
                End session
              </button>
            ) : undefined
          }
          overflowItems={
            activeCard
              ? [
                  ...(onExit
                    ? [{ label: exitLabel, icon: 'arrow_back', onSelect: onExit }]
                    : []),
                  ...(!liveQueue && remaining > 1
                    ? [{ label: shuffleLabel, icon: 'shuffle', onSelect: handleShuffle }]
                    : []),
                ]
              : onExit
                ? [{ label: exitLabel, icon: 'arrow_back', onSelect: onExit }]
                : []
          }
        />

        {/* Top linear progress bar */}
        <div
          className="h-1 w-full bg-[var(--md-surface-container-highest)]"
          role="progressbar"
          aria-valuenow={reviewedCount}
          aria-valuemin={0}
          aria-valuemax={Math.max(effectiveTotal, 1)}
          aria-label={activeCard ? `Card ${currentPosition} of ${effectiveTotal}` : progressLabel}
        >
          <div
            className="h-full bg-[var(--md-primary)] transition-[width] duration-300 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {!activeCard ? (
        <div
          className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-12 text-center"
          style={{ paddingBottom: 'calc(32px + var(--safe-bottom))' }}
        >
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
            <Icon name={isComplete ? 'check_circle' : 'task_alt'} filled size={44} />
          </span>
          <h1 className="mt-6 text-[24px] font-semibold leading-tight text-[var(--md-on-surface)]">
            {isComplete ? completionTitle : 'Session ended'}
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-[var(--md-on-surface-variant)]">
            {isComplete
              ? resolvedCompletionDescription
              : `You reviewed ${reviewedCount} of ${effectiveTotal} ${effectiveTotal === 1 ? 'card' : 'cards'} in ${deckName}.`}
          </p>
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              onPointerDown={triggerRipple}
              className="md-ripple-container mt-8 inline-flex min-h-[52px] w-full max-w-xs cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[15px] font-semibold text-[var(--md-on-primary)] transition-transform duration-150 active:scale-[0.98]"
            >
              <Icon name="arrow_back" size={20} />
              <span>{exitLabel}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col px-4 pb-4 pt-2 sm:px-6 sm:pb-6">
          <div className="flex shrink-0 items-center justify-between gap-2 text-[12px] font-medium text-[var(--md-on-surface-variant)]">
            {onExit ? (
              <button
                type="button"
                onClick={onExit}
                onPointerDown={triggerRipple}
                className="md-ripple-container -ml-2 inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-full px-3 text-[13px] font-medium text-[var(--md-on-surface-variant)] transition-colors hover:bg-[var(--md-surface-container-high)] hover:text-[var(--md-on-surface)]"
              >
                <Icon name="arrow_back" size={18} />
                <span>{exitLabel}</span>
              </button>
            ) : (
              <span />
            )}
            <div className="flex min-w-0 items-center gap-2">
              {badgeText && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--md-surface-container-high)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                  {badgeText}
                </span>
              )}
              {activeOverdue && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--md-error-container)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--md-on-error-container)]">
                  <Icon name="schedule" size={14} />
                  Overdue
                </span>
              )}
              <span className="truncate text-right">{activeDeckName}</span>
            </div>
          </div>

          {rateError && (
            <div
              role="alert"
              className="mt-2 shrink-0 rounded-2xl bg-[var(--md-error-container)] px-4 py-3 text-[13px] text-[var(--md-on-error-container)]"
            >
              {rateError}
            </div>
          )}

          {/* Active card surface */}
          <div className="my-3 flex min-h-0 flex-1 flex-col">{cardSurface}</div>

          {/* Pinned bottom action area */}
          <div className="shrink-0" style={{ paddingBottom: 'var(--safe-bottom)' }}>
            {actionControls}
          </div>
        </div>
      )}
    </div>
  );
}
