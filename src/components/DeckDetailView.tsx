import { parseFillinQuestion } from '../lib/fillinCard';
import { formatCount, type Deck, type Flashcard } from '../lib/flashcards';
import { parseMultiQuestion } from '../lib/multiCard';
import { isSeriesCard } from '../lib/seriesCard';
import { formatNextReviewLabel, getDueCards, isCardDue } from '../lib/srs';
import { parseYesNoQuestion } from '../lib/yesNoCard';
import { EmptyState } from './EmptyState';
import { Icon } from './Icon';
import { MarkdownView } from './MarkdownView';
import { triggerRipple } from './Ripple';
import { SkeletonList } from './SkeletonList';
import { SwipeableRow } from './SwipeableRow';

const HAS_SMILES_REGEX = /```smiles|@smiles\{/i;
const HAS_MERMAID_REGEX = /```mermaid/i;

interface DeckDetailViewProps {
  deck: Deck;
  timezone: string;
  isLoadingCards: boolean;
  isDarkMode?: boolean;
  onAddCard: () => void;
  onGenerateWithAi?: () => void;
  onEditCard: (card: Flashcard) => void;
  onDeleteCard: (card: Flashcard) => void;
  onStartStudyDue: (focusCardId?: string) => void;
  onReviewAll: () => void;
}

