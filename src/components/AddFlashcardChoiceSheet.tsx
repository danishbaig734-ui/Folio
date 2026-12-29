import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

interface AddFlashcardChoiceSheetProps {
  isOpen: boolean;
  deckName?: string;
  onClose: () => void;
  onChooseAi: () => void;
  onChooseManual: () => void;
}

export function AddFlashcardChoiceSheet({
  isOpen,
  deckName,
  onClose,
  onChooseAi,
  onChooseManual,
}: AddFlashcardChoiceSheetProps) {
  return (
    <BottomSheet
      isOpen={isOpen}
      title="Add flashcards"
      description={
        deckName ? `Choose how to add cards to ${deckName}.` : 'Choose how to add cards.'
      }
      onClose={onClose}
    >
      <div className="space-y-3 pb-2">
        <button
          type="button"
          onClick={onChooseAi}
          onPointerDown={triggerRipple}
          className="md-ripple-container flex min-h-[72px] w-full cursor-pointer items-center gap-4 rounded-2xl bg-[var(--md-surface-container)] p-4 text-left transition-all duration-150 hover:bg-[var(--md-surface-container-high)] active:scale-[0.97]"
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
            <Icon name="auto_awesome" filled size={24} />
          </span>
          <div className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold text-[var(--md-on-surface)]">
              Generate with AI
            </span>
            <span className="mt-0.5 block text-[13px] text-[var(--md-on-surface-variant)]">
              Copy a reusable chat setup prompt and paste the AI’s flashcard block
            </span>
          </div>
          <Icon name="chevron_right" size={22} className="text-[var(--md-on-surface-variant)]" />
        </button>

        <button
          type="button"
          onClick={onChooseManual}
          onPointerDown={triggerRipple}
          className="md-ripple-container flex min-h-[72px] w-full cursor-pointer items-center gap-4 rounded-2xl bg-[var(--md-surface-container)] p-4 text-left transition-all duration-150 hover:bg-[var(--md-surface-container-high)] active:scale-[0.97]"
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)]">
            <Icon name="edit_note" filled size={24} />
          </span>
          <div className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold text-[var(--md-on-surface)]">
              Make manually
            </span>
            <span className="mt-0.5 block text-[13px] text-[var(--md-on-surface-variant)]">
              Write your own question and answer with LaTeX support
            </span>
          </div>
          <Icon name="chevron_right" size={22} className="text-[var(--md-on-surface-variant)]" />
        </button>
      </div>
    </BottomSheet>
  );
}
