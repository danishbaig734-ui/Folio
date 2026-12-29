import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import emptyFoldersIllustration from '../assets/images/empty_folders_calm_1798386415079.jpg';
import { formatCount, getFolderStats, type Folder } from '../lib/flashcards';
import {
  classifyTapOrDrag,
  computeFolderBucketsIncremental,
  createEmptyFolderBuckets,
  getFolderAllCards,
  getVisibleDotWindow,
  isDragWithinSafeZone,
  isFolderCardsReady,
  type FolderBuckets,
} from '../lib/folderVisuals';
import { resolveFolderIndexById } from '../lib/folderSession';
import type { ReviewIntervals } from '../lib/srs';
import { BottomSheet } from './BottomSheet';
import { FolderCard } from './FolderCard';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

interface FoldersViewProps {
  folders: Folder[];
  activeFolderId?: string | null;
  timezone: string;
  reviewIntervals?: ReviewIntervals;
  isDarkMode: boolean;
  onOpenFolder: (folderId: string) => void;
  onCreateFolder: () => void;
  onEditFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
  onActiveFolderChange?: (folder: Folder | null) => void;
}

const THROW_DISTANCE_PX = 64;
const THROW_VELOCITY_PX_PER_MS = 0.35;
const AXIS_LOCK_DISTANCE_PX = 6;
const LONG_PRESS_MS = 520;
const VELOCITY_WINDOW_MS = 90;
const SNAP_BACK_MS = 250;

interface StackPose {
  x: number;
  y: number;
  scale: number;
  rotate: number;
  opacity: number;
}

const STACK_POSES: readonly [StackPose, StackPose, StackPose] = [
  { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 },
  { x: 12, y: -28, scale: 0.94, rotate: 2.6, opacity: 0.96 },
  { x: 22, y: -52, scale: 0.88, rotate: 5, opacity: 0.9 },
];

const STACK_POSES_COMPACT: readonly [StackPose, StackPose, StackPose] = [
  { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 },
  { x: 8, y: -24, scale: 0.94, rotate: 2.4, opacity: 0.96 },
  { x: 14, y: -44, scale: 0.88, rotate: 4.6, opacity: 0.9 },
];

function poseToTransform(pose: StackPose): string {
  return `translate3d(${pose.x.toFixed(1)}px, ${pose.y.toFixed(1)}px, 0px) scale(${pose.scale.toFixed(4)}) rotate(${pose.rotate.toFixed(2)}deg)`;
}

