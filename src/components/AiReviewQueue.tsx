import { useEffect, useMemo, useState } from 'react';
import { type GeneratedCardDraft } from '../lib/aiBridge';
import { createShuffledFillinPool, parseFillinQuestion } from '../lib/fillinCard';
import { formatCount } from '../lib/flashcards';
import { validateMarkdownEmbeds, type MarkdownValidationResult } from '../lib/markdownValidation';
import { parseMultiQuestion } from '../lib/multiCard';
import { validateSeriesItems } from '../lib/seriesCard';
import { SCHEMA_LIMITS } from '../lib/validation';
import { parseYesNoQuestion } from '../lib/yesNoCard';
import { Icon } from './Icon';
import { MarkdownView } from './MarkdownView';
import { MultiChoiceBlock } from './MultiChoiceBlock';
import { triggerRipple } from './Ripple';
import { SwipeableRow } from './SwipeableRow';

const PAGE_SIZE = 15;

export function isAiDraftValid(draft: GeneratedCardDraft): boolean {
  if (draft.cardType === 'series') {
    return validateSeriesItems(draft.seriesItems ?? []).valid;
  }
  const parsedMulti = parseMultiQuestion(draft.question);
  if (parsedMulti.hasMultiToken) {
    return parsedMulti.isMulti && !parsedMulti.hasInvalidToken && draft.question.trim().length > 0;
  }
  const parsedFillin = parseFillinQuestion(draft.question);
  if (parsedFillin.hasInvalidTokens) {
    return false;
  }
  if (parsedFillin.isFillin || draft.cardType === 'fillin') {
    return parsedFillin.isFillin && draft.question.trim().length > 0;
  }
  return draft.question.trim().length > 0 && draft.answer.trim().length > 0;
}

interface AiReviewQueueProps {
  drafts: GeneratedCardDraft[];
  totalGenerated: number;
  reviewedCount: number;
  skippedCount?: number;
  busyDraftId: string | null;
  isApprovingAll?: boolean;
  onUpdateDraft: (
    draftId: string,
    patch: Partial<Pick<GeneratedCardDraft, 'question' | 'answer' | 'cardType' | 'seriesItems'>>
  ) => void;
  onApproveDraft: (draft: GeneratedCardDraft) => void;
  onRejectDraft: (draftId: string) => void;
  onApproveAll?: () => void;
}

