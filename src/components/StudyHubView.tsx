import {
  formatCount,
  formatRelativeDate,
  getDeckCardCount,
  type Deck,
  type Folder,
} from '../lib/flashcards';
import { getDueCards } from '../lib/srs';
import { EmptyState } from './EmptyState';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

interface StudyHubViewProps {
  folders: Folder[];
  timezone: string;
  onStartDeckStudy: (folder: Folder, deck: Deck) => void;
  onGoHome: () => void;
}

export function StudyHubView({ folders, timezone, onStartDeckStudy, onGoHome }: StudyHubViewProps) {
  const allDecks = folders.flatMap((folder) =>
    folder.decks.map((deck) => ({ folder, deck }))
  );

  if (allDecks.length === 0) {
    return (
      <EmptyState
        icon="school"
        title="Nothing to study yet"
        description="Create a folder and add flashcards to begin a session."
        actionLabel="Go to Home"
        actionIcon="home"
        onAction={onGoHome}
      />
    );
  }

  return (
    <section aria-label="Decks available to study" className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {allDecks.map(({ folder, deck }) => {
        const cardCount = getDeckCardCount(deck);
        const updatedLabel = formatRelativeDate(deck.updatedAt ?? deck.createdAt);
        const dueLabel = deck.cardsLoaded
          ? (() => {
              const dueCount = getDueCards(deck.cards, timezone).length;
              return dueCount > 0 ? `${dueCount} due today` : 'All caught up';
            })()
          : `Updated ${updatedLabel}`;
        return (
          <button
            key={`${folder.id}-${deck.id}`}
            type="button"
            onClick={() => onStartDeckStudy(folder, deck)}
            onPointerDown={triggerRipple}
            className="md-ripple-container flex min-h-[72px] w-full cursor-pointer items-center gap-4 rounded-2xl bg-[var(--md-surface-container-low)] p-4 text-left transition-all duration-150 hover:bg-[var(--md-surface-container)] active:scale-[0.97]"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
              <Icon name="school" filled size={24} />
            </span>

            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[16px] font-semibold leading-snug text-[var(--md-on-surface)]">
                {deck.name}
              </h2>
              <p className="mt-1 truncate text-[12px] leading-snug text-[var(--md-on-surface-variant)] tabular-nums">
                {folder.name} · {formatCount(cardCount, 'card')} · {dueLabel}
              </p>
            </div>

            <span
              aria-hidden="true"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]"
            >
              <Icon name="play_arrow" filled size={20} />
            </span>
          </button>
        );
      })}
    </section>
  );
}
