import { useEffect } from 'react';
import { triggerRipple } from './Ripple';

export interface SnackbarState {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'default' | 'error';
}

interface SnackbarProps {
  snackbar: SnackbarState | null;
  onDismiss: () => void;
  hasBottomNav?: boolean;
}

export function Snackbar({ snackbar, onDismiss }: SnackbarProps) {
  useEffect(() => {
    if (!snackbar) return;
    const timer = window.setTimeout(onDismiss, snackbar.actionLabel ? 2600 : 1800);
    return () => window.clearTimeout(timer);
  }, [snackbar, onDismiss]);

  if (!snackbar) return null;

  const isError = snackbar.tone === 'error';

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4"
      style={{ top: 'calc(14px + var(--safe-top))' }}
    >
      <div
        className={`animate-toast-top pointer-events-auto flex w-fit max-w-[min(calc(100vw-2rem),320px)] items-center gap-2 rounded-full border px-3.5 py-1.5 shadow-md backdrop-blur-md ${
          isError
            ? 'border-[var(--md-error)]/25 bg-[var(--md-error-container)] text-[var(--md-on-error-container)]'
            : 'border-[var(--md-outline-variant)]/70 bg-[var(--md-surface-container-lowest)]/95 text-[var(--md-on-surface)] dark:border-[var(--md-outline-variant)]/60 dark:bg-[var(--md-surface-container-high)]/95'
        }`}
      >
        <p className="text-[12.5px] font-medium leading-snug">{snackbar.message}</p>
        {snackbar.actionLabel && snackbar.onAction && (
          <button
            type="button"
            onClick={() => {
              snackbar.onAction?.();
              onDismiss();
            }}
            onPointerDown={triggerRipple}
            className={`md-ripple-container inline-flex h-7 shrink-0 cursor-pointer items-center rounded-full px-2 text-[12px] font-semibold ${
              isError ? 'text-[var(--md-error)]' : 'text-[var(--md-primary)]'
            }`}
          >
            {snackbar.actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}