export function AiReviewQueue({
  drafts,
  totalGenerated,
  reviewedCount,
  skippedCount = 0,
  busyDraftId,
  isApprovingAll = false,
  onUpdateDraft,
  onApproveDraft,
  onRejectDraft,
  onApproveAll,
}: AiReviewQueueProps) {
  const [editingIds, setEditingIds] = useState<Set<string>>(() => new Set());
  const [newItemInputs, setNewItemInputs] = useState<Record<string, string>>({});
  const [validationMap, setValidationMap] = useState<Record<string, MarkdownValidationResult>>({});
  const [page, setPage] = useState(0);

  const totalPages = Math.max(1, Math.ceil(drafts.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);

  useEffect(() => {
    if (page !== safePage) {
      setPage(safePage);
    }
  }, [page, safePage]);

  const pageStart = safePage * PAGE_SIZE;
  const visibleDrafts = useMemo(
    () => drafts.slice(pageStart, pageStart + PAGE_SIZE),
    [drafts, pageStart]
  );

  // Validate embeds only for the currently visible page so 100+ card batches stay responsive.
  useEffect(() => {
    let cancelled = false;

    void Promise.all(
      visibleDrafts.map(async (draft) => {
        const seriesText = (draft.seriesItems ?? []).join('\n');
        const [qRes, aRes, sRes] = await Promise.all([
          validateMarkdownEmbeds(draft.question),
          validateMarkdownEmbeds(draft.answer),
          seriesText ? validateMarkdownEmbeds(seriesText) : Promise.resolve({ hasInvalid: false, invalidSmiles: [], invalidMermaid: [] }),
        ]);
        return {
          draftId: draft.draftId,
          result: {
            hasInvalid: qRes.hasInvalid || aRes.hasInvalid || sRes.hasInvalid,
            invalidSmiles: [...qRes.invalidSmiles, ...aRes.invalidSmiles, ...sRes.invalidSmiles],
            invalidMermaid: [...qRes.invalidMermaid, ...aRes.invalidMermaid, ...sRes.invalidMermaid],
          },
        };
      })
    ).then((results) => {
      if (cancelled) return;
      setValidationMap((prev) => {
        const next = { ...prev };
        for (const item of results) {
          next[item.draftId] = item.result;
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [visibleDrafts]);

  const toggleEdit = (draftId: string) => {
    setEditingIds((prev) => {
      const next = new Set(prev);
      if (next.has(draftId)) {
        next.delete(draftId);
      } else {
        next.add(draftId);
      }
      return next;
    });
  };

  const progressPercent =
    totalGenerated > 0 ? Math.min(100, (reviewedCount / totalGenerated) * 100) : 0;
  const validDraftCount = useMemo(
    () => drafts.filter((d) => isAiDraftValid(d)).length,
    [drafts]
  );
  const hasMalformedFillinDraft = useMemo(
    () =>
      drafts.some(
        (d) =>
          d.cardType !== 'series' &&
          !parseMultiQuestion(d.question).hasMultiToken &&
          parseFillinQuestion(d.question).hasInvalidTokens
      ),
    [drafts]
  );

  const handleAddItemToDraft = (draft: GeneratedCardDraft) => {
    const raw = (newItemInputs[draft.draftId] ?? '').trim();
    if (!raw) return;
    const current = draft.seriesItems ?? [];
    if (current.length >= SCHEMA_LIMITS.seriesMaxItems) return;
    onUpdateDraft(draft.draftId, {
      seriesItems: [...current, raw.slice(0, SCHEMA_LIMITS.seriesItemMaxLength)],
    });
    setNewItemInputs((prev) => ({ ...prev, [draft.draftId]: '' }));
  };

  const handleMoveDraftItem = (draft: GeneratedCardDraft, fromIdx: number, toIdx: number) => {
    const current = [...(draft.seriesItems ?? [])];
    if (toIdx < 0 || toIdx >= current.length) return;
    const [moved] = current.splice(fromIdx, 1);
    current.splice(toIdx, 0, moved);
    onUpdateDraft(draft.draftId, { seriesItems: current });
  };

  const handleRemoveDraftItem = (draft: GeneratedCardDraft, idx: number) => {
    const current = [...(draft.seriesItems ?? [])];
    current.splice(idx, 1);
    onUpdateDraft(draft.draftId, { seriesItems: current });
  };

  return (
    <section aria-label="AI flashcard review queue" className="space-y-4">
      <div className="space-y-3 rounded-2xl bg-[var(--md-surface-container-low)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[14px] font-semibold text-[var(--md-on-surface)] tabular-nums">
              {reviewedCount} of {totalGenerated} reviewed
            </p>
            <p className="mt-0.5 text-[12px] text-[var(--md-on-surface-variant)] tabular-nums">
              {drafts.length > PAGE_SIZE
                ? `Showing ${pageStart + 1}–${pageStart + visibleDrafts.length} of ${drafts.length} remaining`
                : 'Swipe right to approve, left to reject'}
            </p>
          </div>

          {onApproveAll && drafts.length > 0 && (
            <button
              type="button"
              disabled={isApprovingAll || validDraftCount === 0 || hasMalformedFillinDraft}
              onClick={onApproveAll}
              onPointerDown={triggerRipple}
              className="md-ripple-container inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--md-primary)] px-4 text-[13px] font-semibold text-[var(--md-on-primary)] transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Icon name="done_all" size={18} />
              <span>
                {isApprovingAll ? 'Saving…' : `Approve All (${validDraftCount})`}
              </span>
            </button>
          )}
        </div>

        {hasMalformedFillinDraft && (
          <p
            role="alert"
            className="flex items-center gap-2 rounded-xl bg-[var(--md-error-container)] px-3 py-2 text-[12px] font-medium text-[var(--md-on-error-container)]"
          >
            <Icon name="warning" size={16} className="shrink-0" />
            <span>
              Fix or reject drafts with invalid @fillin tokens before approving all.
            </span>
          </p>
        )}

        {skippedCount > 0 && (
          <p
            role="status"
            className="rounded-xl bg-[var(--md-surface-container-high)] px-3 py-2 text-[12px] font-medium text-[var(--md-on-surface-variant)]"
          >
            Skipped {skippedCount} invalid {skippedCount === 1 ? 'item' : 'items'} from the pasted response.
          </p>
        )}

        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--md-surface-container-highest)]"
          role="progressbar"
          aria-valuenow={reviewedCount}
          aria-valuemin={0}
          aria-valuemax={Math.max(1, totalGenerated)}
          aria-label="Review progress"
        >
          <div
            className="h-full rounded-full bg-[var(--md-primary)] transition-[width] duration-300 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {totalPages > 1 && (
        <nav
          aria-label="Review queue pagination"
          className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--md-surface-container-low)] px-3 py-2"
        >
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => {
              setPage((prev) => Math.max(0, prev - 1));
              window.scrollTo({ top: 0 });
            }}
            onPointerDown={triggerRipple}
            className="md-ripple-container inline-flex min-h-[42px] cursor-pointer items-center gap-1 rounded-full bg-[var(--md-surface-container-high)] px-3.5 text-[13px] font-medium text-[var(--md-on-surface)] transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon name="chevron_left" size={18} />
            <span>Prev</span>
          </button>

          <span className="text-[13px] font-semibold tabular-nums text-[var(--md-on-surface-variant)]">
            Page {safePage + 1} of {totalPages}
          </span>

          <button
            type="button"
            disabled={safePage >= totalPages - 1}
            onClick={() => {
              setPage((prev) => Math.min(totalPages - 1, prev + 1));
              window.scrollTo({ top: 0 });
            }}
            onPointerDown={triggerRipple}
            className="md-ripple-container inline-flex min-h-[42px] cursor-pointer items-center gap-1 rounded-full bg-[var(--md-surface-container-high)] px-3.5 text-[13px] font-medium text-[var(--md-on-surface)] transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span>Next</span>
            <Icon name="chevron_right" size={18} />
          </button>
        </nav>
      )}

      <div className="space-y-3">
        {visibleDrafts.map((draft, localIndex) => {
          const globalIndex = pageStart + localIndex;
          const isEditing = editingIds.has(draft.draftId);
          const isBusy = busyDraftId === draft.draftId || isApprovingAll;
          const isSeries = draft.cardType === 'series';
          const seriesItems = draft.seriesItems ?? [];
          const seriesValidation = validateSeriesItems(seriesItems);
          const canApprove = !isBusy && isAiDraftValid(draft);
          const validation = validationMap[draft.draftId];
          const hasInvalidSmiles = Boolean(
            validation?.invalidSmiles && validation.invalidSmiles.length > 0
          );
          const hasInvalidMermaid = Boolean(
            validation?.invalidMermaid && validation.invalidMermaid.length > 0
          );
          const parsedMulti = isSeries ? null : parseMultiQuestion(draft.question);
          const isMulti = Boolean(!isSeries && parsedMulti?.hasMultiToken);
          const parsedFillin = isSeries || isMulti ? null : parseFillinQuestion(draft.question);
          const isFillin = Boolean(
            !isSeries &&
              !isMulti &&
              (parsedFillin?.isFillin ||
                parsedFillin?.hasInvalidTokens ||
                draft.cardType === 'fillin')
          );
          const fillinPreviewPool =
            parsedFillin && parsedFillin.isFillin
              ? createShuffledFillinPool(parsedFillin.blanks, draft.draftId, () => 0.42)
              : [];
          const parsedYesNo =
            isSeries || isMulti || isFillin
              ? { isYesNo: false, correctAnswer: null, displayQuestion: draft.question, malformedWarning: null }
              : parseYesNoQuestion(draft.question);

          return (
            <SwipeableRow
              key={draft.draftId}
              disabled={isEditing || isBusy}
              leftAction={
                canApprove
                  ? {
                      label: 'Approve',
                      icon: 'check',
                      tone: 'primary',
                      onTrigger: () => onApproveDraft(draft),
                    }
                  : undefined
              }
              rightAction={{
                label: 'Reject',
                icon: 'close',
                tone: 'error',
                onTrigger: () => onRejectDraft(draft.draftId),
              }}
            >
              <article className="space-y-4 rounded-2xl bg-[var(--md-surface-container-low)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[12px] font-semibold text-[var(--md-primary)] tabular-nums">
                      Draft {globalIndex + 1}
                    </span>
                    {isSeries && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--md-primary-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-primary-container)]">
                        Series · {seriesItems.length} {seriesItems.length === 1 ? 'item' : 'items'}
                      </span>
                    )}
                    {isSeries && !seriesValidation.valid && (
                      <span
                        role="status"
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--md-error-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-error-container)]"
                      >
                        <Icon name="warning" size={13} />
                        <span>Needs 2+ items</span>
                      </span>
                    )}
                    {isMulti && parsedMulti?.activeBlock && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--md-primary-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-primary-container)]">
                        Multiple choice · {formatCount(parsedMulti.activeBlock.elements.length, 'option')} · {parsedMulti.activeBlock.correct.length} correct
                      </span>
                    )}
                    {isMulti && parsedMulti?.hasMixedWithFillin && (
                      <span
                        role="status"
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--md-error-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-error-container)]"
                      >
                        <Icon name="warning" size={13} />
                        <span>Mixed @multi/@fillin</span>
                      </span>
                    )}
                    {isMulti && parsedMulti?.hasInvalidToken && !parsedMulti.hasMixedWithFillin && (
                      <span
                        role="status"
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--md-error-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-error-container)]"
                      >
                        <Icon name="warning" size={13} />
                        <span>Invalid @multi</span>
                      </span>
                    )}
                    {isMulti && parsedMulti?.hasDuplicates && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                        Duplicate options
                      </span>
                    )}
                    {isMulti && parsedMulti?.hasExtraBlocks && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                        Extra @multi
                      </span>
                    )}
                    {isMulti && parsedMulti?.hasAllOptionsCorrect && !parsedMulti.hasInvalidToken && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--md-surface-container-high)] px-2 py-0.5 text-[11px] font-medium text-[var(--md-on-surface-variant)]">
                        All options correct
                      </span>
                    )}
                    {parsedFillin?.isFillin && !parsedFillin.hasInvalidTokens && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--md-primary-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-primary-container)]">
                        Fill-in-the-blanks · {formatCount(parsedFillin.blanks.length, 'blank')}
                      </span>
                    )}
                    {parsedFillin?.hasInvalidTokens && (
                      <span
                        role="status"
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--md-error-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-error-container)]"
                      >
                        <Icon name="warning" size={13} />
                        <span>Invalid @fillin</span>
                      </span>
                    )}
                    {parsedFillin?.hasAutoAddedAnswers && !parsedFillin.hasInvalidTokens && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--md-surface-container-high)] px-2 py-0.5 text-[11px] font-medium text-[var(--md-on-surface-variant)]">
                        Auto-added answer
                      </span>
                    )}
                    {parsedYesNo.isYesNo && parsedYesNo.correctAnswer && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--md-primary-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-primary-container)]">
                        Yes/No · Correct: {parsedYesNo.correctAnswer === 'yes' ? 'Yes' : 'No'}
                      </span>
                    )}
                    {parsedYesNo.malformedWarning && (
                      <span
                        role="status"
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--md-error-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-error-container)]"
                      >
                        <Icon name="warning" size={13} />
                        <span>Invalid Yes/No</span>
                      </span>
                    )}
                    {hasInvalidSmiles && (
                      <span
                        role="status"
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--md-error-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-error-container)]"
                      >
                        <Icon name="warning" size={13} />
                        <span>Invalid SMILES</span>
                      </span>
                    )}
                    {hasInvalidMermaid && (
                      <span
                        role="status"
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--md-error-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-error-container)]"
                      >
                        <Icon name="warning" size={13} />
                        <span>Invalid Mermaid</span>
                      </span>
                    )}
                  </div>
                </div>

                {isEditing ? (
                  <div className="space-y-3.5">
                    <div>
                      <label
                        htmlFor={`draft-q-${draft.draftId}`}
                        className="mb-1 block text-[12px] font-medium text-[var(--md-on-surface-variant)]"
                      >
                        {isSeries ? 'Title / Prompt (Optional Markdown)' : 'Question (Front Markdown)'}
                      </label>
                      <textarea
                        id={`draft-q-${draft.draftId}`}
                        value={draft.question}
                        onChange={(event) =>
                          onUpdateDraft(draft.draftId, { question: event.target.value })
                        }
                        rows={isSeries ? 2 : 3}
                        maxLength={SCHEMA_LIMITS.questionMax}
                        disabled={isBusy}
                        className="w-full resize-y rounded-xl bg-[var(--md-surface-container-highest)] px-3 py-2.5 text-[14px] leading-snug text-[var(--md-on-surface)] outline-none ring-1 ring-[var(--md-outline-variant)] focus:ring-2 focus:ring-[var(--md-primary)]"
                      />
                      {draft.question.trim() && (
                        <div className="mt-1.5 space-y-2 rounded-xl border border-[var(--md-outline-variant)]/40 bg-[var(--md-surface-container)] p-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                            {isSeries ? 'Title Preview' : 'Front Preview'}
                          </p>
                          <MarkdownView
                            content={
                              isMulti && parsedMulti?.activeBlock
                                ? parsedMulti.displayMarkdown
                                : isFillin && parsedFillin
                                  ? parsedFillin.displayMarkdown
                                  : parsedYesNo.displayQuestion
                            }
                            renderMultiBlock={
                              isMulti && parsedMulti?.activeBlock
                                ? () => {
                                    const block = parsedMulti.activeBlock!;
                                    return (
                                      <MultiChoiceBlock
                                        elements={block.elements}
                                        correctIndices={new Set(block.correctIndices)}
                                        previewMode
                                        compact
                                      />
                                    );
                                  }
                                : undefined
                            }
                          />
                          {isMulti &&
                            parsedMulti?.errors.map((err, idx) => (
                              <p
                                key={`draft-multi-err-${idx}`}
                                role="alert"
                                className="flex items-start gap-1.5 rounded-lg bg-[var(--md-error-container)] px-2.5 py-2 text-[12px] font-medium text-[var(--md-on-error-container)]"
                              >
                                <Icon name="warning" size={15} className="mt-0.5 shrink-0" />
                                <span>{err.message}</span>
                              </p>
                            ))}
                          {isMulti &&
                            parsedMulti?.warnings.map((warn, idx) => (
                              <p
                                key={`draft-multi-warn-${idx}`}
                                role="status"
                                className="flex items-start gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/12 px-2.5 py-2 text-[12px] font-medium text-amber-950 dark:text-amber-100"
                              >
                                <Icon name="warning" size={15} className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-300" />
                                <span>{warn}</span>
                              </p>
                            ))}
                          {parsedFillin?.hasInvalidTokens && parsedFillin.malformedWarning && (
                            <p
                              role="alert"
                              className="flex items-start gap-1.5 rounded-lg bg-[var(--md-error-container)] px-2.5 py-2 text-[12px] font-medium text-[var(--md-on-error-container)]"
                            >
                              <Icon name="warning" size={15} className="mt-0.5 shrink-0" />
                              <span>{parsedFillin.malformedWarning}</span>
                            </p>
                          )}
                          {parsedFillin?.isFillin && (
                            <div className="space-y-2 border-t border-[var(--md-outline-variant)]/40 pt-2">
                              <div>
                                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--md-on-surface-variant)]">
                                  Shared pool
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {fillinPreviewPool.map((chip) => (
                                    <span
                                      key={chip.id}
                                      className="inline-flex items-center rounded-lg border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-high)] px-2.5 py-1 text-[12px] font-medium text-[var(--md-on-surface)]"
                                    >
                                      <MarkdownView
                                        content={chip.text}
                                        interactiveEmbeds={false}
                                        inline
                                        compact
                                        className="text-[12px] font-medium"
                                      />
                                    </span>
                                  ))}
                                </div>
                              </div>
                              <div>
                                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--md-on-surface-variant)]">
                                  Expected answers
                                </p>
                                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-[var(--md-on-surface)]">
                                  {parsedFillin.blanks.map((blank) => (
                                    <span key={blank.index} className="inline-flex items-baseline gap-1">
                                      <strong className="tabular-nums text-[var(--md-primary)]">
                                        {blank.index + 1}.
                                      </strong>
                                      <MarkdownView
                                        content={blank.answer}
                                        interactiveEmbeds={false}
                                        inline
                                        compact
                                        className="text-[12px]"
                                      />
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {isSeries && (
                      <div className="space-y-2 rounded-xl border border-[var(--md-outline-variant)]/50 bg-[var(--md-surface-container)] p-3">
                        <span className="block text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                          Ordered items (1 → {Math.max(2, seriesItems.length)})
                        </span>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={newItemInputs[draft.draftId] ?? ''}
                            onChange={(event) =>
                              setNewItemInputs((prev) => ({
                                ...prev,
                                [draft.draftId]: event.target.value,
                              }))
                            }
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') {
                                event.preventDefault();
                                handleAddItemToDraft(draft);
                              }
                            }}
                            placeholder="Add item…"
                            maxLength={SCHEMA_LIMITS.seriesItemMaxLength}
                            disabled={isBusy}
                            className="min-h-[44px] min-w-0 flex-1 rounded-xl bg-[var(--md-surface-container-highest)] px-3 text-[13px] text-[var(--md-on-surface)] outline-none ring-1 ring-[var(--md-outline-variant)] focus:ring-2 focus:ring-[var(--md-primary)]"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddItemToDraft(draft)}
                            disabled={isBusy || !(newItemInputs[draft.draftId] ?? '').trim()}
                            className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[var(--md-primary)] px-3.5 text-[13px] font-semibold text-[var(--md-on-primary)] disabled:opacity-45"
                          >
                            Add
                          </button>
                        </div>

                        <ol className="space-y-1.5">
                          {seriesItems.map((item, idx) => (
                            <li
                              key={`${draft.draftId}-item-${idx}`}
                              className="flex items-center gap-2 rounded-lg bg-[var(--md-surface-container-high)] px-2.5 py-1.5"
                            >
                              <span className="text-[11px] font-bold tabular-nums text-[var(--md-primary)]">
                                {idx + 1}.
                              </span>
                              <span className="min-w-0 flex-1 break-words text-[13px] text-[var(--md-on-surface)]">
                                <MarkdownView
                                  content={item}
                                  interactiveEmbeds={false}
                                  inline
                                  compact
                                  className="text-[13px]"
                                />
                              </span>
                              <button
                                type="button"
                                onClick={() => handleMoveDraftItem(draft, idx, idx - 1)}
                                disabled={isBusy || idx === 0}
                                aria-label={`Move draft item ${idx + 1} up`}
                                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container)] disabled:opacity-35"
                              >
                                <Icon name="arrow_upward" size={16} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveDraftItem(draft, idx, idx + 1)}
                                disabled={isBusy || idx === seriesItems.length - 1}
                                aria-label={`Move draft item ${idx + 1} down`}
                                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container)] disabled:opacity-35"
                              >
                                <Icon name="arrow_downward" size={16} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveDraftItem(draft, idx)}
                                disabled={isBusy}
                                aria-label={`Remove draft item ${idx + 1}`}
                                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:text-[var(--md-error)]"
                              >
                                <Icon name="close" size={16} />
                              </button>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor={`draft-a-${draft.draftId}`}
                        className="mb-1 block text-[12px] font-medium text-[var(--md-on-surface-variant)]"
                      >
                        {isSeries || isMulti || isFillin
                          ? 'Explanation (Optional Back Markdown)'
                          : 'Answer (Back Markdown)'}
                      </label>
                      <textarea
                        id={`draft-a-${draft.draftId}`}
                        value={draft.answer}
                        onChange={(event) =>
                          onUpdateDraft(draft.draftId, { answer: event.target.value })
                        }
                        rows={isSeries || isMulti || isFillin ? 3 : 4}
                        maxLength={SCHEMA_LIMITS.answerMax}
                        disabled={isBusy}
                        className="w-full resize-y rounded-xl bg-[var(--md-surface-container-highest)] px-3 py-2.5 text-[14px] leading-snug text-[var(--md-on-surface)] outline-none ring-1 ring-[var(--md-outline-variant)] focus:ring-2 focus:ring-[var(--md-primary)]"
                      />
                      {draft.answer.trim() && (
                        <div className="mt-1.5 rounded-xl border border-[var(--md-outline-variant)]/40 bg-[var(--md-surface-container)] p-3">
                          <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                            {isSeries || isMulti || isFillin ? 'Explanation Preview' : 'Back Preview'}
                          </p>
                          <MarkdownView content={draft.answer} />
                        </div>
                      )}
                    </div>
                  </div>
                ) : isSeries ? (
                  <div className="space-y-3">
                    {draft.question.trim() && (
                      <div className="space-y-1 rounded-xl bg-[var(--md-surface-container)]/50 p-3">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                          Title / Prompt
                        </span>
                        <MarkdownView content={draft.question} />
                      </div>
                    )}

                    <div className="space-y-2 rounded-xl bg-[var(--md-surface-container)]/50 p-3">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                        Correct Order
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {seriesItems.map((item, idx) => (
                          <span
                            key={`${draft.draftId}-chip-${idx}`}
                            className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-high)] px-3 py-1.5 text-[13px] font-medium text-[var(--md-on-surface)]"
                          >
                            <span className="shrink-0 text-[11px] font-bold tabular-nums text-[var(--md-primary)]">
                              {idx + 1}.
                            </span>
                            <MarkdownView
                              content={item}
                              interactiveEmbeds={false}
                              inline
                              compact
                              className="min-w-0 text-[13px] font-medium"
                            />
                          </span>
                        ))}
                      </div>
                    </div>

                    {draft.answer.trim() && (
                      <div className="space-y-1 rounded-xl bg-[var(--md-surface-container)]/50 p-3">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                          Explanation
                        </span>
                        <MarkdownView content={draft.answer} />
                      </div>
                    )}
                  </div>
                ) : isMulti && parsedMulti ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5 rounded-xl bg-[var(--md-surface-container)]/50 p-3">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                        Front
                      </span>
                      <MarkdownView
                        content={parsedMulti.displayMarkdown}
                        renderMultiBlock={
                          parsedMulti.activeBlock
                            ? () => {
                                const block = parsedMulti.activeBlock!;
                                return (
                                  <MultiChoiceBlock
                                    elements={block.elements}
                                    correctIndices={new Set(block.correctIndices)}
                                    previewMode
                                    compact
                                  />
                                );
                              }
                            : undefined
                        }
                      />
                    </div>

                    {parsedMulti.errors.map((err, idx) => (
                      <div
                        key={`view-multi-err-${idx}`}
                        role="alert"
                        className="flex items-start gap-2 rounded-xl bg-[var(--md-error-container)] px-3 py-2.5 text-[12px] font-medium text-[var(--md-on-error-container)]"
                      >
                        <Icon name="warning" size={16} className="mt-0.5 shrink-0" />
                        <span>{err.message} Tap Edit to fix or Reject this card.</span>
                      </div>
                    ))}

                    {parsedMulti.warnings.map((warn, idx) => (
                      <div
                        key={`view-multi-warn-${idx}`}
                        role="status"
                        className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/12 px-3 py-2 text-[12px] font-medium text-amber-950 dark:text-amber-100"
                      >
                        <Icon name="warning" size={16} className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-300" />
                        <span>{warn}</span>
                      </div>
                    ))}

                    {draft.answer.trim() && (
                      <div className="space-y-1 rounded-xl bg-[var(--md-surface-container)]/50 p-3">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                          Explanation
                        </span>
                        <MarkdownView content={draft.answer} />
                      </div>
                    )}
                  </div>
                ) : isFillin && parsedFillin ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5 rounded-xl bg-[var(--md-surface-container)]/50 p-3">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                        Front
                      </span>
                      <MarkdownView content={parsedFillin.displayMarkdown} />
                    </div>

                    {parsedFillin.hasInvalidTokens && parsedFillin.malformedWarning && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-xl bg-[var(--md-error-container)] px-3 py-2.5 text-[12px] font-medium text-[var(--md-on-error-container)]"
                      >
                        <Icon name="warning" size={16} className="mt-0.5 shrink-0" />
                        <span>{parsedFillin.malformedWarning} Tap Edit to fix or Reject this card.</span>
                      </div>
                    )}

                    {parsedFillin.isFillin && (
                      <div className="space-y-2.5 rounded-xl bg-[var(--md-surface-container)]/50 p-3">
                        <div>
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                            Shared pool
                          </span>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {fillinPreviewPool.map((chip) => (
                              <span
                                key={chip.id}
                                className="inline-flex max-w-full items-center rounded-xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-high)] px-3 py-1 text-[12px] font-medium text-[var(--md-on-surface)]"
                              >
                                <MarkdownView
                                  content={chip.text}
                                  interactiveEmbeds={false}
                                  inline
                                  compact
                                  className="min-w-0 text-[12px] font-medium"
                                />
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="border-t border-[var(--md-outline-variant)]/40 pt-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                            Correct answers
                          </span>
                          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1.5">
                            {parsedFillin.blanks.map((blank) => (
                              <span
                                key={blank.index}
                                className="inline-flex items-baseline gap-1 text-[13px] font-medium text-[var(--md-on-surface)]"
                              >
                                <span className="font-bold tabular-nums text-[var(--md-primary)]">
                                  {blank.index + 1}.
                                </span>
                                <MarkdownView
                                  content={blank.answer}
                                  interactiveEmbeds={false}
                                  inline
                                  compact
                                  className="text-[13px] font-medium"
                                />
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {draft.answer.trim() && (
                      <div className="space-y-1 rounded-xl bg-[var(--md-surface-container)]/50 p-3">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                          Explanation
                        </span>
                        <MarkdownView content={draft.answer} />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-1 rounded-xl bg-[var(--md-surface-container)]/50 p-3">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                        Front
                      </span>
                      <MarkdownView content={parsedYesNo.displayQuestion} />
                    </div>
                    <div className="space-y-1 rounded-xl bg-[var(--md-surface-container)]/50 p-3">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                        Back
                      </span>
                      <MarkdownView content={draft.answer} />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    data-no-swipe="true"
                    onClick={() => onRejectDraft(draft.draftId)}
                    onPointerDown={triggerRipple}
                    disabled={isBusy}
                    className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--md-surface-container-high)] px-3 text-[13px] font-medium text-[var(--md-error)] transition-transform active:scale-[0.97] disabled:opacity-50"
                  >
                    <Icon name="close" size={18} />
                    <span>Reject</span>
                  </button>

                  <button
                    type="button"
                    data-no-swipe="true"
                    onClick={() => toggleEdit(draft.draftId)}
                    onPointerDown={triggerRipple}
                    disabled={isBusy}
                    className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--md-surface-container-high)] px-3 text-[13px] font-medium text-[var(--md-on-surface)] transition-transform active:scale-[0.97] disabled:opacity-50"
                  >
                    <Icon name={isEditing ? 'done_all' : 'edit'} size={18} />
                    <span>{isEditing ? 'Done' : 'Edit'}</span>
                  </button>

                  <button
                    type="button"
                    data-no-swipe="true"
                    onClick={() => onApproveDraft(draft)}
                    onPointerDown={triggerRipple}
                    disabled={!canApprove}
                    className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--md-primary-container)] px-3 text-[13px] font-semibold text-[var(--md-on-primary-container)] transition-transform active:scale-[0.97] disabled:opacity-45"
                  >
                    <Icon name="check" size={18} />
                    <span>{busyDraftId === draft.draftId ? 'Saving' : 'Approve'}</span>
                  </button>
                </div>
              </article>
            </SwipeableRow>
          );
        })}
      </div>

      {totalPages > 1 && (
        <nav
          aria-label="Review queue pagination bottom"
          className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--md-surface-container-low)] px-3 py-2"
        >
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => {
              setPage((prev) => Math.max(0, prev - 1));
              window.scrollTo({ top: 0 });
            }}
            onPointerDown={triggerRipple}
            className="md-ripple-container inline-flex min-h-[42px] cursor-pointer items-center gap-1 rounded-full bg-[var(--md-surface-container-high)] px-3.5 text-[13px] font-medium text-[var(--md-on-surface)] transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon name="chevron_left" size={18} />
            <span>Prev</span>
          </button>

          <span className="text-[13px] font-semibold tabular-nums text-[var(--md-on-surface-variant)]">
            Page {safePage + 1} of {totalPages}
          </span>

          <button
            type="button"
            disabled={safePage >= totalPages - 1}
            onClick={() => {
              setPage((prev) => Math.min(totalPages - 1, prev + 1));
              window.scrollTo({ top: 0 });
            }}
            onPointerDown={triggerRipple}
            className="md-ripple-container inline-flex min-h-[42px] cursor-pointer items-center gap-1 rounded-full bg-[var(--md-surface-container-high)] px-3.5 text-[13px] font-medium text-[var(--md-on-surface)] transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span>Next</span>
            <Icon name="chevron_right" size={18} />
          </button>
        </nav>
      )}
    </section>
  );
}
