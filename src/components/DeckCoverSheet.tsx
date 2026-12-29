import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  buildCoverImagePrompt,
  estimateDataUrlByteSize,
  isValidDeckCoverDataUrl,
} from '../lib/bookshelf';
import { formatCoverSizeKb, processDeckCoverFile } from '../lib/coverImage';
import type { DeckTitleFont, DeckTitleStyle } from '../lib/flashcards';
import { BookSpine } from './BookSpine';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

interface DeckCoverSheetProps {
  isOpen: boolean;
  deckName: string;
  bookColor: string;
  titleFont: DeckTitleFont;
  titleStyle?: DeckTitleStyle;
  cardCount: number;
  initialCoverImage: string | null;
  onClose: () => void;
  onSave: (coverImage: string | null) => Promise<void> | void;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for restricted iframe/clipboard contexts
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function DeckCoverSheet({
  isOpen,
  deckName,
  bookColor,
  titleFont,
  titleStyle,
  cardCount,
  initialCoverImage,
  onClose,
  onSave,
}: DeckCoverSheetProps) {
  const [customInstructions, setCustomInstructions] = useState('');
  const [draftCover, setDraftCover] = useState<string | null>(null);
  const [draftSizeBytes, setDraftSizeBytes] = useState<number>(0);
  const [copied, setCopied] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const safeDeckName = deckName.trim() || 'Untitled deck';
  const savedCover = isValidDeckCoverDataUrl(initialCoverImage) ? initialCoverImage : null;
  const hasChanges = draftCover !== savedCover;

  useEffect(() => {
    if (!isOpen) return;
    const validInitial = isValidDeckCoverDataUrl(initialCoverImage) ? initialCoverImage : null;
    setCustomInstructions('');
    setDraftCover(validInitial);
    setDraftSizeBytes(validInitial ? estimateDataUrlByteSize(validInitial) : 0);
    setCopied(false);
    setIsProcessing(false);
    setIsSaving(false);
    setError(null);
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, [isOpen, initialCoverImage]);

  const prompt = useMemo(
    () => buildCoverImagePrompt(safeDeckName, customInstructions),
    [safeDeckName, customInstructions]
  );

  const handleCopyPrompt = async () => {
    const ok = await copyTextToClipboard(prompt);
    if (!ok) {
      setError('Could not copy automatically. Please select and copy the prompt text.');
      return;
    }
    setError(null);
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 2000);
  };

  const handlePickFile = () => {
    setError(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError(null);
    setIsProcessing(true);
    try {
      const processed = await processDeckCoverFile(file);
      setDraftCover(processed.dataUrl);
      setDraftSizeBytes(processed.byteLength);
    } catch (processingError) {
      setError(
        processingError instanceof Error
          ? processingError.message
          : 'Could not import that image.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRemoveCover = () => {
    setError(null);
    setDraftCover(null);
    setDraftSizeBytes(0);
  };

  const handleSave = async () => {
    if (isSaving || isProcessing) return;
    setError(null);
    setIsSaving(true);
    try {
      await onSave(draftCover);
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save cover.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      title={savedCover ? 'Book cover' : 'Create cover'}
      description={safeDeckName}
      onClose={onClose}
      dismissible={!isSaving && !isProcessing}
    >
      <div className="space-y-5 pb-2">
        {/* Live cover & spine preview before saving */}
        <div className="flex items-center gap-4 rounded-2xl bg-[var(--md-surface-container-low)] p-4 ring-1 ring-[var(--md-outline-variant)]/60">
          <div className="flex shrink-0 items-end justify-center gap-3">
            {draftCover && (
              <div className="relative h-[168px] w-[72px] overflow-hidden rounded-[4px] border border-black/20 bg-[#2a1d25]">
                <img
                  src={draftCover}
                  alt={`Cropped cover preview for ${safeDeckName}`}
                  className="h-full w-full object-cover object-center"
                />
              </div>
            )}
            <div className="flex flex-col items-center justify-end">
              <BookSpine
                name={safeDeckName}
                cardCount={cardCount}
                color={bookColor}
                height={160}
                titleFont={titleFont}
                titleStyle={titleStyle}
                coverImage={draftCover}
              />
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-2.5">
            <div>
              <p className="text-[14px] font-semibold text-[var(--md-on-surface)]">
                {draftCover ? 'Cover preview' : 'Matte color default'}
              </p>
              <p className="text-[12px] leading-relaxed text-[var(--md-on-surface-variant)]">
                {draftCover
                  ? `Cropped to 9:21 WebP (${formatCoverSizeKb(draftSizeBytes)}). A light dark tint keeps the spine calm.`
                  : 'Copy the prompt into your image tool, then import the result here.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(event) => void handleFileChange(event)}
                className="sr-only"
                aria-label="Import cover image"
              />
              <button
                type="button"
                onClick={handlePickFile}
                onPointerDown={triggerRipple}
                disabled={isProcessing || isSaving}
                className="md-ripple-container inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full bg-[var(--md-surface-container-highest)] px-3.5 text-[13px] font-medium text-[var(--md-on-surface)] ring-1 ring-[var(--md-outline-variant)] transition-colors hover:bg-[var(--md-surface-container-high)] disabled:opacity-60"
              >
                <Icon name="upload" size={17} />
                <span>
                  {isProcessing
                    ? 'Processing…'
                    : draftCover
                      ? 'Change cover'
                      : 'Import image'}
                </span>
              </button>

              {draftCover && (
                <button
                  type="button"
                  onClick={handleRemoveCover}
                  onPointerDown={triggerRipple}
                  disabled={isProcessing || isSaving}
                  className="md-ripple-container inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-[var(--md-error)] transition-colors hover:bg-[var(--md-error-container)]/50 disabled:opacity-60"
                >
                  <Icon name="delete" size={17} />
                  <span>Remove cover</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Optional custom instructions */}
        <div>
          <label
            htmlFor="cover-custom-instructions"
            className="mb-1.5 block text-[12px] font-medium text-[var(--md-on-surface-variant)]"
          >
            Custom instructions (optional)
          </label>
          <textarea
            id="cover-custom-instructions"
            value={customInstructions}
            onChange={(event) => setCustomInstructions(event.target.value)}
            placeholder={`Leave blank for artwork inspired by "${safeDeckName}"`}
            disabled={isSaving}
            maxLength={400}
            rows={2}
            className="w-full resize-none rounded-xl bg-[var(--md-surface-container-highest)] px-4 py-3 text-[14px] leading-relaxed text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/60 outline-none ring-1 ring-[var(--md-outline-variant)] transition-shadow focus:ring-2 focus:ring-[var(--md-primary)] disabled:opacity-60"
          />
        </div>

        {/* Copyable image prompt */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--md-on-surface-variant)]">
              Image prompt
            </span>
            <button
              type="button"
              onClick={() => void handleCopyPrompt()}
              onPointerDown={triggerRipple}
              className="md-ripple-container inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full bg-[var(--md-secondary-container)] px-3.5 text-[12px] font-semibold text-[var(--md-on-secondary-container)] transition-colors hover:opacity-90"
            >
              <Icon name={copied ? 'check' : 'content_copy'} size={15} />
              <span>{copied ? 'Copied' : 'Copy prompt'}</span>
            </button>
          </div>
          <div
            data-testid="cover-prompt-text"
            className="select-text rounded-xl bg-[var(--md-surface-container-high)] p-3.5 text-[12.5px] leading-relaxed text-[var(--md-on-surface)] ring-1 ring-[var(--md-outline-variant)]/70"
          >
            {prompt}
          </div>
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
            disabled={isSaving || isProcessing}
            className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-surface-container-high)] px-5 text-[14px] font-medium text-[var(--md-on-surface)] transition-transform active:scale-[0.97] disabled:opacity-60"
          >
            <Icon name="close" size={18} />
            <span>Cancel</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            onPointerDown={triggerRipple}
            disabled={isSaving || isProcessing || (!hasChanges && draftCover === savedCover)}
            className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[14px] font-semibold text-[var(--md-on-primary)] transition-transform active:scale-[0.97] disabled:opacity-60"
          >
            <Icon name="check" size={18} />
            <span>
              {isSaving
                ? 'Saving…'
                : draftCover
                  ? 'Save cover'
                  : savedCover
                    ? 'Remove cover'
                    : 'Done'}
            </span>
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