function lerpPose(from: StackPose, to: StackPose, t: number): StackPose {
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    scale: from.scale + (to.scale - from.scale) * t,
    rotate: from.rotate + (to.rotate - from.rotate) * t,
    opacity: from.opacity + (to.opacity - from.opacity) * t,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

interface VelocitySample {
  x: number;
  t: number;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  startTime: number;
  currentDx: number;
  samples: VelocitySample[];
  dragAllowed: boolean;
  axis: 'pending' | 'x' | 'y';
  moved: boolean;
  captured: boolean;
  longPressFired: boolean;
}

interface TransitionState {
  mode: 'throw-left' | 'recall-right';
  durationMs: number;
  distancePx: number;
}

export function FoldersView({
  folders,
  activeFolderId,
  timezone,
  reviewIntervals,
  isDarkMode,
  onOpenFolder,
  onCreateFolder,
  onEditFolder,
  onDeleteFolder,
  onActiveFolderChange,
}: FoldersViewProps) {
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    resolveFolderIndexById(folders, activeFolderId)
  );
  const [now, setNow] = useState<Date>(() => new Date());
  const [isCompact, setIsCompact] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 520 : false
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const [imgFailed, setImgFailed] = useState(false);

  const [isHorizDragging, setIsHorizDragging] = useState(false);
  const [prevMounted, setPrevMounted] = useState(false);
  const [transitionState, setTransitionState] = useState<TransitionState | null>(null);
  const [reenteringId, setReenteringId] = useState<string | null>(null);
  const [instantTopId, setInstantTopId] = useState<string | null>(null);
  const [actionFolder, setActionFolder] = useState<Folder | null>(null);
  const [derivedById, setDerivedById] = useState<
    Record<string, { buckets: FolderBuckets; ready: boolean; computed: boolean }>
  >({});
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? Math.min(400, Math.round(window.innerWidth * 0.88)) : 400,
    height: typeof window !== 'undefined' && window.innerWidth >= 640 ? 364 : 328,
  }));

  const emptyBuckets = useMemo(() => createEmptyFolderBuckets(), []);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snapBackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const recallMountRafRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cardLayerRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const prevIncomingRef = useRef<HTMLDivElement | null>(null);
  const dotStripRef = useRef<HTMLDivElement>(null);
  const hadFoldersRef = useRef(folders.length > 0);
  const prevActiveFolderIdRef = useRef(activeFolderId);
  const lastEmittedFolderIdRef = useRef<string | null | undefined>(undefined);

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const clearSnapBackTimer = useCallback(() => {
    if (snapBackTimerRef.current !== null) {
      clearTimeout(snapBackTimerRef.current);
      snapBackTimerRef.current = null;
    }
  }, []);

  const cancelPendingRaf = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (recallMountRafRef.current !== null) {
      cancelAnimationFrame(recallMountRafRef.current);
      recallMountRafRef.current = null;
    }
  }, []);

  // Refresh local device time periodically so the 24h gradient breathes smoothly.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Track narrow viewports to scale peeking offset without horizontal clipping.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => setIsCompact(window.innerWidth < 520);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Track prefers-reduced-motion live.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const folderCount = folders.length;
  const safeActiveIndex =
    folderCount > 0 ? ((activeIndex % folderCount) + folderCount) % folderCount : 0;

  // Measure the card stage ONCE and pass dimensions down so behind cards need zero ResizeObservers.
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      if (w >= 200 && h >= 140) {
        setStageSize((prev) =>
          prev.width === w && prev.height === h ? prev : { width: w, height: h }
        );
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [folderCount]);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current !== null) clearTimeout(transitionTimerRef.current);
      clearSnapBackTimer();
      clearLongPress();
      cancelPendingRaf();
    };
  }, [clearLongPress, clearSnapBackTimer, cancelPendingRaf]);

  useEffect(() => {
    if (folders.length === 0) {
      hadFoldersRef.current = false;
      prevActiveFolderIdRef.current = activeFolderId;
      return;
    }

    if (!hadFoldersRef.current) {
      hadFoldersRef.current = true;
      prevActiveFolderIdRef.current = activeFolderId;
      const nextIndex = resolveFolderIndexById(folders, activeFolderId);
      if (nextIndex !== activeIndex) {
        setActiveIndex(nextIndex);
      }
      return;
    }

    if (activeFolderId !== prevActiveFolderIdRef.current) {
      prevActiveFolderIdRef.current = activeFolderId;
      const isEchoOfLocalChange = activeFolderId === lastEmittedFolderIdRef.current;
      if (!isEchoOfLocalChange && activeFolderId && folders[safeActiveIndex]?.id !== activeFolderId) {
        const idx = folders.findIndex((f) => f.id === activeFolderId);
        if (idx >= 0) {
          setActiveIndex(idx);
        }
      }
    }
  }, [folders, activeFolderId, activeIndex, safeActiveIndex]);

  useEffect(() => {
    if (folderCount === 0 && activeIndex !== 0) {
      setActiveIndex(0);
    } else if (folderCount > 0 && activeIndex >= folderCount) {
      setActiveIndex(0);
    }
  }, [folderCount, activeIndex]);

  const activeFolder = folderCount > 0 ? folders[safeActiveIndex] : null;
  useEffect(() => {
    lastEmittedFolderIdRef.current = activeFolder?.id ?? null;
    onActiveFolderChange?.(activeFolder);
  }, [activeFolder, onActiveFolderChange]);

  const prevFolderIndex = folderCount > 1 ? (safeActiveIndex - 1 + folderCount) % folderCount : 0;
  const prevFolder = folderCount > 1 ? folders[prevFolderIndex] : null;

  const poses = isCompact ? STACK_POSES_COMPACT : STACK_POSES;

  // Strictly slice to the top 3 folders in the DOM at rest for performance.
  const visibleEntries = useMemo(() => {
    if (folderCount === 0) return [];
    const maxVisible = Math.min(3, folderCount);
    const list: Array<{ folder: Folder; stackDepth: 0 | 1 | 2 }> = [];
    for (let depth = 0; depth < maxVisible; depth += 1) {
      const idx = (safeActiveIndex + depth) % folderCount;
      list.push({ folder: folders[idx], stackDepth: depth as 0 | 1 | 2 });
    }
    return list;
  }, [folders, folderCount, safeActiveIndex]);

  const getRecallStartX = useCallback(() => {
    const stageW = stageRef.current?.offsetWidth ?? 360;
    return -Math.max(Math.round(stageW * 0.94), 320);
  }, []);

  // Apply real-time drag scrubbing directly on DOM nodes via rAF for 60/120fps tracking.
  // - dx < 0 (swipe left): throw front card left while cards behind rise up.
  // - dx > 0 (swipe right): slide previous folder back onto top while existing cards tuck behind.
  const applyScrubToDom = useCallback(
    (dx: number) => {
      if (reducedMotion) return;
      const recallStartX = getRecallStartX();
      const progress = clamp(Math.abs(dx) / 195, 0, 1);

      if (dx <= 0) {
        // Swiping left -> keep incoming previous card parked off-screen left.
        const prevEl = prevIncomingRef.current;
        if (prevEl) {
          prevEl.style.transition = 'none';
          prevEl.style.transform = `translate3d(${recallStartX}px, 14px, 0px) scale(0.96) rotate(-10deg)`;
          prevEl.style.opacity = '0';
        }

        for (const { folder, stackDepth } of visibleEntries) {
          const el = cardLayerRefs.current[folder.id];
          if (!el) continue;

          if (stackDepth === 0) {
            const rot = clamp(dx * 0.042, -16, 0);
            const arcY = Math.min(18, Math.abs(dx) * 0.045);
            const scale = 1 - progress * 0.025;
            const opacity = 1 - progress * 0.12;
            el.style.transition = 'none';
            el.style.transform = `translate3d(${dx.toFixed(1)}px, ${arcY.toFixed(1)}px, 0px) scale(${scale.toFixed(4)}) rotate(${rot.toFixed(2)}deg)`;
            el.style.opacity = opacity.toFixed(3);
          } else {
            const fromPose = poses[stackDepth];
            const toPose = poses[stackDepth - 1];
            const lerped = lerpPose(fromPose, toPose, progress);
            el.style.transition = 'none';
            el.style.transform = poseToTransform(lerped);
            el.style.opacity = lerped.opacity.toFixed(3);
          }
        }
        return;
      }

      // Swiping right -> bring previous folder back onto the front of the stack.
      const travelSpan = Math.abs(recallStartX);
      const inProgress = clamp((dx * 1.15) / travelSpan, 0, 1);
      const prevEl = prevIncomingRef.current;
      if (prevEl) {
        const inX = Math.min(20, recallStartX + dx * 1.15);
        const inY = (1 - inProgress) * 14;
        const inScale = 0.95 + 0.05 * inProgress;
        const inRot = -10 * (1 - inProgress);
        const inOpacity = clamp(inProgress * 2.4, 0.2, 1);
        prevEl.style.transition = 'none';
        prevEl.style.transform = `translate3d(${inX.toFixed(1)}px, ${inY.toFixed(1)}px, 0px) scale(${inScale.toFixed(4)}) rotate(${inRot.toFixed(2)}deg)`;
        prevEl.style.opacity = inOpacity.toFixed(3);
      }

      for (const { folder, stackDepth } of visibleEntries) {
        const el = cardLayerRefs.current[folder.id];
        if (!el) continue;

        if (stackDepth === 0) {
          const lerped = lerpPose(poses[0], poses[1], progress);
          el.style.transition = 'none';
          el.style.transform = poseToTransform(lerped);
          el.style.opacity = lerped.opacity.toFixed(3);
        } else if (stackDepth === 1) {
          const targetPose: StackPose =
            folderCount >= 3
              ? poses[2]
              : { ...poses[1], opacity: 0 };
          const lerped = lerpPose(poses[1], targetPose, progress);
          el.style.transition = 'none';
          el.style.transform = poseToTransform(lerped);
          el.style.opacity = lerped.opacity.toFixed(3);
        } else {
          const fadeOutTarget: StackPose = {
            x: poses[2].x + 8,
            y: poses[2].y - 12,
            scale: 0.84,
            rotate: poses[2].rotate + 1.5,
            opacity: 0,
          };
          const lerped = lerpPose(poses[2], fadeOutTarget, progress);
          el.style.transition = 'none';
          el.style.transform = poseToTransform(lerped);
          el.style.opacity = lerped.opacity.toFixed(3);
        }
      }
    },
    [visibleEntries, poses, reducedMotion, folderCount, getRecallStartX]
  );

  // Smoothly spring all cards (and any incoming right-swipe card) back to idle positions.
  const releaseDomScrubWithSpring = useCallback(
    (animatePrevOut: boolean) => {
      cancelPendingRaf();
      clearSnapBackTimer();

      const springTiming = reducedMotion
        ? 'none'
        : `transform ${SNAP_BACK_MS}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${SNAP_BACK_MS - 30}ms ease-out`;

      for (const { folder, stackDepth } of visibleEntries) {
        const el = cardLayerRefs.current[folder.id];
        if (!el) continue;
        const resting = poses[stackDepth];
        el.style.transition = springTiming;
        el.style.transform = poseToTransform(resting);
        el.style.opacity = String(resting.opacity);
      }

      const prevEl = prevIncomingRef.current;
      if (prevEl) {
        const startX = getRecallStartX();
        prevEl.style.transition = springTiming;
        prevEl.style.transform = `translate3d(${startX}px, 14px, 0px) scale(0.96) rotate(-10deg)`;
        prevEl.style.opacity = '0';
      }

      if (animatePrevOut && !reducedMotion) {
        snapBackTimerRef.current = setTimeout(() => {
          setPrevMounted(false);
          snapBackTimerRef.current = null;
        }, SNAP_BACK_MS);
      } else {
        setPrevMounted(false);
      }
    },
    [cancelPendingRaf, clearSnapBackTimer, visibleEntries, poses, reducedMotion, getRecallStartX]
  );

  // Double-rAF cleanup so re-entering or handoff cards always paint one transitionless frame first.
  useEffect(() => {
    if (!reenteringId && !instantTopId) return;
    let raf2: number | null = null;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setReenteringId(null);
        setInstantTopId(null);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2 !== null) cancelAnimationFrame(raf2);
    };
  }, [reenteringId, instantTopId]);

  const clearInlineCardStyles = useCallback(() => {
    for (const { folder } of visibleEntries) {
      const el = cardLayerRefs.current[folder.id];
      if (el) {
        el.style.transition = '';
        el.style.transform = '';
        el.style.opacity = '';
      }
    }
    if (prevIncomingRef.current) {
      prevIncomingRef.current.style.transition = '';
      prevIncomingRef.current.style.transform = '';
      prevIncomingRef.current.style.opacity = '';
    }
  }, [visibleEntries]);

  const advanceNextThrowLeft = useCallback(
    (velocityPxPerMs = 0) => {
      if (folderCount <= 1 || transitionState !== null) return;
      cancelPendingRaf();
      clearSnapBackTimer();

      if (reducedMotion) {
        setIsHorizDragging(false);
        setPrevMounted(false);
        setActiveIndex((prev) => (prev + 1) % folderCount);
        return;
      }

      const viewportW = typeof window !== 'undefined' ? window.innerWidth : 400;
      const distancePx = Math.max(Math.round(viewportW * 0.78), 380);
      const speed = Math.abs(velocityPxPerMs);
      const durationMs = Math.round(clamp(235 - speed * 70, 145, 225));
      const thrownFolderId = visibleEntries[0]?.folder.id ?? null;

      clearInlineCardStyles();
      setIsHorizDragging(false);
      setPrevMounted(false);
      setTransitionState({ mode: 'throw-left', durationMs, distancePx });

      transitionTimerRef.current = setTimeout(() => {
        if (thrownFolderId) {
          setReenteringId(thrownFolderId);
        }
        setActiveIndex((prev) => (prev + 1) % folderCount);
        setTransitionState(null);
        transitionTimerRef.current = null;
      }, durationMs);
    },
    [
      folderCount,
      transitionState,
      cancelPendingRaf,
      clearSnapBackTimer,
      reducedMotion,
      visibleEntries,
      clearInlineCardStyles,
    ]
  );

  const recallPrevFromLeft = useCallback(
    (velocityPxPerMs = 0, alreadyMountedDuringDrag = false) => {
      if (folderCount <= 1 || transitionState !== null || !prevFolder) return;
      cancelPendingRaf();
      clearSnapBackTimer();

      if (reducedMotion) {
        setIsHorizDragging(false);
        setPrevMounted(false);
        setActiveIndex((prev) => (prev - 1 + folderCount) % folderCount);
        return;
      }

      const speed = Math.abs(velocityPxPerMs);
      const durationMs = Math.round(clamp(245 - speed * 65, 160, 235));
      const incomingId = prevFolder.id;
      const startX = getRecallStartX();

      const startTransition = () => {
        clearInlineCardStyles();
        setIsHorizDragging(false);
        setTransitionState({
          mode: 'recall-right',
          durationMs,
          distancePx: Math.abs(startX),
        });

        transitionTimerRef.current = setTimeout(() => {
          setInstantTopId(incomingId);
          setActiveIndex((prev) => (prev - 1 + folderCount) % folderCount);
          setTransitionState(null);
          setPrevMounted(false);
          transitionTimerRef.current = null;
        }, durationMs);
      };

      if (alreadyMountedDuringDrag && prevIncomingRef.current) {
        startTransition();
      } else {
        // Triggered via ArrowLeft / dot / non-drag path: mount off-screen left first, then glide in.
        setPrevMounted(true);
        recallMountRafRef.current = requestAnimationFrame(() => {
          recallMountRafRef.current = requestAnimationFrame(() => {
            recallMountRafRef.current = null;
            startTransition();
          });
        });
      }
    },
    [
      folderCount,
      transitionState,
      prevFolder,
      cancelPendingRaf,
      clearSnapBackTimer,
      reducedMotion,
      getRecallStartX,
      clearInlineCardStyles,
    ]
  );

  const cycleNext = useCallback(() => {
    advanceNextThrowLeft(0.5);
  }, [advanceNextThrowLeft]);

  const cyclePrev = useCallback(() => {
    recallPrevFromLeft(0.5, false);
  }, [recallPrevFromLeft]);

  const jumpToFolder = useCallback(
    (targetIndex: number) => {
      if (folderCount <= 1 || transitionState !== null) return;
      cancelPendingRaf();
      clearSnapBackTimer();
      setIsHorizDragging(false);
      setPrevMounted(false);
      const clamped = ((targetIndex % folderCount) + folderCount) % folderCount;
      setActiveIndex(clamped);
    },
    [folderCount, transitionState, cancelPendingRaf, clearSnapBackTimer]
  );

  // Hardware keyboard left/right arrow navigation through the folder stack.
  useEffect(() => {
    if (folderCount <= 1 || actionFolder) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        cycleNext();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        cyclePrev();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [folderCount, actionFolder, cycleNext, cyclePrev]);

  // Strictly lazy-derive buckets ONLY for the active front folder so behind folders stay idle empty shapes.
  useEffect(() => {
    if (!activeFolder) return;
    const ready = isFolderCardsReady(activeFolder);
    const cards = getFolderAllCards(activeFolder);
    return computeFolderBucketsIncremental(cards, timezone, now, (buckets, done) => {
      setDerivedById((prev) => ({
        ...prev,
        [activeFolder.id]: { buckets, ready, computed: done },
      }));
    });
  }, [activeFolder, timezone, now]);

  const dotWindow = useMemo(
    () => getVisibleDotWindow(folderCount, safeActiveIndex, 7),
    [folderCount, safeActiveIndex]
  );

  // Scroll active dot gently into view when browsing large stacks.
  useEffect(() => {
    const container = dotStripRef.current;
    if (!container) return;
    const activeBtn = container.querySelector<HTMLButtonElement>('[aria-current="true"]');
    activeBtn?.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [safeActiveIndex, reducedMotion]);

  // Empty state: calm illustration + "Create your first folder" button
  if (folderCount === 0) {
    return (
      <section
        aria-label="Folders empty state"
        className="animate-md-fade flex flex-col items-center justify-center rounded-[28px] bg-[var(--md-surface-container-low)] px-6 py-10 text-center sm:py-14"
      >
        <div className="relative w-full max-w-[300px] overflow-hidden rounded-[22px] bg-[var(--md-surface-container)] sm:max-w-[340px]">
          {!imgFailed ? (
            <img
              src={emptyFoldersIllustration}
              alt="Three calm pastel study folders resting softly beside a eucalyptus leaf"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="aspect-[4/3] w-full object-cover transition-opacity duration-200 dark:brightness-[0.86] dark:contrast-[0.95]"
            />
          ) : (
            <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 bg-[var(--md-secondary-container)]/50 text-[var(--md-on-secondary-container)]">
              <Icon name="folder_open" size={44} />
            </div>
          )}
        </div>

        <h2 className="mt-7 font-display text-[22px] font-semibold leading-snug text-[var(--md-on-surface)] text-balance sm:text-[24px]">
          A quiet shelf for what you’re learning
        </h2>
        <p className="mt-2 max-w-sm text-[14px] leading-relaxed text-[var(--md-on-surface-variant)]">
          Group decks by subject or exam to track what’s due at a glance.
        </p>

        <button
          type="button"
          onClick={onCreateFolder}
          onPointerDown={triggerRipple}
          className="md-ripple-container mt-7 inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[14px] font-semibold text-[var(--md-on-primary)] transition-transform duration-150 hover:opacity-95 active:scale-[0.97]"
        >
          <Icon name="create_new_folder" size={20} />
          <span>Create your first folder</span>
        </button>
      </section>
    );
  }

  const computeFlickVelocity = (samples: VelocitySample[], nowMs: number): number => {
    const cutoff = nowMs - VELOCITY_WINDOW_MS;
    const recent = samples.filter((s) => s.t >= cutoff);
    if (recent.length < 2) return 0;
    const first = recent[0];
    const last = recent[recent.length - 1];
    const dt = last.t - first.t;
    if (dt < 8) return 0;
    return (last.x - first.x) / dt;
  };

  const handleTopPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    folder: Folder
  ) => {
    if (transitionState !== null) return;
    if (event.button && event.button !== 0) return;
    if ((event.target as HTMLElement | null)?.closest('[data-progress-bar="true"]')) {
      return;
    }

    clearSnapBackTimer();
    const rect = event.currentTarget.getBoundingClientRect();
    const dragAllowed =
      folderCount > 1 &&
      isDragWithinSafeZone({
        clientX: event.clientX,
        viewportWidth: window.innerWidth,
        cardLeft: rect.left,
        cardWidth: rect.width,
      });

    const ts = performance.now();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: ts,
      currentDx: 0,
      samples: [{ x: event.clientX, t: ts }],
      dragAllowed,
      axis: 'pending',
      moved: false,
      captured: false,
      longPressFired: false,
    };

    suppressClickRef.current = false;

    clearLongPress();
    longPressTimerRef.current = setTimeout(() => {
      if (dragRef.current && !dragRef.current.moved) {
        dragRef.current.longPressFired = true;
        suppressClickRef.current = true;
        setIsHorizDragging(false);
        releaseDomScrubWithSpring(false);
        setActionFolder(folder);
      }
    }, LONG_PRESS_MS);
  };

  const handleTopPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId || state.longPressFired) return;

    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    const dist = Math.hypot(dx, dy);

    if (dist >= 8) {
      clearLongPress();
    }

    if (!state.dragAllowed) return;

    if (state.axis === 'pending') {
      if (dist < AXIS_LOCK_DISTANCE_PX) return;
      if (Math.abs(dy) > Math.abs(dx) * 1.15) {
        state.axis = 'y';
        return;
      }
      state.axis = 'x';
      state.moved = true;
      setIsHorizDragging(true);
      if (folderCount > 1) {
        setPrevMounted(true);
      }
      if (!state.captured) {
        event.currentTarget.setPointerCapture?.(event.pointerId);
        state.captured = true;
      }
    }

    if (state.axis !== 'x') return;

    const ts = performance.now();
    state.currentDx = dx;
    state.samples.push({ x: event.clientX, t: ts });
    if (state.samples.length > 8) {
      state.samples.shift();
    }

    cancelPendingRaf();
    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      if (dragRef.current?.axis === 'x') {
        applyScrubToDom(dx);
      }
    });
  };

  const handleTopPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    clearLongPress();
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    dragRef.current = null;

    if (state.captured) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }

    if (state.longPressFired) {
      setIsHorizDragging(false);
      releaseDomScrubWithSpring(false);
      return;
    }

    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    const nowMs = performance.now();
    const durationMs = nowMs - state.startTime;
    const gesture = classifyTapOrDrag(dx, dy, durationMs);

    if (gesture === 'tap' && state.axis !== 'x') {
      setIsHorizDragging(false);
      releaseDomScrubWithSpring(false);
      suppressClickRef.current = false;
      return;
    }

    suppressClickRef.current = state.axis === 'x' || gesture === 'drag';

    if (state.dragAllowed && state.axis === 'x') {
      const vx = computeFlickVelocity(state.samples, nowMs);
      const passedDistance = Math.abs(dx) >= THROW_DISTANCE_PX;
      const passedFlick = Math.abs(vx) >= THROW_VELOCITY_PX_PER_MS && Math.abs(dx) >= 18;

      if (passedDistance || passedFlick) {
        const swipeRight = passedFlick ? vx > 0 : dx > 0;
        if (swipeRight) {
          recallPrevFromLeft(vx, true);
        } else {
          advanceNextThrowLeft(vx);
        }
        return;
      }
    }

    setIsHorizDragging(false);
    releaseDomScrubWithSpring(dx > 0);
  };

  const topEntry = visibleEntries[0];
  const topDerived = derivedById[topEntry.folder.id] ?? {
    buckets: emptyBuckets,
    ready: isFolderCardsReady(topEntry.folder),
    computed: false,
  };
  const topDetailsReady = topDerived.ready && topDerived.computed;
  const stackTopOffsetClass =
    folderCount >= 3 ? 'mt-12 sm:mt-14' : folderCount === 2 ? 'mt-8 sm:mt-10' : 'mt-2 sm:mt-4';

  const isRecallingRight = transitionState?.mode === 'recall-right';
  const isThrowingLeft = transitionState?.mode === 'throw-left';
  const isAnimatingStack = isHorizDragging || transitionState !== null;
  const recallStartX = getRecallStartX();

  return (
    <section aria-label="Folders" className="flex select-none flex-col items-center pb-4 pt-1 sm:pt-3">
      {/* Stacked folder stage — ~88% viewport width, touch-pan-y until horizontal drag locks */}
      <div
        ref={stageRef}
        className={`relative mx-auto w-[88vw] max-w-[400px] ${
          isHorizDragging ? 'touch-none' : 'touch-pan-y'
        } ${stackTopOffsetClass}`}
      >
        <div className="relative h-[328px] w-full sm:h-[364px]">
          {[...visibleEntries].reverse().map(({ folder, stackDepth }) => {
            const isTop = stackDepth === 0;
            const derived = isTop
              ? topDerived
              : { buckets: emptyBuckets, ready: false };
            const isReentering = !isTop && folder.id === reenteringId;
            const isInstantHandoff = isTop && folder.id === instantTopId;

            let targetPose = poses[stackDepth];
            let customTransition: string | undefined;

            if (isThrowingLeft && !reducedMotion && transitionState) {
              if (isTop) {
                targetPose = {
                  x: -transitionState.distancePx,
                  y: 24,
                  scale: 0.95,
                  rotate: -16,
                  opacity: 0,
                };
                customTransition = `transform ${transitionState.durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${Math.round(transitionState.durationMs * 0.85)}ms ease-out`;
              } else {
                targetPose = poses[(stackDepth - 1) as 0 | 1];
                customTransition = `transform ${transitionState.durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${transitionState.durationMs}ms ease-out`;
              }
            } else if (isRecallingRight && !reducedMotion && transitionState) {
              if (stackDepth === 0) {
                targetPose = poses[1];
              } else if (stackDepth === 1) {
                targetPose = folderCount >= 3 ? poses[2] : { ...poses[1], opacity: 0 };
              } else {
                targetPose = {
                  x: poses[2].x + 8,
                  y: poses[2].y - 12,
                  scale: 0.84,
                  rotate: poses[2].rotate + 1.5,
                  opacity: 0,
                };
              }
              customTransition = `transform ${transitionState.durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${transitionState.durationMs}ms ease-out`;
            } else if (isReentering) {
              targetPose = { ...poses[stackDepth], opacity: 0 };
              customTransition = 'none';
            } else if (isInstantHandoff) {
              customTransition = 'none';
            }

            const zIndex = stackDepth === 0 ? 30 : stackDepth === 1 ? 20 : 10;

            return (
              <div
                key={folder.id}
                ref={(node) => {
                  cardLayerRefs.current[folder.id] = node;
                }}
                onPointerDown={isTop ? (event) => handleTopPointerDown(event, folder) : undefined}
                onPointerMove={isTop ? handleTopPointerMove : undefined}
                onPointerUp={isTop ? handleTopPointerEnd : undefined}
                onPointerCancel={isTop ? handleTopPointerEnd : undefined}
                onContextMenu={
                  isTop
                    ? (event) => {
                        event.preventDefault();
                        clearLongPress();
                        setActionFolder(folder);
                      }
                    : undefined
                }
                style={{
                  zIndex,
                  opacity: targetPose.opacity,
                  transform: poseToTransform(targetPose),
                  transformOrigin: '50% 50%',
                  transition: reducedMotion ? 'none' : customTransition,
                  willChange: isAnimatingStack ? 'transform, opacity' : undefined,
                }}
                className={`absolute inset-0 ${
                  reducedMotion || isReentering || isInstantHandoff ? '' : 'folder-stack-item'
                }`}
              >
                <FolderCard
                  folder={folder}
                  buckets={derived.buckets}
                  cardsReady={derived.ready}
                  detailsReady={isTop ? topDetailsReady : false}
                  isSwiping={isTop ? isAnimatingStack : false}
                  reducedMotion={reducedMotion}
                  timezone={timezone}
                  reviewIntervals={reviewIntervals}
                  now={now}
                  isDarkMode={isDarkMode}
                  isTopCard={isTop}
                  stackDepth={stackDepth}
                  stageWidth={stageSize.width}
                  stageHeight={stageSize.height}
                  onClick={() => {
                    if (suppressClickRef.current) {
                      suppressClickRef.current = false;
                      return;
                    }
                    if (isTop) {
                      onOpenFolder(folder.id);
                    } else {
                      jumpToFolder((safeActiveIndex + stackDepth) % folderCount);
                    }
                  }}
                />
              </div>
            );
          })}

          {/* Incoming previous folder layered on top when swiping right (empty shape until it lands at front) */}
          {prevFolder && (prevMounted || isRecallingRight) && (
            <div
              key={`${prevFolder.id}-recall`}
              ref={prevIncomingRef}
              aria-hidden="true"
              style={{
                zIndex: 40,
                pointerEvents: 'none',
                opacity: isRecallingRight ? 1 : 0,
                transform: isRecallingRight
                  ? poseToTransform(poses[0])
                  : `translate3d(${recallStartX}px, 14px, 0px) scale(0.96) rotate(-10deg)`,
                transformOrigin: '50% 50%',
                transition:
                  isRecallingRight && !reducedMotion && transitionState
                    ? `transform ${transitionState.durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${Math.round(transitionState.durationMs * 0.75)}ms ease-out`
                    : 'none',
                willChange: 'transform, opacity',
              }}
              className="absolute inset-0"
            >
              <FolderCard
                folder={prevFolder}
                buckets={emptyBuckets}
                cardsReady={false}
                timezone={timezone}
                now={now}
                isDarkMode={isDarkMode}
                isTopCard={false}
                stackDepth={0}
                stageWidth={stageSize.width}
                stageHeight={stageSize.height}
              />
            </div>
          )}
        </div>
      </div>

      {/* Centered pagination: N of M counter + scrollable 7-dot cap strip */}
      {folderCount > 1 && (
        <div
          role="group"
          aria-label="Folder pagination"
          className="mt-5 flex w-full max-w-[400px] select-none flex-col items-center gap-1.5"
        >
          <span
            aria-live="polite"
            className="text-center text-[13px] font-medium tabular-nums text-[#E2D4DD]/80"
          >
            {safeActiveIndex + 1} of {folderCount}
          </span>

          <div
            ref={dotStripRef}
            role="tablist"
            aria-label="Jump to folder"
            className="flex max-w-full select-none items-center justify-center gap-0.5 overflow-x-auto px-2 py-1"
          >
            {dotWindow.showLeadingEllipsis && (
              <span
                aria-hidden="true"
                className="select-none px-1 text-[13px] leading-none text-[#E2D4DD]/65"
              >
                …
              </span>
            )}
            {dotWindow.indices.map((idx) => {
              const isCurrent = idx === safeActiveIndex;
              const targetFolder = folders[idx];
              return (
                <button
                  key={targetFolder.id}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  aria-current={isCurrent ? 'true' : undefined}
                  aria-label={`Jump to ${targetFolder.name} (${idx + 1} of ${folderCount})`}
                  title={targetFolder.name}
                  onClick={() => jumpToFolder(idx)}
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer select-none items-center justify-center rounded-full transition-colors hover:bg-white/10 focus:outline-none"
                >
                  <span
                    className={`rounded-full transition-all duration-200 ${
                      isCurrent
                        ? 'h-2 w-5 bg-[#EFE4EB]'
                        : 'h-2 w-2 bg-[#E2D4DD]/32'
                    }`}
                  />
                </button>
              );
            })}
            {dotWindow.showTrailingEllipsis && (
              <span
                aria-hidden="true"
                className="select-none px-1 text-[13px] leading-none text-[#E2D4DD]/65"
              >
                …
              </span>
            )}
          </div>
        </div>
      )}

      {/* Clean non-overlapping New folder CTA centered beneath pagination */}
      <button
        type="button"
        onClick={onCreateFolder}
        onPointerDown={triggerRipple}
        className="md-ripple-container mt-5 inline-flex h-12 w-[88vw] max-w-[400px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary-container)] px-6 text-[14px] font-semibold text-[var(--md-on-primary-container)] transition-transform duration-150 hover:opacity-95 active:scale-[0.98]"
      >
        <Icon name="create_new_folder" size={20} />
        <span>New folder</span>
      </button>

      {/* Long-press action sheet for Edit / Delete without cluttering card face */}
      <BottomSheet
        isOpen={actionFolder !== null}
        title={actionFolder?.name ?? 'Folder options'}
        description={
          actionFolder
            ? (() => {
                const stats = getFolderStats(actionFolder);
                return `${formatCount(stats.deckCount, 'deck')} · ${formatCount(stats.cardCount, 'card')}`;
              })()
            : undefined
        }
        onClose={() => setActionFolder(null)}
      >
        {actionFolder && (
          <div className="space-y-2 pb-2">
            <button
              type="button"
              onClick={() => {
                const id = actionFolder.id;
                setActionFolder(null);
                onOpenFolder(id);
              }}
              onPointerDown={triggerRipple}
              className="md-ripple-container flex min-h-[52px] w-full cursor-pointer items-center gap-3 rounded-2xl bg-[var(--md-surface-container-low)] px-4 text-left text-[15px] font-medium text-[var(--md-on-surface)] transition-colors hover:bg-[var(--md-surface-container-high)]"
            >
              <Icon name="folder_open" size={20} />
              <span>Open folder</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const target = actionFolder;
                setActionFolder(null);
                onEditFolder(target);
              }}
              onPointerDown={triggerRipple}
              className="md-ripple-container flex min-h-[52px] w-full cursor-pointer items-center gap-3 rounded-2xl bg-[var(--md-surface-container-low)] px-4 text-left text-[15px] font-medium text-[var(--md-on-surface)] transition-colors hover:bg-[var(--md-surface-container-high)]"
            >
              <Icon name="edit" size={20} />
              <span>Edit folder</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const target = actionFolder;
                setActionFolder(null);
                onDeleteFolder(target);
              }}
              onPointerDown={triggerRipple}
              className="md-ripple-container flex min-h-[52px] w-full cursor-pointer items-center gap-3 rounded-2xl bg-[var(--md-error-container)]/50 px-4 text-left text-[15px] font-medium text-[var(--md-error)] transition-colors hover:bg-[var(--md-error-container)]"
            >
              <Icon name="delete" size={20} />
              <span>Delete folder</span>
            </button>
          </div>
        )}
      </BottomSheet>
    </section>
  );
}
