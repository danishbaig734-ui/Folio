import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { extractMermaidViewBoxDimensions } from '../lib/mermaidRenderer';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

interface DiagramExpandModalProps {
  isOpen: boolean;
  title: string;
  svgMarkup: string;
  isDark: boolean;
  onClose: () => void;
}

const MIN_SCALE = 0.5;
const MAX_SCALE = 4;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_DISTANCE = 28;

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function getSvgDimensions(svgMarkup: string): { width: number; height: number } {
  const fromViewBox = extractMermaidViewBoxDimensions(svgMarkup);
  if (fromViewBox) return fromViewBox;

  const wMatch = /\bwidth\s*=\s*["']([\d.]+)(?:px)?["']/i.exec(svgMarkup);
  const hMatch = /\bheight\s*=\s*["']([\d.]+)(?:px)?["']/i.exec(svgMarkup);
  const width = wMatch ? Number.parseFloat(wMatch[1]) : 600;
  const height = hMatch ? Number.parseFloat(hMatch[1]) : 360;
  return {
    width: Number.isFinite(width) && width > 0 ? width : 600,
    height: Number.isFinite(height) && height > 0 ? height : 360,
  };
}

function rewriteSvgIds(svgMarkup: string, prefix: string): string {
  const ids = new Set<string>();
  const idRegex = /\bid="([^"]+)"/g;
  let match: RegExpExecArray | null = null;
  while ((match = idRegex.exec(svgMarkup)) !== null) {
    ids.add(match[1]);
  }
  if (ids.size === 0) return svgMarkup;

  let result = svgMarkup;
  ids.forEach((id) => {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nextId = `${prefix}-${id}`;
    result = result
      .replace(new RegExp(`\\bid="${escaped}"`, 'g'), `id="${nextId}"`)
      .replace(new RegExp(`url\\(#${escaped}\\)`, 'g'), `url(#${nextId})`)
      .replace(new RegExp(`href="#${escaped}"`, 'g'), `href="#${nextId}"`)
      .replace(new RegExp(`aria-labelledby="${escaped}"`, 'g'), `aria-labelledby="${nextId}"`);
  });
  return result;
}

