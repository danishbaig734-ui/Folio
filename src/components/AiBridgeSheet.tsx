import { useEffect, useRef, useState } from 'react';
import {
  CHAT_SETUP_PROMPT,
  copyTextToClipboard,
  INVALID_RESPONSE_MESSAGE,
  parseBridgeResponse,
  type GeneratedCardDraft,
} from '../lib/aiBridge';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

const SETUP_COPIED_STORAGE_KEY = 'folio_ai_setup_prompt_copied_v1';

function readStoredSetupCopied(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(SETUP_COPIED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveStoredSetupCopied(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SETUP_COPIED_STORAGE_KEY, '1');
    }
  } catch {
    // Non-blocking in restricted storage contexts.
  }
}

interface AiBridgeSheetProps {
  isOpen: boolean;
  deckName?: string;
  onClose: () => void;
  onCopiedPrompt?: () => void;
  onImportDrafts: (result: { drafts: GeneratedCardDraft[]; skippedCount: number }) => void;
}

export function AiBridgeSheet({
  isOpen,
  deckName,
  onClose,
  onCopiedPrompt,
  onImportDrafts,
}: AiBridgeSheetProps) {
  const [hasCopiedBefore, setHasCopiedBefore] = useState<boolean>(() => readStoredSetupCopied());
  const [isPromptExpanded, setIsPromptExpanded] = useState<boolean>(() => !readStoredSetupCopied());
  const [responseText, setResponseText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [copiedState, setCopiedState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const alreadyCopied = readStoredSetupCopied();
    setHasCopiedBefore(alreadyCopied);
    setIsPromptExpanded(!alreadyCopied);
    setImportError(null);
    setCopiedState('idle');
  }, [isOpen]);

  const handleCopyPrompt = async () => {
    const ok = await copyTextToClipboard(CHAT_SETUP_PROMPT);
    if (copiedTimerRef.current !== null) {
      clearTimeout(copiedTimerRef.current);
    }
    setCopiedState(ok ? 'copied' : 'failed');
    if (ok) {
      saveStoredSetupCopied();
      setHasCopiedBefore(true);
      onCopiedPrompt?.();
    }
    copiedTimerRef.current = setTimeout(() => {
      setCopiedState('idle');
      copiedTimerRef.current = null;
    }, 2400);
  };

  const handleImport = () => {
    setImportError(null);
    try {
      const parsed = parseBridgeResponse(responseText);
      setResponseText('');
      onImportDrafts(parsed);
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : INVALID_RESPONSE_MESSAGE
      );
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      title="Generate with AI"
      description={
        deckName
          ? `Use any AI chat to create flashcards and import them into ${deckName}.`
          : 'Use any AI chat to create flashcards and import them here.'
      }
      onClose={onClose}
    >
      <div className="space-y-5 pb-3">
        {/* Part A — Copy this setup prompt (paste once into any AI chat) */}
        <section
          aria-labelledby="bridge-part-a"
          className="space-y-3 rounded-2xl bg-[var(--md-surface-container)] p-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--md-primary)] text-[12px] font-bold text-[var(--md-on-primary)]">
                A
              </span>
              <h3
                id="bridge-part-a"
                className="text-[14px] font-semibold leading-snug text-[var(--md-on-surface)]"
              >
                Copy this setup prompt (paste once into any AI chat)
              </h3>
            </div>

            <button
              type="button"
              onClick={() => setIsPromptExpanded((prev) => !prev)}
              aria-expanded={isPromptExpanded}
              className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold text-[var(--md-primary)] transition-colors hover:bg-[var(--md-primary-container)]/40"
            >
              <span>{isPromptExpanded ? 'Hide preview' : 'Show prompt'}</span>
              <Icon
                name={isPromptExpanded ? 'expand_less' : 'expand_more'}
                size={16}
              />
            </button>
          </div>

          {isPromptExpanded ? (
            <>
              <pre
                tabIndex={0}
                aria-label="Reusable AI chat setup prompt"
                className="max-h-[210px] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-[var(--md-outline-variant)]/70 bg-[var(--md-surface-container-lowest)] p-3 font-mono text-[12px] leading-relaxed text-[var(--md-on-surface)] select-all dark:bg-[var(--md-surface-container-highest)]"
              >
                {CHAT_SETUP_PROMPT}
              </pre>

              <button
                type="button"
                onClick={() => void handleCopyPrompt()}
                onPointerDown={triggerRipple}
                className={`md-ripple-container inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-[14px] font-semibold transition-all active:scale-[0.98] ${
                  copiedState === 'copied'
                    ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                    : 'bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] hover:opacity-95'
                }`}
              >
                <Icon name={copiedState === 'copied' ? 'check' : 'content_copy'} size={18} />
                <span>
                  {copiedState === 'copied'
                    ? 'Copied!'
                    : copiedState === 'failed'
                      ? 'Select text above to copy'
                      : hasCopiedBefore
                        ? 'Copy prompt again'
                        : 'Copy setup prompt'}
                </span>
              </button>
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--md-surface-container-high)]/70 px-3 py-2.5">
              <span className="text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                Setup prompt ready to reuse in any new chat
              </span>
              <button
                type="button"
                onClick={() => void handleCopyPrompt()}
                onPointerDown={triggerRipple}
                className={`md-ripple-container inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold transition-all active:scale-[0.98] ${
                  copiedState === 'copied'
                    ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                    : 'bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)]'
                }`}
              >
                <Icon name={copiedState === 'copied' ? 'check' : 'content_copy'} size={15} />
                <span>
                  {copiedState === 'copied' ? 'Copied!' : 'Copy prompt again'}
                </span>
              </button>
            </div>
          )}

          <p className="text-[12px] leading-relaxed text-[var(--md-on-surface-variant)]">
            Paste this once into ChatGPT, Gemini, Claude, or any AI. Then ask it for explanations
            and flashcards normally. Copy the flashcard block it gives you and paste it below.
          </p>
        </section>

        {/* Part B — Paste the AI’s flashcard block */}
        <section
          aria-labelledby="bridge-part-b"
          className="space-y-3 rounded-2xl bg-[var(--md-surface-container)] p-4"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--md-primary)] text-[12px] font-bold text-[var(--md-on-primary)]">
              B
            </span>
            <h3
              id="bridge-part-b"
              className="text-[14px] font-semibold text-[var(--md-on-surface)]"
            >
              Paste the AI’s flashcard block
            </h3>
          </div>

          <div>
            <label htmlFor="bridge-response-input" className="sr-only">
              Paste the flashcard block here
            </label>
            <textarea
              id="bridge-response-input"
              value={responseText}
              onChange={(event) => {
                setResponseText(event.target.value);
                if (importError) setImportError(null);
              }}
              placeholder="Paste the flashcard block here"
              rows={6}
              className="w-full resize-y rounded-xl bg-[var(--md-surface-container-highest)] px-3.5 py-2.5 font-mono text-[13px] leading-relaxed text-[var(--md-on-surface)] placeholder:font-sans placeholder:text-[var(--md-on-surface-variant)]/60 outline-none ring-1 ring-[var(--md-outline-variant)] transition-shadow focus:ring-2 focus:ring-[var(--md-primary)]"
            />
          </div>

          {importError && (
            <p
              role="alert"
              className="rounded-xl bg-[var(--md-error-container)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--md-on-error-container)]"
            >
              {importError}
            </p>
          )}

          <button
            type="button"
            onClick={handleImport}
            onPointerDown={triggerRipple}
            className="md-ripple-container inline-flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[15px] font-semibold text-[var(--md-on-primary)] transition-transform active:scale-[0.98]"
          >
            <Icon name="playlist_add_check" size={22} />
            <span>Import &amp; review cards</span>
          </button>
        </section>
      </div>
    </BottomSheet>
  );
}
