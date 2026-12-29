import { useEffect, useState } from 'react';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

interface ConfirmSheetProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  confirmIcon?: string;
  pendingLabel?: string;
  destructive?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}

export function ConfirmSheet({
  isOpen,
  title,
  message,
  confirmLabel,
  confirmIcon = 'delete',
  pendingLabel = 'Working…',
  destructive = true,
  onClose,
  onConfirm,
}: ConfirmSheetProps) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setIsPending(false);
      setError(null);
    }
  }, [isOpen]);

  const handleConfirm = async () => {
    setError(null);
    setIsPending(true);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed. Please try again.');
    } finally {
      setIsPending(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      title={title}
      description={message}
      onClose={onClose}
      dismissible={!isPending}
    >
      <div className="space-y-4 pb-2">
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
            disabled={isPending}
            className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-surface-container-high)] px-5 text-[14px] font-medium text-[var(--md-on-surface)] transition-transform active:scale-[0.97] disabled:opacity-60"
          >
            <Icon name="close" size={18} />
            <span>Cancel</span>
          </button>

          <button
            type="button"
            onClick={() => void handleConfirm()}
            onPointerDown={triggerRipple}
            disabled={isPending}
            className={`md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-[14px] font-semibold transition-transform active:scale-[0.97] disabled:opacity-60 ${
              destructive
                ? 'bg-[var(--md-error)] text-[var(--md-on-error)]'
                : 'bg-[var(--md-primary)] text-[var(--md-on-primary)]'
            }`}
          >
            <Icon name={confirmIcon} size={18} />
            <span>{isPending ? pendingLabel : confirmLabel}</span>
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
