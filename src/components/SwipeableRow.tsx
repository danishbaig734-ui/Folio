import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Icon } from './Icon';

interface SwipeableRowProps {
  leftAction?: {
    label: string;
    icon: string;
    tone: 'primary' | 'error';
    onTrigger: () => void;
  };
  rightAction?: {
    label: string;
    icon: string;
    tone: 'primary' | 'error';
    onTrigger: () => void;
  };
  disabled?: boolean;
  children: ReactNode;
}

const SWIPE_THRESHOLD = 84;
const MAX_OFFSET = 128;

/**
 * Horizontal swipe container revealing colored Material 3 action backgrounds:
 * - Swiping RIGHT reveals `leftAction` (e.g. Study / Approve)
 * - Swiping LEFT reveals `rightAction` (e.g. Delete / Reject)
 */
export function SwipeableRow({
  leftAction,
  rightAction,
  disabled = false,
  children,
}: SwipeableRowProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [triggered, setTriggered] = useState(false);

  const startX = useRef<number | null>(null);
  const startY = useRef<number | null>(null);
  const lockedHorizontal = useRef(false);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || (!leftAction && !rightAction)) return;
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select, button[data-no-swipe="true"]')) {
      return;
    }
    startX.current = event.clientX;
    startY.current = event.clientY;
    lockedHorizontal.current = false;
    setIsDragging(false);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (startX.current === null || startY.current === null) return;
    const dx = event.clientX - startX.current;
    const dy = event.clientY - startY.current;

    if (!lockedHorizontal.current) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        startX.current = null;
        startY.current = null;
        return;
      }
      if (Math.abs(dx) > 12) {
        lockedHorizontal.current = true;
        setIsDragging(true);
        event.currentTarget.setPointerCapture(event.pointerId);
      } else {
        return;
      }
    }

    let next = dx;
    if (next > 0 && !leftAction) next = 0;
    if (next < 0 && !rightAction) next = 0;
    if (next > MAX_OFFSET) next = MAX_OFFSET;
    if (next < -MAX_OFFSET) next = -MAX_OFFSET;
    setOffsetX(next);
  };

  const finishDrag = () => {
    if (startX.current === null) return;
    const finalOffset = offsetX;
    startX.current = null;
    startY.current = null;
    lockedHorizontal.current = false;
    setIsDragging(false);

    if (finalOffset >= SWIPE_THRESHOLD && leftAction) {
      setTriggered(true);
      setOffsetX(0);
      window.setTimeout(() => {
        setTriggered(false);
        leftAction.onTrigger();
      }, 120);
      return;
    }

    if (finalOffset <= -SWIPE_THRESHOLD && rightAction) {
      setTriggered(true);
      setOffsetX(0);
      window.setTimeout(() => {
        setTriggered(false);
        rightAction.onTrigger();
      }, 120);
      return;
    }

    setOffsetX(0);
  };

  const showingLeft = offsetX > 8 && leftAction;
  const showingRight = offsetX < -8 && rightAction;
  const pastThreshold = Math.abs(offsetX) >= SWIPE_THRESHOLD;

  const leftBg =
    leftAction?.tone === 'error'
      ? 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)]'
      : 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]';

  const rightBg =
    rightAction?.tone === 'primary'
      ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
      : 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)]';

  return (
    <div className="relative overflow-hidden rounded-2xl">
      {/* Revealed background */}
      {showingLeft && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 flex items-center justify-start gap-2 rounded-2xl px-6 font-medium ${leftBg}`}
        >
          <span
            className="inline-flex items-center gap-2 transition-transform duration-150"
            style={{ transform: pastThreshold ? 'scale(1.06)' : 'scale(0.95)' }}
          >
            <Icon name={leftAction.icon} filled={pastThreshold} size={22} />
            <span className="text-[14px]">{leftAction.label}</span>
          </span>
        </div>
      )}

      {showingRight && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 flex items-center justify-end gap-2 rounded-2xl px-6 font-medium ${rightBg}`}
        >
          <span
            className="inline-flex items-center gap-2 transition-transform duration-150"
            style={{ transform: pastThreshold ? 'scale(1.06)' : 'scale(0.95)' }}
          >
            <span className="text-[14px]">{rightAction.label}</span>
            <Icon name={rightAction.icon} filled={pastThreshold} size={22} />
          </span>
        </div>
      )}

      {/* Foreground content */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        className="relative"
        style={{
          touchAction: 'pan-y',
          transform: `translateX(${offsetX}px) scale(${triggered ? 0.97 : 1})`,
          transition: isDragging ? 'none' : 'transform 240ms cubic-bezier(0.2, 0, 0, 1)',
        }}
      >
        {children}
      </div>
    </div>
  );
}
