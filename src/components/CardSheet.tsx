import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createShuffledFillinPool, parseFillinQuestion } from '../lib/fillinCard';
import { formatCount, validateRequiredText, type CardType } from '../lib/flashcards';
import { validateMarkdownEmbeds, type MarkdownValidationResult } from '../lib/markdownValidation';
import { formatMultiToken, parseMultiQuestion } from '../lib/multiCard';
import { validateSeriesItems } from '../lib/seriesCard';
import { SCHEMA_LIMITS } from '../lib/validation';
import { parseYesNoQuestion } from '../lib/yesNoCard';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import { MarkdownView } from './MarkdownView';
import { MultiChoiceBlock } from './MultiChoiceBlock';
import { triggerRipple } from './Ripple';

type EditorMode = 'generic' | 'series';

interface CardSheetProps {
  isOpen: boolean;
  title: string;
  descriptionText?: string;
  submitLabel: string;
  initialQuestion?: string;
  initialAnswer?: string;
  initialCardType?: CardType;
  initialSeriesItems?: string[];
  onClose: () => void;
  onSubmit: (values: {
    question: string;
    answer: string;
    cardType: CardType;
    seriesItems: string[];
  }) => Promise<void> | void;
}

const EMPTY_SERIES_ITEMS: string[] = [];

const EMPTY_VALIDATION: MarkdownValidationResult = {
  hasInvalid: false,
  invalidSmiles: [],
  invalidMermaid: [],
};

const CHEAT_SHEET_ITEMS = [
  {
    type: 'Inline math',
    syntax: '$...$',
    example: '$E = mc^2$',
  },
  {
    type: 'Block math & chemistry',
    syntax: '$$...$$ + \\ce{...}',
    example: '$$\\ce{2H2 + O2 -> 2H2O}$$',
  },
  {
    type: 'Inline SMILES',
    syntax: '@smiles{...}',
    example: '@smiles{c1ccccc1}',
  },
  {
    type: 'Block SMILES',
    syntax: '```smiles\\n...\\n```',
    example: '```smiles\nCC(=O)Oc1ccccc1C(=O)O\n```',
  },
  {
    type: 'Mermaid diagram',
    syntax: '```mermaid\\nflowchart TD\\n  A --> B\\n```',
    example: '```mermaid\nflowchart TD\n  A[Start] --> B{Choice}\n  B -->|Yes| C[Done]\n```',
  },
  {
    type: 'GFM formatting',
    syntax: '#, **, -, | tables |',
    example: '| Compound | State |\n| :--- | :--- |\n| Water | Liquid |',
  },
  {
    type: 'Yes/No flashcard',
    syntax: '@yesno{yes} or @yesno{no}',
    example: 'Is benzene aromatic?\n@yesno{yes}',
  },
  {
    type: 'Series (AI bridge)',
    syntax: 'special(series): A, B, C',
    example: 'Arrange by increasing boiling point\nspecial(series): $\\ce{CH4}$, $\\ce{NH3}$, @smiles{O}',
  },
  {
    type: 'Fill-in-the-blank',
    syntax: '@fillin{correct}{elements:opt1, opt2, opt3}',
    example: 'Water boils at @fillin{100 °C}{elements:0 °C, 100 °C, 212 °C} at sea level.',
  },
  {
    type: 'Multiple choice',
    syntax: '@multi{elements: opt1, opt2, opt3}{correct: opt1, opt3}',
    example: 'Which of these are noble gases?\n@multi{elements: Helium, Oxygen, Argon, Nitrogen}{correct: Helium, Argon}',
  },
];

const TEXTAREA_MIN_HEIGHT = 128;
const TEXTAREA_MAX_HEIGHT = 240;

function autoGrowTextarea(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = 'auto';
  const nextHeight = Math.min(
    TEXTAREA_MAX_HEIGHT,
    Math.max(TEXTAREA_MIN_HEIGHT, el.scrollHeight + 8)
  );
  el.style.height = `${nextHeight}px`;
  el.style.overflowY = el.scrollHeight + 8 > TEXTAREA_MAX_HEIGHT ? 'auto' : 'hidden';
}

