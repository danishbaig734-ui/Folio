import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { formatCount, getFolderStats, type Folder } from '../lib/flashcards';
import { resolveFolderIcon } from '../lib/folderIcons';
import {
  BUCKET_SEGMENT_COLORS,
  buildFolderSilhouettePath,
  computeFolderCardTheme,
  computeFolderTitleFontSize,
  formatBucketPercentage,
  generateFolderCracks,
  getBucketDetailLabels,
  getCachedEdgeFrostDataUrl,
  getCachedPaperGrainDataUrl,
  getDueStripeBackground,
  isCapsuleTapDistance,
  type FolderBucketKey,
  type FolderBuckets,
} from '../lib/folderVisuals';
import { DEFAULT_REVIEW_INTERVALS, type ReviewIntervals } from '../lib/srs';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

interface FolderCardProps {
  folder: Folder;
  buckets: FolderBuckets;
  cardsReady: boolean;
  detailsReady?: boolean;
  isSwiping?: boolean;
  reducedMotion?: boolean;
  timezone: string;
  reviewIntervals?: ReviewIntervals;
  now: Date;
  isDarkMode: boolean;
  isTopCard: boolean;
  stackDepth: 0 | 1 | 2;
  stageWidth?: number;
  stageHeight?: number;
  compact?: boolean;
  previewOnly?: boolean;
  onClick?: () => void;
}

const DEFAULT_WIDTH = 400;
const DEFAULT_HEIGHT = 364;

