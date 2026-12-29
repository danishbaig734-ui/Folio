import { useMemo, useState } from 'react';
import { parseFillinQuestion } from '../lib/fillinCard';
import { formatCount, type Folder } from '../lib/flashcards';
import type { SpecialFlashcardEntry } from '../lib/firestoreService';
import { parseMultiQuestion } from '../lib/multiCard';
import { formatNextReviewLabel, isCardDue } from '../lib/srs';
import { parseYesNoQuestion } from '../lib/yesNoCard';
import { EmptyState } from './EmptyState';
import { Icon } from './Icon';
import { MarkdownView } from './MarkdownView';
import { triggerRipple } from './Ripple';
import { SkeletonList } from './SkeletonList';

type SpecialTypeFilter = 'all' | 'series' | 'fillin' | 'multi' | 'yesno';
type SpecialStatusFilter = 'all' | 'due';

interface SpecialTabViewProps {
  entries: SpecialFlashcardEntry[];
  folders: Folder[];
  timezone: string;
  isDarkMode?: boolean;
  isLoading: boolean;
  errorMessage: string | null;
  indexUrl: string | null;
  onRetry: () => void;
  onFallbackScan: () => void;
  onStartReview: (entries: SpecialFlashcardEntry[], focusCardId?: string) => void;
  onGoHome: () => void;
}

