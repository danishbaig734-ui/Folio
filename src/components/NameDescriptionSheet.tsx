import { useEffect, useState, type FormEvent } from 'react';
import { validateRequiredText } from '../lib/flashcards';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

interface NameDescriptionSheetProps {
  isOpen: boolean;
  title: string;
  descriptionText?: string;
  nameLabel: string;
  namePlaceholder: string;
  descriptionPlaceholder?: string;
  submitLabel: string;
  initialName?: string;
  initialDescription?: string;
  onClose: () => void;
  onSubmit: (values: { name: string; description: string }) => Promise<void> | void;
}

export function NameDescriptionSheet({
  isOpen,
  title,
  descriptionText,
  nameLabel,
  namePlaceholder,
  descriptionPlaceholder = 'Optional short note',
  submitLabel,
  initialName = '',
  initialDescription = '',
  onClose,
  onSubmit,
}: NameDescriptionSheetProps) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName(initialName);
      setDescription(initialDescription);
      setError(null);
      setIsSubmitting(false);
    }
  }, [isOpen, initialName, initialDescription]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const validationError = validateRequiredText(name, nameLabel);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmit({ name: name.trim(), description: description.trim() });
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Something went wrong.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      title={title}
      description={descriptionText}
      onClose={onClose}
      dismissible={!isSubmitting}
    >
      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4 pb-2" noValidate>
        <div>
          <label
            htmlFor="md-name-input"
            className="mb-1.5 block text-[12px] font-medium text-[var(--md-on-surface-variant)]"
          >
            {nameLabel}
          </label>
          <input
            id="md-name-input"
            type="text"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError(null);
            }}
            placeholder={namePlaceholder}
            disabled={isSubmitting}
            maxLength={100}
            className="min-h-[48px] w-full rounded-xl bg-[var(--md-surface-container-highest)] px-4 text-[16px] text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/60 outline-none ring-1 ring-[var(--md-outline-variant)] transition-shadow focus:ring-2 focus:ring-[var(--md-primary)] disabled:opacity-60"
            autoFocus
          />
        </div>

        <div>
          <label
            htmlFor="md-desc-input"
            className="mb-1.5 block text-[12px] font-medium text-[var(--md-on-surface-variant)]"
          >
            Description (optional)
          </label>
          <textarea
            id="md-desc-input"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={descriptionPlaceholder}
            disabled={isSubmitting}
            maxLength={300}
            rows={3}
            className="w-full resize-none rounded-xl bg-[var(--md-surface-container-highest)] px-4 py-3 text-[15px] leading-relaxed text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/60 outline-none ring-1 ring-[var(--md-outline-variant)] transition-shadow focus:ring-2 focus:ring-[var(--md-primary)] disabled:opacity-60"
          />
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[var(--md-error-container)] px-4 py-3 text-[13px] text-[var(--md-on-error-container)]"
          >
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            onPointerDown={triggerRipple}
            disabled={isSubmitting}
            className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-surface-container-high)] px-5 text-[14px] font-medium text-[var(--md-on-surface)] transition-transform active:scale-[0.97] disabled:opacity-60"
          >
            <Icon name="close" size={18} />
            <span>Cancel</span>
          </button>

          <button
            type="submit"
            onPointerDown={triggerRipple}
            disabled={isSubmitting}
            className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[14px] font-semibold text-[var(--md-on-primary)] transition-transform active:scale-[0.97] disabled:opacity-60"
          >
            <Icon name="check" size={18} />
            <span>{isSubmitting ? 'Saving…' : submitLabel}</span>
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