export const FolderCard = memo(function FolderCard({
  folder,
  buckets,
  cardsReady,
  detailsReady,
  isSwiping = false,
  reducedMotion = false,
  reviewIntervals = DEFAULT_REVIEW_INTERVALS,
  now,
  isDarkMode,
  isTopCard,
  stackDepth,
  stageWidth,
  stageHeight,
  compact = false,
  previewOnly = false,
  onClick,
}: FolderCardProps) {
  const gradientPrefix = useId().replace(/:/g, '');
  const showFullCard = isTopCard || previewOnly;
  const resolvedDetailsReady =
    previewOnly || (showFullCard && (detailsReady ?? cardsReady));
  const [revealed, setRevealed] = useState<boolean>(() => previewOnly);
  const [activeBucketKey, setActiveBucketKey] = useState<FolderBucketKey | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ left: number; arrowLeft: number }>({
    left: 0,
    arrowLeft: 18,
  });

  const progressWrapperRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const capsuleButtonRefs = useRef<Partial<Record<FolderBucketKey, HTMLButtonElement | null>>>({});
  const capsuleDragRef = useRef<{
    pointerId: number;
    key: FolderBucketKey;
    startX: number;
    startY: number;
    maxDist: number;
  } | null>(null);
  const suppressCapsuleClickRef = useRef(false);
  const dismissedPopoverOnPressRef = useRef(false);

  useEffect(() => {
    if (previewOnly) {
      setRevealed(true);
      return;
    }
    if (!isTopCard || !resolvedDetailsReady) {
      setRevealed(false);
      return;
    }
    if (reducedMotion) {
      setRevealed(true);
      return;
    }
    let raf2: number | null = null;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setRevealed(true);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2 !== null) cancelAnimationFrame(raf2);
    };
  }, [previewOnly, isTopCard, resolvedDetailsReady, folder.id, reducedMotion]);

  const isDetailsVisible = previewOnly || (resolvedDetailsReady && revealed);

  const hasExplicitStageSize =
    typeof stageWidth === 'number' &&
    typeof stageHeight === 'number' &&
    stageWidth >= 200 &&
    stageHeight >= 140;

  const containerRef = useRef<HTMLDivElement>(null);
  const [measuredSize, setMeasuredSize] = useState<{ width: number; height: number }>({
    width: compact ? 320 : DEFAULT_WIDTH,
    height: compact ? 228 : DEFAULT_HEIGHT,
  });

  useLayoutEffect(() => {
    if (hasExplicitStageSize || !showFullCard) return;
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      // Read untransformed layout dimensions so stack scale/rotate transforms never clip the card.
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      if (w >= 200 && h >= 140) {
        setMeasuredSize((prev) =>
          prev.width === w && prev.height === h ? prev : { width: w, height: h }
        );
      }
    };

    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasExplicitStageSize, showFullCard]);

  const size = hasExplicitStageSize
    ? { width: stageWidth, height: stageHeight }
    : measuredSize;

  const silhouettePath = useMemo(
    () => buildFolderSilhouettePath(size.width, size.height),
    [size.width, size.height]
  );

  const stats = getFolderStats(folder);
  const totalCardCount = resolvedDetailsReady ? Math.max(stats.cardCount, buckets.total) : stats.cardCount;

  const isEmptyFolder = !previewOnly && showFullCard && resolvedDetailsReady && totalCardCount === 0;
  const isZeroDue = !previewOnly && showFullCard && resolvedDetailsReady && totalCardCount > 0 && buckets.due === 0;
  const isAllSet = isZeroDue && buckets.tomorrow === 0;
  const effectiveDueRatio =
    showFullCard && resolvedDetailsReady && !isEmptyFolder && !isZeroDue ? buckets.dueRatio : 0;

  const folderIcon = useMemo(
    () => (showFullCard ? resolveFolderIcon(folder) : null),
    [showFullCard, folder]
  );

  // Only compute procedural fracture geometry for the active front folder (or form preview).
  const allCracks = useMemo(
    () => (showFullCard ? generateFolderCracks(folder.id || folder.name) : []),
    [showFullCard, folder.id, folder.name]
  );

  const theme = useMemo(
    () =>
      computeFolderCardTheme({
        date: now,
        isDarkMode,
        dueRatio: effectiveDueRatio,
        dueCount: showFullCard && resolvedDetailsReady ? buckets.due : undefined,
        overdueCount: showFullCard && resolvedDetailsReady ? buckets.overdue : undefined,
        dominantBucket:
          showFullCard && resolvedDetailsReady && !isEmptyFolder ? buckets.dominantBucket : null,
        isTopCard: showFullCard,
        stackDepth,
        isEmptyFolder: previewOnly ? false : isEmptyFolder,
        isZeroDue,
      }),
    [
      now,
      isDarkMode,
      resolvedDetailsReady,
      isEmptyFolder,
      isZeroDue,
      effectiveDueRatio,
      buckets.due,
      buckets.overdue,
      buckets.dominantBucket,
      showFullCard,
      stackDepth,
      previewOnly,
    ]
  );

  const visibleCracks = useMemo(() => {
    if (!showFullCard || effectiveDueRatio <= 0 || theme.crackThreshold <= 0 || theme.crackOpacity <= 0) {
      return [];
    }
    return allCracks.filter((crack) => crack.revealThreshold <= theme.crackThreshold);
  }, [showFullCard, allCracks, effectiveDueRatio, theme.crackThreshold, theme.crackOpacity]);

  const paperGrainUrl = useMemo(
    () => (showFullCard ? getCachedPaperGrainDataUrl() : ''),
    [showFullCard]
  );
  const edgeFrostUrl = useMemo(
    () => (showFullCard && theme.frostOpacity > 0 ? getCachedEdgeFrostDataUrl() : ''),
    [showFullCard, theme.frostOpacity]
  );
  const titleFontSizePx = useMemo(
    () => computeFolderTitleFontSize(folder.name, compact),
    [folder.name, compact]
  );

  const segmentColors = isDarkMode ? BUCKET_SEGMENT_COLORS.dark : BUCKET_SEGMENT_COLORS.light;
  const dueStripeBg = getDueStripeBackground(isDarkMode);
  const bucketDetailLabels = useMemo(
    () => getBucketDetailLabels(reviewIntervals),
    [reviewIntervals]
  );

  // Single quiet matte silhouette drop-shadow ONLY on the front card; behind empty shapes skip filter passes for 120fps swiping.
  const dropShadow = !showFullCard
    ? undefined
    : compact
      ? 'drop-shadow(0 10px 18px rgba(8, 4, 10, 0.45))'
      : 'drop-shadow(0 16px 28px rgba(8, 4, 10, 0.56))';

  const clipPathValue = `path('${silhouettePath}')`;

  const renderIconGlyph = () => {
    if (!folderIcon) return null;
    if (folderIcon.iconType === 'material') {
      return <Icon name={folderIcon.iconValue} filled={false} size={compact ? 20 : 24} />;
    }
    return (
      <span
        aria-hidden="true"
        className={`inline-flex items-center justify-center leading-none ${
          compact ? 'text-[18px]' : 'text-[22px]'
        } ${folderIcon.iconType === 'ascii' ? 'font-display font-semibold' : ''}`}
      >
        {folderIcon.iconValue}
      </span>
    );
  };

  const isCardActive = !previewOnly && isTopCard && resolvedDetailsReady && !isEmptyFolder;

  useEffect(() => {
    if (!isCardActive || isSwiping) {
      setActiveBucketKey(null);
      capsuleDragRef.current = null;
    }
  }, [isCardActive, isSwiping, folder.id]);

  useEffect(() => {
    if (!activeBucketKey) return;
    const handleDocumentPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && trackRef.current?.contains(target)) {
        return;
      }
      setActiveBucketKey(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveBucketKey(null);
      }
    };
    document.addEventListener('pointerdown', handleDocumentPointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleDocumentPointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeBucketKey]);

  const activeSegment = useMemo(
    () =>
      resolvedDetailsReady && activeBucketKey
        ? buckets.segments.find((s) => s.key === activeBucketKey) ?? null
        : null,
    [resolvedDetailsReady, activeBucketKey, buckets.segments]
  );

  useLayoutEffect(() => {
    if (!activeSegment) return;
    const wrapper = progressWrapperRef.current;
    const btn = capsuleButtonRefs.current[activeSegment.key];
    const popover = popoverRef.current;
    if (!wrapper || !btn || !popover) return;

    const wrapperWidth = wrapper.offsetWidth;
    const popoverWidth = popover.offsetWidth;
    const capsuleCenter = btn.offsetLeft + btn.offsetWidth / 2;
    const clampedLeft = Math.max(
      0,
      Math.min(capsuleCenter - popoverWidth / 2, Math.max(0, wrapperWidth - popoverWidth))
    );
    const arrowLeft = Math.max(
      14,
      Math.min(capsuleCenter - clampedLeft, Math.max(14, popoverWidth - 14))
    );
    setPopoverPos({ left: clampedLeft, arrowLeft });
  }, [activeSegment, size.width, buckets.segments]);

  const handleCapsulePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>, key: FolderBucketKey) => {
      if (event.button && event.button !== 0) return;
      suppressCapsuleClickRef.current = false;
      capsuleDragRef.current = {
        pointerId: event.pointerId,
        key,
        startX: event.clientX,
        startY: event.clientY,
        maxDist: 0,
      };
    },
    []
  );

  const handleCapsulePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const state = capsuleDragRef.current;
      if (!state || state.pointerId !== event.pointerId) return;
      const dist = Math.hypot(event.clientX - state.startX, event.clientY - state.startY);
      if (dist > state.maxDist) {
        state.maxDist = dist;
      }
      if (!isCapsuleTapDistance(state.maxDist, 0)) {
        suppressCapsuleClickRef.current = true;
      }
    },
    []
  );

  const handleCapsulePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>, key: FolderBucketKey) => {
      const state = capsuleDragRef.current;
      capsuleDragRef.current = null;
      if (!state || state.pointerId !== event.pointerId || state.key !== key) {
        return;
      }
      const dist = Math.hypot(event.clientX - state.startX, event.clientY - state.startY);
      const effectiveMax = Math.max(state.maxDist, dist);
      suppressCapsuleClickRef.current = true;
      if (isCapsuleTapDistance(effectiveMax, 0)) {
        setActiveBucketKey((prev) => (prev === key ? null : key));
      }
    },
    []
  );

  const handleCapsulePointerCancel = useCallback(() => {
    capsuleDragRef.current = null;
    suppressCapsuleClickRef.current = true;
  }, []);

  const handleCapsuleClick = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>, key: FolderBucketKey) => {
      event.stopPropagation();
      if (suppressCapsuleClickRef.current) {
        suppressCapsuleClickRef.current = false;
        return;
      }
      setActiveBucketKey((prev) => (prev === key ? null : key));
    },
    []
  );

  return (
    <div
      ref={containerRef}
      className={`folder-card-shell relative w-full select-none ${compact ? 'h-[228px]' : 'h-[328px] sm:h-[364px]'}`}
      style={dropShadow ? { filter: dropShadow } : undefined}
    >
      {/* Clipped true M3 folder silhouette */}
      <div
        role={previewOnly ? undefined : 'button'}
        tabIndex={previewOnly ? undefined : isTopCard ? 0 : -1}
        aria-label={
          previewOnly
            ? undefined
            : isTopCard
              ? `Open folder ${folder.name}, ${formatCount(stats.deckCount, 'deck')}, ${formatCount(totalCardCount, 'card')}${isAllSet ? ', all set' : isZeroDue ? ', nothing due today' : cardsReady && buckets.due > 0 ? `, ${buckets.due} due` : isEmptyFolder ? ', add cards' : ''}`
              : `Show folder ${folder.name}`
        }
        onClick={
          previewOnly
            ? undefined
            : (event) => {
                if ((event.target as HTMLElement | null)?.closest('[data-progress-bar="true"]')) {
                  return;
                }
                if (dismissedPopoverOnPressRef.current) {
                  dismissedPopoverOnPressRef.current = false;
                  return;
                }
                onClick?.();
              }
        }
        onPointerDown={(event) => {
          if ((event.target as HTMLElement | null)?.closest('[data-progress-bar="true"]')) {
            return;
          }
          dismissedPopoverOnPressRef.current = activeBucketKey !== null;
          if (!previewOnly && isTopCard && activeBucketKey === null) {
            triggerRipple(event);
          }
        }}
        onKeyDown={(event) => {
          if (previewOnly) return;
          if ((event.target as HTMLElement | null)?.closest('[data-progress-bar="true"]')) {
            return;
          }
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onClick?.();
          }
        }}
        className={`md-ripple-container group relative flex h-full w-full select-none flex-col text-left transition-transform duration-150 focus:outline-none focus-visible:shadow-none ${
          previewOnly ? 'cursor-default' : 'folder-card-press cursor-pointer'
        }`}
        style={{
          clipPath: clipPathValue,
          WebkitClipPath: clipPathValue,
          backgroundImage: theme.gradientCss,
          color: theme.primaryTextColor,
          WebkitTapHighlightColor: 'transparent',
        }}
      >
        {/* Non-front folders stay lightweight matte plum shapes until promoted to the front */}
        {showFullCard && (
          <>
            {/* Fine matte paper grain overlay (always visible, cached offscreen tile) */}
            {paperGrainUrl && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-[1]"
                style={{
                  backgroundImage: `url(${paperGrainUrl})`,
                  backgroundRepeat: 'repeat',
                  backgroundSize: '128px 128px',
                  opacity: 0.9,
                }}
              />
            )}

            {/* Unified fade-in layer: waits until all front-folder details & buckets load, then smoothly fades everything in together */}
            <div
              className={`relative z-[3] flex h-full w-full flex-col ${
                reducedMotion
                  ? ''
                  : 'transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
              } ${isDetailsVisible ? 'opacity-100' : 'opacity-0'}`}
            >
              {/* Dry, grainy frost gathering at edges and corners with a clear center (zero blur/gloss) */}
              {edgeFrostUrl && theme.frostOpacity > 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[3]"
                  style={{
                    backgroundImage: `url(${edgeFrostUrl})`,
                    backgroundRepeat: 'no-repeat',
                    backgroundSize: '100% 100%',
                    opacity: theme.frostOpacity,
                  }}
                />
              )}

              {/* Thin, sharp, angular corner cracks fading inward (strictly outside text & progress bar) */}
              {visibleCracks.length > 0 && theme.crackOpacity > 0 && (
                <svg
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[4] h-full w-full"
                  viewBox="0 0 400 364"
                  preserveAspectRatio="none"
                  style={{ opacity: theme.crackOpacity }}
                >
                  <defs>
                    {visibleCracks.map((crack, idx) => (
                      <linearGradient
                        key={`g-${idx}`}
                        id={`crack-fade-${gradientPrefix}-${idx}`}
                        gradientUnits="userSpaceOnUse"
                        x1={crack.x1}
                        y1={crack.y1}
                        x2={crack.x2}
                        y2={crack.y2}
                      >
                        <stop offset="0%" stopColor="rgb(232, 224, 232)" stopOpacity={crack.opacityWeight} />
                        <stop offset="68%" stopColor="rgb(220, 212, 222)" stopOpacity={Number((crack.opacityWeight * 0.48).toFixed(2))} />
                        <stop offset="100%" stopColor="rgb(214, 206, 216)" stopOpacity="0" />
                      </linearGradient>
                    ))}
                  </defs>
                  <g fill="none" strokeLinecap="butt" strokeLinejoin="miter">
                    {visibleCracks.map((crack, idx) => (
                      <path
                        key={`c-${idx}`}
                        d={crack.d}
                        stroke={`url(#crack-fade-${gradientPrefix}-${idx})`}
                        strokeWidth={crack.strokeWidth}
                      />
                    ))}
                  </g>
                </svg>
              )}

              {/* Quiet checkmark + optional "All set" indicator when 0 due */}
              {isZeroDue && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute right-5 top-[42px] z-20 inline-flex items-center gap-1"
                  style={{ color: theme.calmAccentColor }}
                >
                  {isAllSet && (
                    <span className="text-[11px] font-semibold tracking-[0.01em]">All set</span>
                  )}
                  <Icon name="check_circle" filled={false} size={18} />
                </div>
              )}

              {/* Foreground content: balanced vertically inside the folder body so the lower half never feels empty */}
              <div
                className={`relative z-10 flex h-full w-full flex-col justify-center ${
                  compact
                    ? 'px-5 pb-5 pt-[42px]'
                    : 'px-7 pb-8 pt-[54px] sm:px-8 sm:pb-9 sm:pt-[58px]'
                }`}
              >
                {/* Small folder icon directly above the big bold title */}
                <span
                  className={`flex items-center justify-start ${
                    compact ? 'mb-1.5 h-5 w-5' : 'mb-2.5 h-6 w-6'
                  }`}
                  style={{ color: theme.mutedTextColor }}
                >
                  {renderIconGlyph()}
                </span>

                <h2
                  className={`line-clamp-2 font-display font-bold leading-[1.08] tracking-[-0.02em] break-words ${
                    isZeroDue ? 'pr-12' : ''
                  }`}
                  style={{
                    color: theme.primaryTextColor,
                    fontSize: `${titleFontSizePx}px`,
                  }}
                >
                  {folder.name}
                </h2>

                <p
                  className={`font-medium leading-snug tabular-nums ${
                    compact ? 'mt-1.5 text-[12px]' : 'mt-3 text-[15px]'
                  }`}
                  style={{ color: theme.mutedTextColor }}
                >
                  {formatCount(stats.deckCount, 'deck')} · {formatCount(totalCardCount, 'card')}
                </p>

                {/* Rounded capsule progress bar inside a soft matte track */}
                <div
                  ref={progressWrapperRef}
                  data-progress-bar={previewOnly ? undefined : 'true'}
                  className={compact ? 'relative mt-4 select-none' : 'relative mt-6 select-none'}
                >
                  {isEmptyFolder ? (
                    <div
                      className="flex items-center gap-1.5 text-[13px] font-medium"
                      style={{ color: theme.mutedTextColor }}
                    >
                      <Icon name="add_circle" filled={false} size={17} />
                      <span>Add cards</span>
                    </div>
                  ) : previewOnly ? (
                    <div
                      className={`flex w-full items-center gap-1 rounded-full px-[3px] ${
                        compact ? 'h-[16px]' : 'h-[20px]'
                      }`}
                      style={{ backgroundColor: theme.progressTrackCss }}
                      aria-hidden="true"
                    >
                      <div
                        className={`${compact ? 'h-2.5' : 'h-3'} min-w-[12px] rounded-full`}
                        style={{ flex: '28 1 0%', background: dueStripeBg }}
                      />
                      <div
                        className={`${compact ? 'h-2.5' : 'h-3'} min-w-[12px] rounded-full`}
                        style={{ flex: '12 1 0%', backgroundColor: segmentColors.again }}
                      />
                      <div
                        className={`${compact ? 'h-2.5' : 'h-3'} min-w-[12px] rounded-full`}
                        style={{ flex: '18 1 0%', backgroundColor: segmentColors.hard }}
                      />
                      <div
                        className={`${compact ? 'h-2.5' : 'h-3'} min-w-[12px] rounded-full`}
                        style={{ flex: '26 1 0%', backgroundColor: segmentColors.good }}
                      />
                      <div
                        className={`${compact ? 'h-2.5' : 'h-3'} min-w-[12px] rounded-full`}
                        style={{ flex: '16 1 0%', backgroundColor: segmentColors.easy }}
                      />
                    </div>
                  ) : (
                    <>
                      <div
                        ref={trackRef}
                        role="group"
                        aria-label={
                          !resolvedDetailsReady
                            ? 'Loading progress'
                            : buckets.segments.map((s) => s.tooltip).join(', ')
                        }
                        className={`relative flex w-full touch-pan-y select-none items-center gap-1 rounded-full px-[3px] ${
                          compact ? 'h-[16px]' : 'h-[20px]'
                        }`}
                        style={{ backgroundColor: theme.progressTrackCss }}
                      >
                        {resolvedDetailsReady &&
                          buckets.segments.map((segment) => {
                            const isSelected = activeSegment?.key === segment.key;
                            return (
                              <button
                                key={segment.key}
                                ref={(node) => {
                                  capsuleButtonRefs.current[segment.key] = node;
                                }}
                                type="button"
                                aria-label={segment.tooltip}
                                aria-expanded={isSelected}
                                onPointerDown={(event) => handleCapsulePointerDown(event, segment.key)}
                                onPointerMove={handleCapsulePointerMove}
                                onPointerUp={(event) => handleCapsulePointerUp(event, segment.key)}
                                onPointerCancel={handleCapsulePointerCancel}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter' || event.key === ' ') {
                                    suppressCapsuleClickRef.current = false;
                                  }
                                }}
                                onClick={(event) => handleCapsuleClick(event, segment.key)}
                                className="group/capsule relative flex h-6 cursor-pointer touch-pan-y select-none items-center justify-center rounded-full bg-transparent p-0 focus:outline-none focus-visible:shadow-none"
                                style={{
                                  flex: `${segment.count} 1 0%`,
                                  minWidth: '12px',
                                  WebkitTapHighlightColor: 'transparent',
                                }}
                              >
                                <span
                                  className={`block h-3 w-full rounded-full transition-transform duration-150 ${
                                    isSelected ? 'scale-y-[1.12]' : ''
                                  } group-focus-visible/capsule:ring-2 group-focus-visible/capsule:ring-[var(--md-on-surface)]/35`}
                                  style={{
                                    background:
                                      segment.key === 'due'
                                        ? dueStripeBg
                                        : segmentColors[segment.key],
                                  }}
                                />
                              </button>
                            );
                          })}
                      </div>

                      {activeSegment && (
                        <div
                          ref={popoverRef}
                          role="status"
                          className="animate-md-fade absolute top-[calc(100%+10px)] z-30 w-max max-w-[240px] select-none rounded-2xl border border-[var(--md-outline-variant)]/70 bg-[var(--md-surface-container-lowest)] px-3.5 py-2.5 text-[var(--md-on-surface)] shadow-lg dark:bg-[var(--md-surface-container-highest)]"
                          style={{ left: `${popoverPos.left}px` }}
                        >
                          <span
                            aria-hidden="true"
                            className="absolute -top-[5px] h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-l border-t border-[var(--md-outline-variant)]/70 bg-[var(--md-surface-container-lowest)] dark:bg-[var(--md-surface-container-highest)]"
                            style={{ left: `${popoverPos.arrowLeft}px` }}
                          />
                          <div className="relative flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{
                                background:
                                  activeSegment.key === 'due'
                                    ? dueStripeBg
                                    : segmentColors[activeSegment.key],
                              }}
                            />
                            <span className="text-[13px] font-semibold leading-tight">
                              {bucketDetailLabels[activeSegment.key]}
                            </span>
                          </div>
                          <p className="mt-1 pl-[18px] text-[12px] font-medium leading-tight tabular-nums text-[var(--md-on-surface-variant)]">
                            {formatCount(activeSegment.count, 'card')} ·{' '}
                            {formatBucketPercentage(activeSegment.count, buckets.total)}
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {/* Subtle matte silhouette hairline contour (no bright rim or glow) */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[15] h-full w-full"
          viewBox={`0 0 ${size.width} ${size.height}`}
          preserveAspectRatio="none"
        >
          <path
            d={silhouettePath}
            fill="none"
            stroke={theme.borderStrokeCss}
            strokeWidth="1.2"
          />
        </svg>
      </div>
    </div>
  );
});