export function DiagramExpandModal({
  isOpen,
  title,
  svgMarkup,
  isDark,
  onClose,
}: DiagramExpandModalProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const [scale, setScale] = useState(1);
  const [translate, setTranslate] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [fitScale, setFitScale] = useState(1);
  const [isGestureActive, setIsGestureActive] = useState(false);

  const scaleRef = useRef(1);
  const translateRef = useRef({ x: 0, y: 0 });
  const fitScaleRef = useRef(1);

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    distance: number;
    scale: number;
    centerX: number;
    centerY: number;
    translateX: number;
    translateY: number;
  } | null>(null);
  const panStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    translateX: number;
    translateY: number;
    moved: boolean;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  useEffect(() => {
    translateRef.current = translate;
  }, [translate]);

  const computeFitScale = useCallback(() => {
    const stage = stageRef.current;
    if (!stage || !svgMarkup) return 1;
    const rect = stage.getBoundingClientRect();
    const dims = getSvgDimensions(svgMarkup);
    const padX = Math.max(24, Math.min(48, rect.width * 0.06));
    const padY = Math.max(24, Math.min(48, rect.height * 0.06));
    const availW = Math.max(120, rect.width - padX);
    const availH = Math.max(120, rect.height - padY);
    const nextFit = Math.min(availW / dims.width, availH / dims.height);
    // Allow modest upscale for compact diagrams so they fill the expanded view comfortably.
    return clamp(nextFit, 0.2, 2.2);
  }, [svgMarkup]);

  const handleReset = useCallback(() => {
    const nextFit = computeFitScale();
    fitScaleRef.current = nextFit;
    setFitScale(nextFit);
    setScale(1);
    setTranslate({ x: 0, y: 0 });
  }, [computeFitScale]);

  // Inject SVG cleanly with unique IDs and unclipped natural dimensions.
  useLayoutEffect(() => {
    if (!isOpen) return;
    const container = contentRef.current;
    if (!container) return;

    container.innerHTML = rewriteSvgIds(svgMarkup, 'modal-diagram');
    const svgEl = container.querySelector('svg');
    if (svgEl) {
      const dims = getSvgDimensions(svgMarkup);
      svgEl.setAttribute('width', String(Math.round(dims.width)));
      svgEl.setAttribute('height', String(Math.round(dims.height)));
      svgEl.style.display = 'block';
      svgEl.style.maxWidth = 'none';
      svgEl.style.height = 'auto';
      svgEl.style.width = `${Math.round(dims.width)}px`;
    }

    const nextFit = computeFitScale();
    fitScaleRef.current = nextFit;
    setFitScale(nextFit);
    setScale(1);
    setTranslate({ x: 0, y: 0 });

    return () => {
      container.innerHTML = '';
    };
  }, [isOpen, svgMarkup, computeFitScale]);

  // Lock body scroll and intercept Escape/keyboard shortcuts while modal is open.
  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.dataset.diagramModalOpen = 'true';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        onClose();
        return;
      }
      if (event.key === '0' || event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        event.stopImmediatePropagation();
        handleReset();
        return;
      }
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        event.stopImmediatePropagation();
        setScale((prev) => clamp(prev * 1.25, MIN_SCALE, MAX_SCALE));
        return;
      }
      if (event.key === '-') {
        event.preventDefault();
        event.stopImmediatePropagation();
        setScale((prev) => clamp(prev / 1.25, MIN_SCALE, MAX_SCALE));
        return;
      }
      // Prevent Space / Enter / rating digits from flipping or rating the study card underneath.
      if (
        event.key === ' ' ||
        event.key === 'Enter' ||
        event.key === '1' ||
        event.key === '2' ||
        event.key === '3' ||
        event.key === '4'
      ) {
        const target = event.target as HTMLElement | null;
        if (!target || !target.closest('button')) {
          event.preventDefault();
        }
        event.stopImmediatePropagation();
      }
    };

    const handleResize = () => {
      const nextFit = computeFitScale();
      fitScaleRef.current = nextFit;
      setFitScale(nextFit);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleResize);
    return () => {
      document.body.style.overflow = previousOverflow;
      delete document.body.dataset.diagramModalOpen;
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [isOpen, onClose, handleReset, computeFitScale]);

  const toggleDoubleTapZoom = useCallback((clientX: number, clientY: number) => {
    const stage = stageRef.current;
    const currentScale = scaleRef.current;
    if (currentScale > 1.25) {
      setScale(1);
      setTranslate({ x: 0, y: 0 });
      return;
    }

    const nextScale = 2.25;
    if (stage) {
      const rect = stage.getBoundingClientRect();
      const offsetX = clientX - (rect.left + rect.width / 2);
      const offsetY = clientY - (rect.top + rect.height / 2);
      const ratio = nextScale / currentScale;
      setTranslate({
        x: translateRef.current.x * ratio - offsetX * (ratio - 1),
        y: translateRef.current.y * ratio - offsetY * (ratio - 1),
      });
    }
    setScale(nextScale);
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const stage = stageRef.current;
    if (stage && stage.setPointerCapture) {
      try {
        stage.setPointerCapture(event.pointerId);
      } catch {
        // Ignore if pointer cannot be captured.
      }
    }

    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    setIsGestureActive(true);

    if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      pinchStartRef.current = {
        distance: Math.max(dist, 1),
        scale: scaleRef.current,
        centerX: (p1.x + p2.x) / 2,
        centerY: (p1.y + p2.y) / 2,
        translateX: translateRef.current.x,
        translateY: translateRef.current.y,
      };
      panStartRef.current = null;
    } else if (pointersRef.current.size === 1) {
      panStartRef.current = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        translateX: translateRef.current.x,
        translateY: translateRef.current.y,
        moved: false,
      };
      pinchStartRef.current = null;
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const nextScale = clamp(
        pinchStartRef.current.scale * (dist / pinchStartRef.current.distance),
        MIN_SCALE,
        MAX_SCALE
      );
      const centerX = (p1.x + p2.x) / 2;
      const centerY = (p1.y + p2.y) / 2;
      const stage = stageRef.current;

      if (stage) {
        const rect = stage.getBoundingClientRect();
        const originX = rect.left + rect.width / 2;
        const originY = rect.top + rect.height / 2;
        const ratio = nextScale / pinchStartRef.current.scale;
        const nextX =
          (pinchStartRef.current.translateX - (pinchStartRef.current.centerX - originX)) * ratio +
          (centerX - originX);
        const nextY =
          (pinchStartRef.current.translateY - (pinchStartRef.current.centerY - originY)) * ratio +
          (centerY - originY);
        setTranslate({ x: nextX, y: nextY });
      }
      setScale(nextScale);
      return;
    }

    if (
      pointersRef.current.size === 1 &&
      panStartRef.current &&
      panStartRef.current.pointerId === event.pointerId
    ) {
      const dx = event.clientX - panStartRef.current.x;
      const dy = event.clientY - panStartRef.current.y;
      if (Math.hypot(dx, dy) > 6) {
        panStartRef.current.moved = true;
      }
      setTranslate({
        x: panStartRef.current.translateX + dx,
        y: panStartRef.current.translateY + dy,
      });
    }
  };

  const handlePointerUpOrCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const wasSingleTap =
      event.type === 'pointerup' &&
      panStartRef.current &&
      panStartRef.current.pointerId === event.pointerId &&
      !panStartRef.current.moved &&
      pointersRef.current.size === 1;

    pointersRef.current.delete(event.pointerId);

    if (wasSingleTap) {
      const now = Date.now();
      const prev = lastTapRef.current;
      if (
        prev &&
        now - prev.time < DOUBLE_TAP_MS &&
        Math.hypot(event.clientX - prev.x, event.clientY - prev.y) < DOUBLE_TAP_DISTANCE
      ) {
        toggleDoubleTapZoom(event.clientX, event.clientY);
        lastTapRef.current = null;
      } else {
        lastTapRef.current = { time: now, x: event.clientX, y: event.clientY };
      }
    }

    if (pointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (pointersRef.current.size === 1) {
      const [[remainingId, point]] = Array.from(pointersRef.current.entries());
      panStartRef.current = {
        pointerId: remainingId,
        x: point.x,
        y: point.y,
        translateX: translateRef.current.x,
        translateY: translateRef.current.y,
        moved: true,
      };
    } else if (pointersRef.current.size === 0) {
      panStartRef.current = null;
      setIsGestureActive(false);
    }
  };

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
    const nextScale = clamp(scaleRef.current * factor, MIN_SCALE, MAX_SCALE);
    const stage = stageRef.current;
    if (stage) {
      const rect = stage.getBoundingClientRect();
      const offsetX = event.clientX - (rect.left + rect.width / 2);
      const offsetY = event.clientY - (rect.top + rect.height / 2);
      const ratio = nextScale / scaleRef.current;
      setTranslate({
        x: translateRef.current.x * ratio - offsetX * (ratio - 1),
        y: translateRef.current.y * ratio - offsetY * (ratio - 1),
      });
    }
    setScale(nextScale);
  };

  if (!isOpen || typeof document === 'undefined') return null;

  const displayPercent = Math.round(scale * 100);
  const combinedScale = fitScale * scale;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-diagram-modal="true"
      className={`animate-md-fade fixed inset-0 z-[80] flex flex-col bg-[var(--md-surface)] text-[var(--md-on-surface)] ${
        isDark ? 'dark' : ''
      }`}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {/* Top toolbar */}
      <div
        className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--md-outline-variant)]/60 bg-[var(--md-surface-container-low)] px-3 py-2 sm:px-4"
        style={{ paddingTop: 'calc(8px + var(--safe-top))' }}
      >
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold leading-tight text-[var(--md-on-surface)]">
            {title}
          </h2>
          <p className="truncate text-[11px] text-[var(--md-on-surface-variant)]">
            Pinch or double-tap · Drag to pan
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span
            aria-label={`Zoom level ${displayPercent} percent`}
            className="rounded-full bg-[var(--md-surface-container-high)] px-2.5 py-1 text-[12px] font-semibold tabular-nums text-[var(--md-on-surface)]"
          >
            {displayPercent}%
          </span>

          <button
            type="button"
            aria-label="Close expanded diagram"
            onClick={(event) => {
              event.stopPropagation();
              onClose();
            }}
            onPointerDown={triggerRipple}
            className="md-ripple-container inline-flex h-[40px] w-[40px] cursor-pointer items-center justify-center rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] transition-colors hover:bg-[var(--md-surface-container-highest)]"
          >
            <Icon name="close" size={22} />
          </button>
        </div>
      </div>

      {/* Interactive pan/zoom canvas */}
      <div
        ref={stageRef}
        data-diagram-modal-stage="true"
        className={`relative flex flex-1 min-h-0 items-center justify-center overflow-hidden select-none bg-[var(--md-surface)] ${
          isGestureActive ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        style={{ touchAction: 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onWheel={handleWheel}
      >
        <div
          className="origin-center will-change-transform"
          style={{
            transform: `translate3d(${translate.x}px, ${translate.y}px, 0) scale(${combinedScale})`,
            transition: isGestureActive ? 'none' : 'transform 180ms cubic-bezier(0.2, 0, 0, 1)',
          }}
        >
          <div ref={contentRef} className="pointer-events-none" />
        </div>
      </div>

      {/* Subtle bottom zoom control bar */}
      <div
        className="flex shrink-0 items-center justify-center gap-3 border-t border-[var(--md-outline-variant)]/40 bg-[var(--md-surface-container-low)] px-4 py-2"
        style={{ paddingBottom: 'calc(8px + var(--safe-bottom))' }}
      >
        <button
          type="button"
          aria-label="Zoom out"
          onClick={(event) => {
            event.stopPropagation();
            setScale((prev) => clamp(prev / 1.25, MIN_SCALE, MAX_SCALE));
          }}
          className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] transition-colors hover:bg-[var(--md-surface-container-highest)]"
        >
          <Icon name="remove" size={20} />
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            handleReset();
          }}
          className="inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-full bg-[var(--md-primary-container)] px-4 text-[13px] font-semibold text-[var(--md-on-primary-container)]"
        >
          Reset zoom
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={(event) => {
            event.stopPropagation();
            setScale((prev) => clamp(prev * 1.25, MIN_SCALE, MAX_SCALE));
          }}
          className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] transition-colors hover:bg-[var(--md-surface-container-highest)]"
        >
          <Icon name="add" size={20} />
        </button>
      </div>
    </div>,
    document.body
  );
}
