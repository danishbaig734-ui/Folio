import type { MultiChoiceOptionEvaluation } from '../lib/multiCard';
import { triggerRipple } from './Ripple';
import { Icon } from './Icon';
import { MarkdownView } from './MarkdownView';

export interface MultiChoiceBlockProps {
  elements: readonly string[];
  selectedIndices?: ReadonlySet<number>;
  correctIndices?: ReadonlySet<number>;
  checked?: boolean;
  disabled?: boolean;
  previewMode?: boolean;
  compact?: boolean;
  evaluation?: readonly MultiChoiceOptionEvaluation[] | null;
  onToggleOption?: (index: number) => void;
}

export function MultiChoiceBlock({
  elements,
  selectedIndices,
  correctIndices,
  checked = false,
  disabled = false,
  previewMode = false,
  compact = false,
  evaluation = null,
  onToggleOption,
}: MultiChoiceBlockProps) {
  const isInteractive = !disabled && !checked && !previewMode && Boolean(onToggleOption);

  return (
    <div
      data-multi-choice-block="true"
      className={`my-2.5 flex w-full flex-col ${compact ? 'gap-1.5' : 'gap-2.5'} text-left`}
      role={isInteractive ? 'group' : undefined}
      aria-label="Multiple choice options"
      onClick={isInteractive ? (event) => event.stopPropagation() : undefined}
    >
      {elements.map((label, index) => {
        const optionEval = evaluation?.[index];
        const isSelected = Boolean(selectedIndices?.has(index));
        const isCorrectPreview = Boolean(previewMode && correctIndices?.has(index));

        let status:
          | 'preview-correct'
          | 'preview-neutral'
          | 'correct-selected'
          | 'correct-missed'
          | 'incorrect-selected'
          | 'incorrect-unselected'
          | 'selected'
          | 'unchecked' = 'unchecked';

        if (previewMode) {
          status = isCorrectPreview ? 'preview-correct' : 'preview-neutral';
        } else if (checked && optionEval) {
          status = optionEval.status;
        } else if (isSelected) {
          status = 'selected';
        }

        let containerClass =
          'border-[var(--md-outline-variant)] bg-[var(--md-surface-container-low)] text-[var(--md-on-surface)]';
        let iconName = 'check_box_outline_blank';
        let iconClass = 'text-[var(--md-on-surface-variant)]';
        let badgeLabel: string | null = null;
        let badgeClass = '';

        switch (status) {
          case 'preview-correct':
            containerClass =
              'border-emerald-600/50 bg-emerald-500/10 text-[var(--md-on-surface)] dark:border-emerald-400/50 dark:bg-emerald-400/10';
            iconName = 'check_circle';
            iconClass = 'text-emerald-700 dark:text-emerald-300';
            badgeLabel = 'Correct';
            badgeClass =
              'bg-emerald-500/15 text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-200';
            break;
          case 'preview-neutral':
            containerClass =
              'border-[var(--md-outline-variant)]/75 bg-[var(--md-surface-container-low)] text-[var(--md-on-surface)]/85';
            iconName = 'check_box_outline_blank';
            iconClass = 'text-[var(--md-on-surface-variant)]/65';
            break;
          case 'selected':
            containerClass =
              'border-[var(--md-primary)] bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] shadow-xs';
            iconName = 'check_box';
            iconClass = 'text-[var(--md-primary)]';
            break;
          case 'correct-selected':
            containerClass =
              'border-emerald-600 bg-emerald-500/14 text-emerald-950 dark:border-emerald-400 dark:bg-emerald-400/15 dark:text-emerald-100';
            iconName = 'check_circle';
            iconClass = 'text-emerald-700 dark:text-emerald-300';
            badgeLabel = 'Correct';
            badgeClass =
              'bg-emerald-600/15 text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-200';
            break;
          case 'correct-missed':
            containerClass =
              'border-amber-600 bg-amber-500/14 text-amber-950 dark:border-amber-400 dark:bg-amber-400/15 dark:text-amber-100';
            iconName = 'error_outline';
            iconClass = 'text-amber-700 dark:text-amber-300';
            badgeLabel = 'Missed';
            badgeClass =
              'bg-amber-600/18 text-amber-900 dark:bg-amber-400/22 dark:text-amber-100';
            break;
          case 'incorrect-selected':
            containerClass =
              'border-[var(--md-error)] bg-[var(--md-error-container)]/75 text-[var(--md-on-error-container)]';
            iconName = 'cancel';
            iconClass = 'text-[var(--md-error)]';
            badgeLabel = 'Wrong pick';
            badgeClass =
              'bg-[var(--md-error)]/15 text-[var(--md-error)] dark:bg-[var(--md-error)]/25';
            break;
          case 'incorrect-unselected':
            containerClass =
              'border-[var(--md-outline-variant)]/55 bg-[var(--md-surface-container-low)]/55 text-[var(--md-on-surface-variant)] opacity-80';
            iconName = 'check_box_outline_blank';
            iconClass = 'text-[var(--md-on-surface-variant)]/55';
            break;
          case 'unchecked':
          default:
            containerClass =
              'border-[var(--md-outline-variant)] bg-[var(--md-surface-container-low)] text-[var(--md-on-surface)] hover:border-[var(--md-primary)]/60 hover:bg-[var(--md-surface-container)]';
            iconName = 'check_box_outline_blank';
            iconClass = 'text-[var(--md-on-surface-variant)]';
            break;
        }

        const heightClass = compact ? 'min-h-[40px] px-3 py-1.5 rounded-xl' : 'min-h-[48px] px-3.5 py-2.5 rounded-2xl';
        const labelClass = compact ? 'text-[13px]' : 'text-[15px]';

        if (!isInteractive) {
          return (
            <div
              key={`multi-opt-${index}`}
              data-multi-option={index}
              data-multi-status={status}
              className={`flex w-full min-w-0 items-center gap-3 border-[1.5px] transition-colors motion-reduce:transition-none ${heightClass} ${containerClass}`}
            >
              <span className={`flex shrink-0 items-center justify-center ${iconClass}`}>
                <Icon
                  name={iconName}
                  size={compact ? 18 : 22}
                  filled={status === 'correct-selected' || status === 'incorrect-selected'}
                />
              </span>
              <span className={`min-w-0 flex-1 break-words font-medium leading-snug ${labelClass}`}>
                <MarkdownView
                  content={label}
                  inline
                  compact={compact}
                  surface={status === 'selected' ? 'primary-container' : 'default'}
                  interactiveEmbeds={false}
                />
              </span>
              {badgeLabel && (
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide ${badgeClass}`}
                >
                  {badgeLabel}
                </span>
              )}
            </div>
          );
        }

        return (
          <button
            key={`multi-opt-${index}`}
            type="button"
            data-multi-option={index}
            data-multi-selected={isSelected ? 'true' : 'false'}
            aria-pressed={isSelected}
            onPointerDown={triggerRipple}
            onClick={(event) => {
              event.stopPropagation();
              onToggleOption?.(index);
            }}
            className={`ripple-surface flex w-full min-w-0 cursor-pointer items-center gap-3 border-[1.5px] text-left transition-[background-color,border-color,transform] duration-150 active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--md-primary)] ${heightClass} ${containerClass}`}
          >
            <span className={`flex shrink-0 items-center justify-center ${iconClass}`}>
              <Icon name={iconName} size={compact ? 18 : 22} filled={isSelected} />
            </span>
            <span className={`min-w-0 flex-1 break-words font-medium leading-snug ${labelClass}`}>
              <MarkdownView
                content={label}
                inline
                compact={compact}
                surface={isSelected ? 'primary-container' : 'default'}
                interactiveEmbeds={false}
              />
            </span>
          </button>
        );
      })}
    </div>
  );
}
