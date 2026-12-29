import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

interface EmptyStateProps {
  icon: string;
  title: string;
  description: string;
  actionLabel?: string;
  actionIcon?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionIcon = 'add',
  onAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl bg-[var(--md-surface-container-low)] px-6 py-12 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
        <Icon name={icon} size={30} />
      </div>

      <h2 className="mt-4 text-[18px] font-semibold leading-snug text-[var(--md-on-surface)]">
        {title}
      </h2>
      <p className="mt-2 max-w-xs text-[14px] leading-relaxed text-[var(--md-on-surface-variant)]">
        {description}
      </p>

      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          onPointerDown={triggerRipple}
          className="md-ripple-container mt-6 inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[14px] font-semibold text-[var(--md-on-primary)] transition-transform duration-150 hover:opacity-95 active:scale-[0.97]"
        >
          <Icon name={actionIcon} size={20} />
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
}