export function DeckDetailView({
  deck,
  timezone,
  isLoadingCards,
  isDarkMode,
  onAddCard,
  onGenerateWithAi,
  onEditCard,
  onDeleteCard,
  onStartStudyDue,
  onReviewAll,
}: DeckDetailViewProps) {
  const totalCount = deck.cards.length;
  const hasCards = totalCount > 0;
  const dueCount = getDueCards(deck.cards, timezone).length;

  if (isLoadingCards) {
    return (
      <div className="space-y-4">
        <SkeletonList count={4} variant="card" />
      </div>
    );
  }

  const actionBar = (
    <div className="space-y-3">
      <p className="text-[12px] font-medium text-[var(--md-on-surface-variant)] tabular-nums">
        {formatCount(totalCount, 'flashcard')} ·{' '}
        {dueCount > 0 ? `${dueCount} due today` : 'All caught up'}
      </p>

      <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <button
          type="button"
          disabled={dueCount === 0}
          onClick={() => onStartStudyDue()}
          onPointerDown={dueCount > 0 ? triggerRipple : undefined}
          className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary-container)] px-5 text-[14px] font-semibold text-[var(--md-on-primary-container)] tabular-nums transition-transform duration-150 hover:opacity-95 active:scale-[0.97] disabled:cursor-not-allowed disabled:bg-[var(--md-surface-container-high)] disabled:text-[var(--md-on-surface-variant)] disabled:opacity-60"
        >
          <Icon name="school" filled={dueCount > 0} size={20} />
          <span>Study Due ({dueCount})</span>
        </button>

        <button
          type="button"
          disabled={totalCount === 0}
          onClick={onReviewAll}
          onPointerDown={totalCount > 0 ? triggerRipple : undefined}
          className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-low)] px-5 text-[14px] font-semibold text-[var(--md-on-surface)] tabular-nums transition-transform duration-150 hover:bg-[var(--md-surface-container)] active:scale-[0.97] disabled:cursor-not-allowed disabled:text-[var(--md-on-surface-variant)] disabled:opacity-60"
        >
          <Icon name="library_books" size={20} />
          <span>Review All ({totalCount})</span>
        </button>

        {onGenerateWithAi && (
          <button
            type="button"
            onClick={onGenerateWithAi}
            onPointerDown={triggerRipple}
            className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-secondary-container)] px-5 text-[14px] font-semibold text-[var(--md-on-secondary-container)] transition-transform duration-150 hover:opacity-95 active:scale-[0.97]"
          >
            <Icon name="auto_awesome" filled size={18} />
            <span>Generate with AI</span>
          </button>
        )}
      </div>
    </div>
  );

  if (!hasCards) {
    return (
      <section aria-label="Flashcards" className="space-y-4">
        {actionBar}
        <EmptyState
          icon="style"
          title="No flashcards yet"
          description="Add cards manually or generate a batch with any AI and import them here."
          actionLabel="Add flashcards"
          actionIcon="add"
          onAction={onAddCard}
        />
      </section>
    );
  }

  return (
    <section aria-label="Flashcards" className="space-y-4">
      {actionBar}

      <div className="space-y-3">
        {deck.cards.map((card, index) => {
          const due = isCardDue(card, timezone);
          const scheduleLabel = formatNextReviewLabel(card.nextReviewAt, timezone);
          const isSeries = isSeriesCard(card);
          const parsedMulti = !isSeries ? parseMultiQuestion(card.question) : null;
          const isMulti = Boolean(
            !isSeries && (parsedMulti?.hasMultiToken || card.cardType === 'multi')
          );
          const parsedFillin = !isSeries && !isMulti ? parseFillinQuestion(card.question) : null;
          const isFillin = Boolean(
            !isSeries && !isMulti && (parsedFillin?.isFillin || card.cardType === 'fillin')
          );
          const parsedYesNo =
            isSeries || isMulti || isFillin
              ? { isYesNo: false, correctAnswer: null, displayQuestion: card.question, malformedWarning: null }
              : parseYesNoQuestion(card.question);
          const seriesItems = card.seriesItems ?? [];
          const questionPreview = isMulti
            ? parsedMulti?.displayMarkdown ?? card.question
            : isFillin
              ? parsedFillin?.displayMarkdown ?? card.question
              : parsedYesNo.displayQuestion;
          const combined = isSeries
            ? `${card.question}\n${seriesItems.join('\n')}\n${card.answer}`
            : `${card.question}\n${card.answer}`;
          const hasStructure = HAS_SMILES_REGEX.test(combined);
          const hasDiagram = HAS_MERMAID_REGEX.test(combined);
          const themeProp = isDarkMode === undefined ? undefined : isDarkMode ? 'dark' : 'light';
          const previewSeriesItems = seriesItems.slice(0, 6);
          const extraSeriesCount = Math.max(0, seriesItems.length - previewSeriesItems.length);

          return (
            <SwipeableRow
              key={card.id}
              leftAction={{
                label: 'Study',
                icon: 'school',
                tone: 'primary',
                onTrigger: () => onStartStudyDue(card.id),
              }}
              rightAction={{
                label: 'Delete',
                icon: 'delete',
                tone: 'error',
                onTrigger: () => onDeleteCard(card),
              }}
            >
              <div className="flex items-start gap-2 rounded-2xl bg-[var(--md-surface-container-low)] p-2 transition-colors hover:bg-[var(--md-surface-container)]">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onEditCard(card)}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return;
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onEditCard(card);
                    }
                  }}
                  onPointerDown={triggerRipple}
                  className="md-ripple-container min-h-[56px] min-w-0 flex-1 cursor-pointer rounded-xl px-3 py-2 text-left transition-transform duration-150 active:scale-[0.97]"
                >
                  {isSeries ? (
                    <>
                      <div className="line-clamp-2 font-medium text-[var(--md-on-surface)] break-words">
                        {card.question.trim() ? (
                          <MarkdownView
                            content={card.question}
                            theme={themeProp}
                            interactiveEmbeds={false}
                            className="text-left text-[16px]"
                          />
                        ) : (
                          <span className="text-[16px]">Ordered sequence</span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[14px] text-[var(--md-on-surface-variant)] break-words">
                        {previewSeriesItems.map((item, itemIdx) => (
                          <span
                            key={`series-preview-${card.id}-${itemIdx}`}
                            className="inline-flex max-w-full items-center gap-1.5"
                          >
                            {itemIdx > 0 && (
                              <span aria-hidden="true" className="opacity-65">
                                →
                              </span>
                            )}
                            <MarkdownView
                              content={item}
                              theme={themeProp}
                              interactiveEmbeds={false}
                              inline
                              compact
                              className="text-[14px]"
                            />
                          </span>
                        ))}
                        {extraSeriesCount > 0 && (
                          <span className="text-[12px] font-medium opacity-75">
                            +{extraSeriesCount} more
                          </span>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="line-clamp-3 font-medium text-[var(--md-on-surface)] break-words">
                        <MarkdownView
                          content={questionPreview}
                          theme={themeProp}
                          interactiveEmbeds={false}
                          className="text-left text-[16px]"
                        />
                      </div>
                      {card.answer.trim() && (
                        <div className="mt-1 line-clamp-2 text-[var(--md-on-surface-variant)] break-words">
                          <MarkdownView
                            content={card.answer}
                            theme={themeProp}
                            interactiveEmbeds={false}
                            className="text-left text-[14px] opacity-85"
                          />
                        </div>
                      )}
                    </>
                  )}
                  <p
                    className={`mt-1.5 text-[12px] font-medium tabular-nums ${
                      due ? 'text-[var(--md-primary)]' : 'text-[var(--md-on-surface-variant)]'
                    }`}
                  >
                    {scheduleLabel}
                    {isSeries ? ` · Series (${seriesItems.length} items)` : ''}
                    {isMulti && parsedMulti?.activeBlock
                      ? ` · Multiple choice (${formatCount(parsedMulti.activeBlock.elements.length, 'option')} · ${parsedMulti.activeBlock.correct.length} correct)`
                      : isMulti
                        ? ' · Multiple choice'
                        : ''}
                    {isFillin && parsedFillin
                      ? ` · Fill-in (${formatCount(parsedFillin.blanks.length, 'blank')})`
                      : ''}
                    {parsedYesNo.isYesNo ? ' · Yes/No' : ''}
                    {hasStructure ? ' · Chemical structure' : ''}
                    {hasDiagram ? ' · Diagram' : ''}
                  </p>
                </div>

                <div className="flex shrink-0 items-center">
                  <button
                    type="button"
                    data-no-swipe="true"
                    onClick={() => onEditCard(card)}
                    onPointerDown={triggerRipple}
                    title="Edit flashcard"
                    aria-label={`Edit flashcard ${index + 1}`}
                    className="md-ripple-container inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-full text-[var(--md-on-surface-variant)] transition-colors hover:bg-[var(--md-surface-container-high)] hover:text-[var(--md-on-surface)]"
                  >
                    <Icon name="edit" size={20} />
                  </button>
                  <button
                    type="button"
                    data-no-swipe="true"
                    onClick={() => onDeleteCard(card)}
                    onPointerDown={triggerRipple}
                    title="Delete flashcard"
                    aria-label={`Delete flashcard ${index + 1}`}
                    className="md-ripple-container inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-full text-[var(--md-on-surface-variant)] transition-colors hover:bg-[var(--md-error-container)] hover:text-[var(--md-on-error-container)]"
                  >
                    <Icon name="delete" size={20} />
                  </button>
                </div>
              </div>
            </SwipeableRow>
          );
        })}
      </div>
    </section>
  );
}
