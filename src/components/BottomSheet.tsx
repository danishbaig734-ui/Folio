import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

interface BottomSheetProps {
  isOpen: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  stickyHeader?: ReactNode;
  footer?: ReactNode;
  fullScreenMobile?: boolean;
  dismissible?: boolean;
}

export function BottomSheet({
  isOpen,
  title,
  description,
  onClose,
  children,
  stickyHeader,
  footer,
  fullScreenMobile = false,
  dismissible = true,
}: BottomSheetProps) {
  const [dragOffset, setDragOffset] = useState(0);
  const dragStartY = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDragOffset(0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismissible) {
        event.preventDefault();
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, dismissible]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleDragStart = (event: PointerEvent<HTMLDivElement>) => {
    if (!dismissible) return;
    dragStartY.current = event.clientY;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleDragMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragStartY.current === null) return;
    const delta = event.clientY - dragStartY.current;
    setDragOffset(delta > 0 ? delta : 0);
  };

  const handleDragEnd = () => {
    if (dragStartY.current === null) return;
    const shouldClose = dragOffset > 96;
    dragStartY.current = null;
    setDragOffset(0);
    if (shouldClose && dismissible) {
      onClose();
    }
  };

  const dialogClassName = fullScreenMobile
    ? 'animate-sheet-up md-elev-2 flex h-[100dvh] max-h-[100dvh] w-full max-w-2xl flex-col rounded-none bg-[var(--md-surface-container-low)] text-[var(--md-on-surface)] sm:h-auto sm:max-h-[92dvh] sm:rounded-t-[28px]'
    : 'animate-sheet-up md-elev-2 flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-[28px] bg-[var(--md-surface-container-low)] text-[var(--md-on-surface)]';

  return createPortal(
    <div
      className="animate-scrim-in fixed inset-0 z-[60] flex items-end justify-center bg-[var(--md-scrim)] backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (dismissible && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        aria-describedby={description ? 'sheet-description' : undefined}
        className={dialogClassName}
        style={{
          transform: dragOffset > 0 ? `translateY(${dragOffset}px)` : undefined,
          transition:
            dragStartY.current !== null ? 'none' : 'transform 220ms cubic-bezier(0.2, 0, 0, 1)',
          paddingTop: fullScreenMobile ? 'var(--safe-top, 0px)' : undefined,
          paddingBottom: footer ? undefined : 'calc(16px + var(--safe-bottom))',
        }}
      >
        {/* Drag handle zone (hidden on full-screen mobile header to maximize space) */}
        <div
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
          className={`shrink-0 cursor-grab touch-none items-center justify-center pb-2 pt-3 active:cursor-grabbing ${
            fullScreenMobile ? 'hidden sm:flex' : 'flex'
          }`}
        >
          <span
            aria-hidden="true"
            className="h-1 w-8 rounded-full bg-[var(--md-outline-variant)]"
          />
        </div>

        {/* Pinned Header */}
        <div
          className={`flex shrink-0 items-start justify-between gap-3 px-4 pb-3 sm:px-6 ${
            fullScreenMobile
              ? 'border-b border-[var(--md-outline-variant)]/50 pt-3 sm:border-b-0 sm:pt-1'
              : 'pt-1'
          }`}
        >
          <div className="min-w-0">
            <h2
              id="sheet-title"
              className="text-balance text-[20px] font-semibold leading-snug tracking-tight text-[var(--md-on-surface)]"
            >
              {title}
            </h2>
            {description && (
              <p
                id="sheet-description"
                className="mt-0.5 text-[13px] leading-relaxed text-[var(--md-on-surface-variant)]"
              >
                {description}
              </p>
            )}
          </div>
          {dismissible && (
            <button
              type="button"
              onClick={onClose}
              onPointerDown={triggerRipple}
              title="Close"
              aria-label="Close sheet"
              className="md-ripple-container inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--md-on-surface-variant)] transition-colors hover:bg-[var(--md-surface-container-high)]"
            >
              <Icon name="close" size={22} />
            </button>
          )}
        </div>

        {/* Optional pinned preview/sub-header directly below the title */}
        {stickyHeader && (
          <div className="shrink-0 border-b border-[var(--md-outline-variant)]/50 px-4 pb-3 pt-1 sm:px-6">
            {stickyHeader}
          </div>
        )}

        {/* Scrollable body */}
        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-6"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {children}
        </div>

        {/* Pinned sticky footer */}
        {footer && (
          <div
            className="shrink-0 border-t border-[var(--md-outline-variant)]/60 bg-[var(--md-surface-container-low)] px-4 pt-3 sm:px-6"
            style={{ paddingBottom: 'calc(12px + var(--safe-bottom))' }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