export function CardSheet({
  isOpen,
  title,
  descriptionText,
  submitLabel,
  initialQuestion = '',
  initialAnswer = '',
  initialCardType,
  initialSeriesItems = EMPTY_SERIES_ITEMS,
  onClose,
  onSubmit,
}: CardSheetProps) {
  const [editorMode, setEditorMode] = useState<EditorMode>(() =>
    initialCardType === 'series' ? 'series' : 'generic'
  );
  const [question, setQuestion] = useState(initialQuestion);
  const [answer, setAnswer] = useState(initialAnswer);
  const [seriesItems, setSeriesItems] = useState<string[]>(initialSeriesItems);
  const [newItemInput, setNewItemInput] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [qValidation, setQValidation] = useState<MarkdownValidationResult>(EMPTY_VALIDATION);
  const [aValidation, setAValidation] = useState<MarkdownValidationResult>(EMPTY_VALIDATION);
  const [sValidation, setSValidation] = useState<MarkdownValidationResult>(EMPTY_VALIDATION);
  const [showCheatSheet, setShowCheatSheet] = useState(false);
  const [showFrontPreview, setShowFrontPreview] = useState(true);
  const [showBackPreview, setShowBackPreview] = useState(true);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showMultiBuilder, setShowMultiBuilder] = useState(false);
  const [builderOptions, setBuilderOptions] = useState<Array<{ text: string; correct: boolean }>>([
    { text: '', correct: true },
    { text: '', correct: false },
  ]);

  const frontRef = useRef<HTMLTextAreaElement | null>(null);
  const backRef = useRef<HTMLTextAreaElement | null>(null);
  const parsedFrontMulti = useMemo(
    () => (editorMode === 'series' ? null : parseMultiQuestion(question)),
    [editorMode, question]
  );
  const isMultiDraft = Boolean(editorMode !== 'series' && parsedFrontMulti?.hasMultiToken);
  const parsedFrontFillin = useMemo(
    () => (editorMode === 'series' || isMultiDraft ? null : parseFillinQuestion(question)),
    [editorMode, isMultiDraft, question]
  );
  const isFillinDraft = Boolean(
    editorMode !== 'series' &&
      !isMultiDraft &&
      parsedFrontFillin &&
      (parsedFrontFillin.isFillin || parsedFrontFillin.hasInvalidTokens)
  );
  const previewFillinPool = useMemo(() => {
    if (!parsedFrontFillin || !parsedFrontFillin.isFillin) return [];
    return createShuffledFillinPool(parsedFrontFillin.blanks, 'editor-preview', () => 0.42);
  }, [parsedFrontFillin]);
  const parsedFrontYesNo =
    editorMode === 'series' || isMultiDraft || isFillinDraft
      ? { isYesNo: false, correctAnswer: null, displayQuestion: question, malformedWarning: null }
      : parseYesNoQuestion(question);
  const seriesValidation = validateSeriesItems(seriesItems);
  const initialSeriesKey = initialSeriesItems.join('\u0000');

  const resizeFront = useCallback(() => autoGrowTextarea(frontRef.current), []);
  const resizeBack = useCallback(() => autoGrowTextarea(backRef.current), []);

  useEffect(() => {
    if (isOpen) {
      setEditorMode(initialCardType === 'series' ? 'series' : 'generic');
      setQuestion(initialQuestion);
      setAnswer(initialAnswer);
      setSeriesItems(initialSeriesKey ? initialSeriesKey.split('\u0000') : []);
      setNewItemInput('');
      setDragIndex(null);
      setError(null);
      setIsSubmitting(false);
      setShowCheatSheet(false);
      setShowMultiBuilder(false);
      setBuilderOptions([
        { text: '', correct: true },
        { text: '', correct: false },
      ]);
      setShowFrontPreview(true);
      setShowBackPreview(true);
    }
  }, [isOpen, initialQuestion, initialAnswer, initialCardType, initialSeriesKey]);

  useEffect(() => {
    if (!isOpen) return;
    resizeFront();
  }, [isOpen, question, editorMode, resizeFront]);

  useEffect(() => {
    if (!isOpen) return;
    resizeBack();
  }, [isOpen, answer, editorMode, resizeBack]);

  // Debounced validation for front / question
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void validateMarkdownEmbeds(question).then((res) => {
        if (!cancelled) setQValidation(res);
      });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [question]);

  // Debounced validation for back / answer
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void validateMarkdownEmbeds(answer).then((res) => {
        if (!cancelled) setAValidation(res);
      });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [answer]);

  // Debounced validation for Series items (@smiles{...})
  const seriesJoined = seriesItems.join('\n');
  useEffect(() => {
    if (editorMode !== 'series' || !seriesJoined.trim()) {
      setSValidation(EMPTY_VALIDATION);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void validateMarkdownEmbeds(seriesJoined).then((res) => {
        if (!cancelled) setSValidation(res);
      });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [editorMode, seriesJoined]);

  const handleCopyExample = async (exampleText: string, index: number) => {
    try {
      await navigator.clipboard.writeText(exampleText);
      setCopiedIndex(index);
      window.setTimeout(() => setCopiedIndex(null), 1800);
    } catch {
      // Fallback
    }
  };

  const handleAddSeriesItem = () => {
    const trimmed = newItemInput.trim();
    if (!trimmed) return;
    if (seriesItems.length >= SCHEMA_LIMITS.seriesMaxItems) {
      setError(`Series cards support up to ${SCHEMA_LIMITS.seriesMaxItems} items.`);
      return;
    }
    if (trimmed.length > SCHEMA_LIMITS.seriesItemMaxLength) {
      setError(`Each item must be ${SCHEMA_LIMITS.seriesItemMaxLength} characters or fewer.`);
      return;
    }
    setSeriesItems((prev) => [...prev, trimmed]);
    setNewItemInput('');
    if (error) setError(null);
  };

  const handleMoveSeriesItem = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= seriesItems.length ||
      toIndex >= seriesItems.length
    ) {
      return;
    }
    setSeriesItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  const handleRemoveSeriesItem = (indexToRemove: number) => {
    setSeriesItems((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    if (error) setError(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (editorMode === 'series') {
      if (!seriesValidation.valid) {
        setError(seriesValidation.error ?? 'Add at least 2 items in the correct order.');
        return;
      }
      setError(null);
      setIsSubmitting(true);
      try {
        await onSubmit({
          question: question.trim(),
          answer: answer.trim(),
          cardType: 'series',
          seriesItems: seriesValidation.items,
        });
        onClose();
      } catch (submitError) {
        setError(submitError instanceof Error ? submitError.message : 'Something went wrong.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const qError = validateRequiredText(question, 'Front');
    if (qError) {
      setError(qError);
      return;
    }

    if (parsedFrontMulti?.hasInvalidToken) {
      setError(parsedFrontMulti.primaryError ?? 'Fix invalid @multi syntax before saving.');
      return;
    }

    const isMultiCard = Boolean(parsedFrontMulti?.isMulti);

    if (!isMultiCard && parsedFrontFillin?.hasInvalidTokens) {
      setError(parsedFrontFillin.malformedWarning ?? 'Fix invalid @fillin syntax before saving.');
      return;
    }

    const isFillinCard = !isMultiCard && Boolean(parsedFrontFillin?.isFillin);
    if (!isMultiCard && !isFillinCard) {
      const aError = validateRequiredText(answer, 'Back');
      if (aError) {
        setError(aError);
        return;
      }
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmit({
        question: question.trim(),
        answer: answer.trim(),
        cardType: isMultiCard
          ? 'multi'
          : isFillinCard
            ? 'fillin'
            : parsedFrontYesNo.isYesNo
              ? 'yesno'
              : 'standard',
        seriesItems: [],
      });
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Something went wrong.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const textareaClassName =
    'box-border w-full resize-none rounded-2xl bg-[var(--md-surface-container-highest)] font-mono text-[14px] leading-[1.5] text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/60 outline-none ring-1 ring-[var(--md-outline-variant)] transition-shadow focus:ring-2 focus:ring-[var(--md-primary)] disabled:opacity-60';

  const textareaStyle = {
    minHeight: `${TEXTAREA_MIN_HEIGHT}px`,
    maxHeight: `${TEXTAREA_MAX_HEIGHT}px`,
    padding: '12px 14px',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  };

  const isSeriesMode = editorMode === 'series';

  return (
    <BottomSheet
      isOpen={isOpen}
      title={title}
      description={descriptionText}
      onClose={onClose}
      fullScreenMobile
      dismissible={!isSubmitting}
      footer={
        <div className="space-y-2">
          {error && (
            <p
              role="alert"
              className="rounded-xl bg-[var(--md-error-container)] px-3.5 py-2 text-[13px] text-[var(--md-on-error-container)]"
            >
              {error}
            </p>
          )}
          <div className="flex flex-row items-center gap-2 sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              onPointerDown={triggerRipple}
              disabled={isSubmitting}
              className="md-ripple-container inline-flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-surface-container-high)] px-5 text-[14px] font-medium text-[var(--md-on-surface)] transition-transform active:scale-[0.97] disabled:opacity-60 sm:flex-none"
            >
              <Icon name="close" size={18} />
              <span>Cancel</span>
            </button>

            <button
              type="submit"
              form="card-sheet-form"
              onPointerDown={triggerRipple}
              disabled={isSubmitting}
              className="md-ripple-container inline-flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[14px] font-semibold text-[var(--md-on-primary)] transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
            >
              <Icon name="check" size={18} />
              <span>{isSubmitting ? 'Saving…' : submitLabel}</span>
            </button>
          </div>
        </div>
      }
    >
      <form
        id="card-sheet-form"
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-5 pb-4"
        noValidate
      >
        {/* Top Segmented Card Type Selector */}
        <div className="space-y-1.5">
          <span className="block text-[12px] font-semibold uppercase tracking-wider text-[var(--md-on-surface-variant)]">
            Card type
          </span>
          <div
            role="tablist"
            aria-label="Flashcard type"
            className="grid grid-cols-2 gap-1 rounded-full bg-[var(--md-surface-container-high)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isSeriesMode}
              onClick={() => {
                setEditorMode('generic');
                setError(null);
              }}
              onPointerDown={triggerRipple}
              className={`md-ripple-container inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-[14px] font-semibold transition-colors ${
                !isSeriesMode
                  ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                  : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
              }`}
            >
              <Icon name="style" size={18} />
              <span>Generic</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isSeriesMode}
              onClick={() => {
                setEditorMode('series');
                setError(null);
              }}
              onPointerDown={triggerRipple}
              className={`md-ripple-container inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-[14px] font-semibold transition-colors ${
                isSeriesMode
                  ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                  : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
              }`}
            >
              <Icon name="format_list_numbered" size={18} />
              <span>Series</span>
            </button>
          </div>
          <p className="text-[12px] text-[var(--md-on-surface-variant)]">
            {isSeriesMode
              ? 'Arrange shuffled items into exact target order. Items support $...$, $\\ce{...}$, and @smiles{...}.'
              : 'Standard Front/Back Markdown card. Add @yesno{yes}/@yesno{no} for Yes/No, @fillin{ans}{elements:a, b} for Fill-in, or @multi{elements: a, b}{correct: a} for Multiple choice.'}
          </p>
        </div>

        {/* Collapsible Syntax Cheat Sheet */}
        <div className="overflow-hidden rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container)] transition-colors">
          <button
            type="button"
            onClick={() => setShowCheatSheet(!showCheatSheet)}
            onPointerDown={triggerRipple}
            aria-expanded={showCheatSheet}
            className="md-ripple-container flex w-full cursor-pointer items-center justify-between px-3.5 py-3 text-left text-[14px] font-semibold text-[var(--md-on-surface)]"
          >
            <div className="flex items-center gap-2.5">
              <Icon name="code" size={18} className="text-[var(--md-primary)]" />
              <span>Syntax cheat sheet</span>
            </div>
            <Icon
              name={showCheatSheet ? 'expand_less' : 'expand_more'}
              size={20}
              className="text-[var(--md-on-surface-variant)] transition-transform"
            />
          </button>

          {showCheatSheet && (
            <div className="border-t border-[var(--md-outline-variant)]/60 p-3.5 pt-3">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--md-outline-variant)] text-[11px] font-semibold uppercase tracking-wider text-[var(--md-on-surface-variant)]">
                      <th className="pb-2 pr-3">Type</th>
                      <th className="pb-2 pr-3">Syntax</th>
                      <th className="pb-2 text-right">Example</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--md-outline-variant)]/30">
                    {CHEAT_SHEET_ITEMS.map((item, idx) => (
                      <tr key={item.type} className="group">
                        <td className="whitespace-nowrap py-2.5 pr-3 font-medium text-[var(--md-on-surface)]">
                          {item.type}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[12px] text-[var(--md-on-surface-variant)]">
                          {item.syntax}
                        </td>
                        <td className="whitespace-nowrap py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => void handleCopyExample(item.example, idx)}
                            title="Copy example"
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[var(--md-surface-container-high)] px-2 py-1 font-mono text-[11px] text-[var(--md-primary)] transition-colors hover:bg-[var(--md-primary-container)]"
                          >
                            <Icon
                              name={copiedIndex === idx ? 'check' : 'content_copy'}
                              size={14}
                            />
                            <span>{copiedIndex === idx ? 'Copied' : 'Copy'}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Front / Prompt */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="card-front-input"
              className="text-[13px] font-semibold text-[var(--md-on-surface)]"
            >
              {isSeriesMode ? 'Title / Prompt (Optional Markdown)' : 'Front (Markdown)'}
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {!isSeriesMode && (
                <button
                  type="button"
                  onClick={() => setShowMultiBuilder((prev) => !prev)}
                  className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-full bg-[var(--md-surface-container-high)] px-2.5 text-[11px] font-semibold text-[var(--md-primary)] transition-colors hover:bg-[var(--md-primary-container)]"
                >
                  <Icon name="checklist" size={14} />
                  <span>{showMultiBuilder ? 'Hide builder' : 'Build multi-choice'}</span>
                </button>
              )}
              {qValidation.invalidSmiles.length > 0 && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--md-error-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-error-container)]"
                >
                  <Icon name="warning" size={13} />
                  <span>Invalid SMILES</span>
                </span>
              )}
              {qValidation.invalidMermaid.length > 0 && (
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

          {!isSeriesMode && showMultiBuilder && (
            <div className="space-y-2.5 rounded-2xl border border-[var(--md-outline-variant)]/70 bg-[var(--md-surface-container)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[var(--md-on-surface)]">
                  Build multi-choice token
                </span>
                <span className="text-[11px] text-[var(--md-on-surface-variant)]">
                  Tick all correct options
                </span>
              </div>
              <div className="space-y-2">
                {builderOptions.map((opt, idx) => (
                  <div key={`builder-opt-${idx}`} className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={opt.correct}
                      aria-label={`Mark option ${idx + 1} as ${opt.correct ? 'incorrect' : 'correct'}`}
                      onClick={() =>
                        setBuilderOptions((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, correct: !item.correct } : item))
                        )
                      }
                      className={`inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${
                        opt.correct
                          ? 'border-[var(--md-primary)] bg-[var(--md-primary-container)] text-[var(--md-primary)]'
                          : 'border-[var(--md-outline-variant)] bg-[var(--md-surface-container-low)] text-[var(--md-on-surface-variant)]'
                      }`}
                    >
                      <Icon name={opt.correct ? 'check_box' : 'check_box_outline_blank'} size={20} filled={opt.correct} />
                    </button>
                    <input
                      type="text"
                      value={opt.text}
                      placeholder={`Option ${idx + 1}`}
                      onChange={(event) => {
                        const val = event.target.value;
                        setBuilderOptions((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, text: val } : item))
                        );
                      }}
                      className="min-h-[40px] min-w-0 flex-1 rounded-xl bg-[var(--md-surface-container-highest)] px-3 text-[13px] text-[var(--md-on-surface)] outline-none ring-1 ring-[var(--md-outline-variant)] focus:ring-2 focus:ring-[var(--md-primary)]"
                    />
                    {builderOptions.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove option ${idx + 1}`}
                        onClick={() =>
                          setBuilderOptions((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:bg-[var(--md-error-container)] hover:text-[var(--md-on-error-container)]"
                      >
                        <Icon name="close" size={18} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setBuilderOptions((prev) => [...prev, { text: '', correct: false }])
                  }
                  className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-full bg-[var(--md-surface-container-high)] px-3 text-[12px] font-semibold text-[var(--md-on-surface)]"
                >
                  <Icon name="add" size={16} />
                  <span>Add option</span>
                </button>
                <button
                  type="button"
                  disabled={
                    builderOptions.filter((o) => o.text.trim()).length === 0 ||
                    builderOptions.filter((o) => o.text.trim() && o.correct).length === 0
                  }
                  onClick={() => {
                    const cleanElements = builderOptions.map((o) => o.text.trim()).filter(Boolean);
                    const cleanCorrect = builderOptions
                      .filter((o) => o.text.trim() && o.correct)
                      .map((o) => o.text.trim());
                    const token = formatMultiToken(cleanElements, cleanCorrect);
                    setQuestion((prev) => (prev.trim() ? `${prev.trimEnd()}\n${token}` : token));
                    setShowMultiBuilder(false);
                    setBuilderOptions([
                      { text: '', correct: true },
                      { text: '', correct: false },
                    ]);
                    if (error) setError(null);
                  }}
                  className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-full bg-[var(--md-primary)] px-4 text-[12px] font-semibold text-[var(--md-on-primary)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Icon name="add_task" size={16} />
                  <span>Insert token</span>
                </button>
              </div>
            </div>
          )}

          <div className="p-[2px]">
            <textarea
              ref={frontRef}
              id="card-front-input"
              value={question}
              onChange={(event) => {
                setQuestion(event.target.value);
                if (error) setError(null);
              }}
              placeholder={
                isSeriesMode
                  ? 'Optional prompt, e.g. "Arrange in decreasing electronegativity order"'
                  : 'Front prompt. Use $...$ for math, $\\ce{...}$ for chemistry, @smiles{...}, ```mermaid..., or @yesno{yes}...'
              }
              disabled={isSubmitting}
              maxLength={SCHEMA_LIMITS.questionMax}
              rows={isSeriesMode ? 3 : 5}
              className={textareaClassName}
              style={textareaStyle}
              autoFocus
            />
          </div>

          {!isSeriesMode && parsedFrontYesNo.malformedWarning && (
            <p
              role="status"
              className="flex items-center gap-2 rounded-xl bg-[var(--md-error-container)] px-3 py-2 text-[12px] font-medium text-[var(--md-on-error-container)]"
            >
              <Icon name="warning" size={16} className="shrink-0" />
              <span>{parsedFrontYesNo.malformedWarning}</span>
            </p>
          )}

          {!isSeriesMode &&
            parsedFrontMulti?.errors.map((err, idx) => (
              <p
                key={`multi-err-${idx}`}
                role="status"
                className="flex items-center gap-2 rounded-xl bg-[var(--md-error-container)] px-3 py-2 text-[12px] font-medium text-[var(--md-on-error-container)]"
              >
                <Icon name="warning" size={16} className="shrink-0" />
                <span>{err.message}</span>
              </p>
            ))}

          {!isSeriesMode &&
            parsedFrontMulti?.warnings.map((warn, idx) => (
              <p
                key={`multi-warn-${idx}`}
                role="status"
                className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/12 px-3 py-2 text-[12px] font-medium text-amber-950 dark:text-amber-100"
              >
                <Icon name="warning" size={16} className="shrink-0 text-amber-700 dark:text-amber-300" />
                <span>{warn}</span>
              </p>
            ))}

          {!isSeriesMode &&
            parsedFrontMulti?.isMulti &&
            !parsedFrontMulti.hasInvalidToken &&
            parsedFrontMulti.hasAllOptionsCorrect && (
              <p
                role="status"
                className="flex items-center gap-2 rounded-xl bg-[var(--md-surface-container-high)] px-3 py-2 text-[12px] font-medium text-[var(--md-on-surface-variant)]"
              >
                <Icon name="info" size={16} className="shrink-0 text-[var(--md-primary)]" />
                <span>All options are correct.</span>
              </p>
            )}

          {!isSeriesMode && !isMultiDraft && parsedFrontFillin?.hasInvalidTokens && (
            <p
              role="status"
              className="flex items-center gap-2 rounded-xl bg-[var(--md-error-container)] px-3 py-2 text-[12px] font-medium text-[var(--md-on-error-container)]"
            >
              <Icon name="warning" size={16} className="shrink-0" />
              <span>{parsedFrontFillin.malformedWarning}</span>
            </p>
          )}

          {!isSeriesMode &&
            !isMultiDraft &&
            parsedFrontFillin?.isFillin &&
            !parsedFrontFillin.hasInvalidTokens &&
            parsedFrontFillin.hasAutoAddedAnswers && (
              <p
                role="status"
                className="flex items-center gap-2 rounded-xl bg-[var(--md-surface-container-high)] px-3 py-2 text-[12px] font-medium text-[var(--md-on-surface-variant)]"
              >
                <Icon name="info" size={16} className="shrink-0 text-[var(--md-primary)]" />
                <span>
                  A blank’s answer wasn’t listed in its elements: options, so it was auto-added to the pool.
                </span>
              </p>
            )}

          {question.trim() && (
            <div className="rounded-2xl border border-[var(--md-outline-variant)]/50 bg-[var(--md-surface-container)]">
              <button
                type="button"
                onClick={() => setShowFrontPreview((prev) => !prev)}
                aria-expanded={showFrontPreview}
                className="flex w-full cursor-pointer items-center justify-between gap-2 px-[14px] py-2 text-left"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                    {isSeriesMode ? 'Live Title Preview' : 'Live Front Preview'}
                  </span>
                  {!isSeriesMode && parsedFrontMulti?.activeBlock && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--md-primary-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-primary-container)]">
                      Multiple choice · {formatCount(parsedFrontMulti.activeBlock.elements.length, 'option')} · {parsedFrontMulti.activeBlock.correct.length} correct
                    </span>
                  )}
                  {!isSeriesMode && !isMultiDraft && parsedFrontFillin?.isFillin && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--md-primary-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-primary-container)]">
                      Fill-in-the-blanks · {formatCount(parsedFrontFillin.blanks.length, 'blank')}
                    </span>
                  )}
                  {!isSeriesMode && parsedFrontYesNo.isYesNo && parsedFrontYesNo.correctAnswer && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--md-primary-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-primary-container)]">
                      Yes/No card · Correct:{' '}
                      {parsedFrontYesNo.correctAnswer === 'yes' ? 'Yes' : 'No'}
                    </span>
                  )}
                </div>
                <Icon
                  name={showFrontPreview ? 'expand_less' : 'expand_more'}
                  size={18}
                  className="text-[var(--md-on-surface-variant)]"
                />
              </button>
              {showFrontPreview && (
                <div
                  className="min-w-0 space-y-3 border-t border-[var(--md-outline-variant)]/30"
                  style={{ padding: '12px 14px', overflowY: 'visible' }}
                >
                  <MarkdownView
                    content={
                      isSeriesMode
                        ? question
                        : parsedFrontMulti?.activeBlock
                          ? parsedFrontMulti.displayMarkdown
                          : parsedFrontFillin?.isFillin
                            ? parsedFrontFillin.displayMarkdown
                            : parsedFrontYesNo.displayQuestion
                    }
                    renderMultiBlock={
                      !isSeriesMode && parsedFrontMulti?.activeBlock
                        ? () => {
                            const block = parsedFrontMulti.activeBlock!;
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
                  {!isSeriesMode && parsedFrontFillin?.isFillin && previewFillinPool.length > 0 && (
                    <div className="space-y-1.5 rounded-xl bg-[var(--md-surface-container-low)] p-2.5">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--md-on-surface-variant)]">
                        Sample shared pool
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {previewFillinPool.map((chip) => (
                          <span
                            key={chip.id}
                            className="inline-flex min-h-[34px] max-w-full items-center rounded-lg border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-high)] px-2.5 py-1 text-[12px] font-medium text-[var(--md-on-surface)]"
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
                  )}
                  {!isSeriesMode && parsedFrontYesNo.isYesNo && (
                    <div
                      aria-hidden="true"
                      className="grid grid-cols-2 gap-2 pt-1 opacity-75"
                    >
                      <button
                        type="button"
                        disabled
                        className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-high)] px-3 text-[13px] font-semibold text-[var(--md-on-surface)]"
                      >
                        <Icon name="check_circle_outline" size={16} />
                        <span>Yes</span>
                      </button>
                      <button
                        type="button"
                        disabled
                        className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-high)] px-3 text-[13px] font-semibold text-[var(--md-on-surface)]"
                      >
                        <Icon name="highlight_off" size={16} />
                        <span>No</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Ordered Items Editor (Series Mode) */}
        {isSeriesMode && (
          <div className="space-y-3 rounded-2xl border border-[var(--md-outline-variant)]/70 bg-[var(--md-surface-container-low)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="series-item-input"
                className="text-[13px] font-semibold text-[var(--md-on-surface)]"
              >
                Ordered items (1 → {Math.max(2, seriesItems.length)})
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {sValidation.invalidSmiles.length > 0 && (
                  <span
                    role="status"
                    className="inline-flex items-center gap-1 rounded-md bg-[var(--md-error-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-error-container)]"
                  >
                    <Icon name="warning" size={13} />
                    <span>Invalid SMILES</span>
                  </span>
                )}
                <span className="text-[12px] font-medium tabular-nums text-[var(--md-on-surface-variant)]">
                  {seriesItems.length} / {SCHEMA_LIMITS.seriesMaxItems} items
                </span>
              </div>
            </div>

            <div className="flex items-stretch gap-2">
              <input
                id="series-item-input"
                type="text"
                value={newItemInput}
                onChange={(event) => setNewItemInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    handleAddSeriesItem();
                  }
                }}
                placeholder="Type text, $...$, $\\ce{...}$, or @smiles{...} and press Add…"
                maxLength={SCHEMA_LIMITS.seriesItemMaxLength}
                disabled={isSubmitting}
                className="min-h-[48px] min-w-0 flex-1 rounded-xl bg-[var(--md-surface-container-highest)] px-3.5 text-[14px] text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/60 outline-none ring-1 ring-[var(--md-outline-variant)] focus:ring-2 focus:ring-[var(--md-primary)]"
              />
              <button
                type="button"
                onClick={handleAddSeriesItem}
                onPointerDown={triggerRipple}
                disabled={isSubmitting || !newItemInput.trim()}
                className="md-ripple-container inline-flex min-h-[48px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--md-primary)] px-4 text-[14px] font-semibold text-[var(--md-on-primary)] transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Icon name="add" size={18} />
                <span>Add</span>
              </button>
            </div>

            {!seriesValidation.valid && (
              <p className="text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                {seriesValidation.error}
              </p>
            )}

            {seriesItems.length > 0 && (
              <ol className="space-y-2" aria-label="Series correct order">
                {seriesItems.map((item, idx) => (
                  <li
                    key={`${idx}-${item}`}
                    draggable={!isSubmitting}
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null && dragIndex !== idx) {
                        handleMoveSeriesItem(dragIndex, idx);
                      }
                      setDragIndex(null);
                    }}
                    onDragEnd={() => setDragIndex(null)}
                    className={`flex items-center gap-2 rounded-xl border border-[var(--md-outline-variant)]/60 bg-[var(--md-surface-container)] p-2 transition-opacity ${
                      dragIndex === idx ? 'opacity-60' : ''
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="inline-flex h-7 w-7 shrink-0 cursor-grab items-center justify-center rounded-lg bg-[var(--md-primary-container)] text-[12px] font-bold tabular-nums text-[var(--md-on-primary-container)]"
                    >
                      {idx + 1}
                    </span>

                    <span className="min-w-0 flex-1 break-words px-1 text-[14px] font-medium text-[var(--md-on-surface)]">
                      <MarkdownView
                        content={item}
                        interactiveEmbeds={false}
                        inline
                        compact
                        className="text-[14px] font-medium"
                      />
                    </span>

                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => handleMoveSeriesItem(idx, idx - 1)}
                        disabled={isSubmitting || idx === 0}
                        aria-label={`Move item ${idx + 1} up`}
                        title="Move up"
                        className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-[var(--md-on-surface-variant)] transition-colors hover:bg-[var(--md-surface-container-high)] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <Icon name="arrow_upward" size={18} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveSeriesItem(idx, idx + 1)}
                        disabled={isSubmitting || idx === seriesItems.length - 1}
                        aria-label={`Move item ${idx + 1} down`}
                        title="Move down"
                        className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-[var(--md-on-surface-variant)] transition-colors hover:bg-[var(--md-surface-container-high)] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <Icon name="arrow_downward" size={18} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveSeriesItem(idx)}
                        disabled={isSubmitting}
                        aria-label={`Remove item ${idx + 1}`}
                        title="Remove item"
                        className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-[var(--md-on-surface-variant)] transition-colors hover:bg-[var(--md-error-container)] hover:text-[var(--md-on-error-container)]"
                      >
                        <Icon name="close" size={18} />
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {/* Live Series Preview */}
            {seriesItems.length > 0 && (
              <div className="space-y-2 rounded-xl border border-[var(--md-outline-variant)]/40 bg-[var(--md-surface-container)] p-3">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                  Live Order Preview
                </span>
                <div className="flex flex-wrap gap-2">
                  {seriesItems.map((item, idx) => (
                    <span
                      key={`preview-${idx}-${item}`}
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
            )}
          </div>
        )}

        {/* Back / Answer / Explanation */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="card-back-input"
              className="text-[13px] font-semibold text-[var(--md-on-surface)]"
            >
              {isSeriesMode || parsedFrontMulti?.isMulti || parsedFrontFillin?.isFillin
                ? 'Explanation (Optional Back Markdown)'
                : 'Back (Markdown)'}
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {aValidation.invalidSmiles.length > 0 && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--md-error-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--md-on-error-container)]"
                >
                  <Icon name="warning" size={13} />
                  <span>Invalid SMILES</span>
                </span>
              )}
              {aValidation.invalidMermaid.length > 0 && (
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

          <div className="p-[2px]">
            <textarea
              ref={backRef}
              id="card-back-input"
              value={answer}
              onChange={(event) => {
                setAnswer(event.target.value);
                if (error) setError(null);
              }}
              placeholder={
                isSeriesMode
                  ? 'Optional explanation or mnemonic revealed after checking your sequence...'
                  : parsedFrontMulti?.isMulti
                    ? 'Optional explanation or reasoning revealed after checking your choices...'
                    : parsedFrontFillin?.isFillin
                      ? 'Optional explanation or mnemonic revealed after checking your blanks...'
                      : 'Back answer. Supports $\\ce{...}$ chemistry, @smiles{...}, Mermaid diagrams, lists, and tables...'
              }
              disabled={isSubmitting}
              maxLength={SCHEMA_LIMITS.answerMax}
              rows={isSeriesMode || parsedFrontMulti?.isMulti || parsedFrontFillin?.isFillin ? 3 : 5}
              className={textareaClassName}
              style={textareaStyle}
            />
          </div>

          {answer.trim() && (
            <div className="rounded-2xl border border-[var(--md-outline-variant)]/50 bg-[var(--md-surface-container)]">
              <button
                type="button"
                onClick={() => setShowBackPreview((prev) => !prev)}
                aria-expanded={showBackPreview}
                className="flex w-full cursor-pointer items-center justify-between px-[14px] py-2 text-left"
              >
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--md-primary)]">
                  {isSeriesMode || parsedFrontMulti?.isMulti || parsedFrontFillin?.isFillin
                    ? 'Live Explanation Preview'
                    : 'Live Back Preview'}
                </span>
                <Icon
                  name={showBackPreview ? 'expand_less' : 'expand_more'}
                  size={18}
                  className="text-[var(--md-on-surface-variant)]"
                />
              </button>
              {showBackPreview && (
                <div
                  className="min-w-0 border-t border-[var(--md-outline-variant)]/30"
                  style={{ padding: '12px 14px', overflowY: 'visible' }}
                >
                  <MarkdownView content={answer} />
                </div>
              )}
            </div>
          )}
        </div>
      </form>
    </BottomSheet>
  );
}