export function SpecialTabView({
  entries,
  folders,
  timezone,
  isDarkMode,
  isLoading,
  errorMessage,
  indexUrl,
  onRetry,
  onFallbackScan,
  onStartReview,
  onGoHome,
}: SpecialTabViewProps) {
  const [typeFilter, setTypeFilter] = useState<SpecialTypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<SpecialStatusFilter>('all');
  const [folderFilter, setFolderFilter] = useState<string>('all');

  const pathLookup = useMemo(() => {
    const folderNames = new Map<string, string>();
    const deckNames = new Map<string, string>();
    for (const folder of folders) {
      folderNames.set(folder.id, folder.name);
      for (const deck of folder.decks) {
        deckNames.set(`${folder.id}:${deck.id}`, deck.name);
      }
    }
    return { folderNames, deckNames };
  }, [folders]);

  const totalDueCount = useMemo(
    () => entries.filter((entry) => isCardDue(entry.card, timezone)).length,
    [entries, timezone]
  );

  const filteredEntries = useMemo(() => {
    return entries.filter((entry) => {
      if (typeFilter !== 'all' && entry.cardType !== typeFilter) return false;
      if (statusFilter === 'due' && !isCardDue(entry.card, timezone)) return false;
      if (folderFilter !== 'all' && entry.folderId !== folderFilter) return false;
      return true;
    });
  }, [entries, typeFilter, statusFilter, folderFilter, timezone]);

  if (isLoading && entries.length === 0) {
    return (
      <div className="space-y-4">
        <SkeletonList count={4} variant="list" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header summary + primary Review filtered action */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--md-surface-container-low)] p-4">
        <div>
          <p className="text-[15px] font-semibold text-[var(--md-on-surface)] tabular-nums">
            {formatCount(entries.length, 'special card')}
          </p>
          <p className="mt-0.5 text-[12px] font-medium text-[var(--md-on-surface-variant)] tabular-nums">
            {totalDueCount > 0 ? `${totalDueCount} due today` : 'All caught up'}
            {filteredEntries.length !== entries.length
              ? ` · ${filteredEntries.length} matching filters`
              : ''}
          </p>
        </div>

        <button
          type="button"
          disabled={filteredEntries.length === 0}
          onClick={() => onStartReview(filteredEntries)}
          onPointerDown={filteredEntries.length > 0 ? triggerRipple : undefined}
          className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-5 text-[14px] font-semibold text-[var(--md-on-primary)] tabular-nums transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Icon name="play_arrow" filled size={20} />
          <span>Review filtered ({filteredEntries.length})</span>
        </button>
      </div>

      {/* Filters */}
      <div
        aria-label="Special flashcard filters"
        className="space-y-3 rounded-2xl bg-[var(--md-surface-container-low)] p-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Type filter */}
          <div
            role="group"
            aria-label="Filter by card type"
            className="inline-flex flex-wrap rounded-full bg-[var(--md-surface-container-high)] p-1"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'series', label: 'Series' },
                { id: 'fillin', label: 'Fill-in' },
                { id: 'multi', label: 'Multi-choice' },
                { id: 'yesno', label: 'Yes/No' },
              ] as const
            ).map((option) => {
              const selected = typeFilter === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setTypeFilter(option.id)}
                  className={`min-h-[38px] cursor-pointer rounded-full px-3 text-[13px] font-semibold transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                      : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          {/* Status filter */}
          <div
            role="group"
            aria-label="Filter by due status"
            className="inline-flex rounded-full bg-[var(--md-surface-container-high)] p-1"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'due', label: 'Due' },
              ] as const
            ).map((option) => {
              const selected = statusFilter === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setStatusFilter(option.id)}
                  className={`min-h-[38px] cursor-pointer rounded-full px-3.5 text-[13px] font-semibold transition-colors ${
                    selected
                      ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                      : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Folder filter */}
        <div className="flex items-center gap-2">
          <label
            htmlFor="special-folder-filter"
            className="shrink-0 text-[12px] font-semibold uppercase tracking-wider text-[var(--md-on-surface-variant)]"
          >
            Folder
          </label>
          <select
            id="special-folder-filter"
            value={folderFilter}
            onChange={(event) => setFolderFilter(event.target.value)}
            className="min-h-[44px] min-w-0 flex-1 cursor-pointer rounded-xl bg-[var(--md-surface-container-highest)] px-3 text-[14px] font-medium text-[var(--md-on-surface)] outline-none ring-1 ring-[var(--md-outline-variant)] focus:ring-2 focus:ring-[var(--md-primary)]"
          >
            <option value="all">All folders</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Query error / Firestore composite index banner */}
      {errorMessage && (
        <div
          role="alert"
          className="space-y-3 rounded-2xl bg-[var(--md-error-container)] p-4 text-[13px] text-[var(--md-on-error-container)]"
        >
          <p className="font-medium leading-relaxed">{errorMessage}</p>
          <div className="flex flex-wrap items-center gap-2">
            {indexUrl && (
              <a
                href={indexUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--md-on-error-container)] px-4 text-[13px] font-semibold text-[var(--md-error-container)]"
              >
                <Icon name="open_in_new" size={16} />
                <span>Create Firestore index</span>
              </a>
            )}
            <button
              type="button"
              onClick={onFallbackScan}
              className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-full border border-current/30 px-4 text-[13px] font-semibold"
            >
              <Icon name="folder_open" size={16} />
              <span>Load from folders</span>
            </button>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold underline underline-offset-2"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Results list or clean empty states */}
      {entries.length === 0 && !errorMessage ? (
        <EmptyState
          icon="extension"
          title="No special flashcards yet"
          description="Create a Series, Fill-in, Multi-choice, or Yes/No flashcard inside any deck—manually or with the AI bridge—and it will appear here."
          actionLabel="Browse folders"
          actionIcon="folder_open"
          onAction={onGoHome}
        />
      ) : filteredEntries.length === 0 ? (
        statusFilter === 'due' && entries.length > 0 ? (
          <EmptyState
            icon="check_circle"
            title="No special cards due"
            description="All matching Series, Fill-in, Multi-choice, and Yes/No cards are caught up for today."
            actionLabel="Show all cards"
            actionIcon="visibility"
            onAction={() => setStatusFilter('all')}
          />
        ) : (
          <EmptyState
            icon="filter_list_off"
            title="No matching cards"
            description="Try switching type, due status, or folder filters."
            actionLabel="Reset filters"
            actionIcon="restart_alt"
            onAction={() => {
              setTypeFilter('all');
              setStatusFilter('all');
              setFolderFilter('all');
            }}
          />
        )
      ) : (
        <div className="space-y-2.5" role="list" aria-label="Special flashcards">
          {filteredEntries.map((entry) => {
            const { card, folderId, deckId, cardType } = entry;
            const due = isCardDue(card, timezone);
            const scheduleLabel = formatNextReviewLabel(card.nextReviewAt, timezone);
            const folderName = pathLookup.folderNames.get(folderId) ?? 'Folder';
            const deckName = pathLookup.deckNames.get(`${folderId}:${deckId}`) ?? 'Deck';

            const isSeries = cardType === 'series';
            const isMulti = cardType === 'multi';
            const isFillin = cardType === 'fillin';
            const parsedMulti = isMulti ? parseMultiQuestion(card.question) : null;
            const parsedFillin = isFillin ? parseFillinQuestion(card.question) : null;
            const seriesItems = card.seriesItems ?? [];
            const titleText = isSeries
              ? card.question.trim() || 'Ordered sequence'
              : isMulti
                ? parsedMulti?.displayMarkdown.trim() || card.question.trim()
                : isFillin
                  ? parsedFillin?.displayMarkdown.trim() || card.question.trim()
                  : parseYesNoQuestion(card.question).displayQuestion.trim() || card.question.trim();

            return (
              <button
                key={card.id}
                type="button"
                role="listitem"
                onClick={() => onStartReview(filteredEntries, card.id)}
                onPointerDown={triggerRipple}
                className="md-ripple-container flex min-h-[72px] w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[var(--md-surface-container-low)] p-4 text-left transition-colors hover:bg-[var(--md-surface-container)] active:scale-[0.99]"
              >
                <span className="block min-w-0 flex-1 space-y-1">
                  <span className="line-clamp-2 block text-[15px] font-semibold leading-snug text-[var(--md-on-surface)] break-words">
                    <MarkdownView
                      content={titleText}
                      theme={isDarkMode === undefined ? undefined : isDarkMode ? 'dark' : 'light'}
                      interactiveEmbeds={false}
                      inline
                      className="text-left text-[15px]"
                    />
                  </span>
                  {isSeries && seriesItems.length > 0 && (
                    <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-[var(--md-on-surface-variant)] break-words">
                      {seriesItems.slice(0, 5).map((item, itemIdx) => (
                        <span
                          key={`special-series-${card.id}-${itemIdx}`}
                          className="inline-flex max-w-full items-center gap-1.5"
                        >
                          {itemIdx > 0 && (
                            <span aria-hidden="true" className="opacity-65">
                              →
                            </span>
                          )}
                          <MarkdownView
                            content={item}
                            theme={isDarkMode === undefined ? undefined : isDarkMode ? 'dark' : 'light'}
                            interactiveEmbeds={false}
                            inline
                            compact
                            className="text-[13px]"
                          />
                        </span>
                      ))}
                      {seriesItems.length > 5 && (
                        <span className="text-[12px] font-medium opacity-75">
                          +{seriesItems.length - 5} more
                        </span>
                      )}
                    </span>
                  )}
                  <span
                    className={`block text-[12px] font-medium tabular-nums ${
                      due ? 'text-[var(--md-primary)]' : 'text-[var(--md-on-surface-variant)]'
                    }`}
                  >
                    {isSeries
                      ? `Series · ${seriesItems.length} items`
                      : isMulti
                        ? parsedMulti?.activeBlock
                          ? `Multi-choice · ${formatCount(parsedMulti.activeBlock.elements.length, 'option')} · ${parsedMulti.activeBlock.correct.length} correct`
                          : 'Multi-choice'
                        : isFillin
                          ? `Fill-in · ${formatCount(parsedFillin?.blanks.length ?? 0, 'blank')}`
                          : 'Yes/No'}
                    {' · '}
                    {folderName} › {deckName}
                    {' · '}
                    {due ? 'Due today' : scheduleLabel}
                  </span>
                </span>

                <Icon
                  name="chevron_right"
                  size={20}
                  className="shrink-0 text-[var(--md-on-surface-variant)]"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
