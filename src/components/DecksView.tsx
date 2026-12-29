import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  BOOK_GAP_PX,
  BOOK_MIN_HEIGHT_PX,
  BOOK_PAGE_EDGE_HEIGHT_PX,
  DOUBLE_TAP_WINDOW_MS,
  LONG_PRESS_DELAY_MS,
  MAX_SHELF_COUNT,
  SWIPE_CANCEL_DISTANCE_PX,
  computeBookThickness,
  computeEdgeAutoScrollSpeed,
  computeInsertionIndex,
  evaluateBookTap,
  groupDecksIntoShelves,
  moveDeckToShelfAndPosition,
  resolveBookAppearance,
  type DeckPlacementUpdate,
  type LastTapRecord,
} from '../lib/bookshelf';
import { formatCount, getDeckCardCount, type Deck, type Folder } from '../lib/flashcards';
import { BookSpine } from './BookSpine';
import { ShelfPlank } from './ShelfPlank';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

interface DecksViewProps {
  folder: Folder;
  onOpenDeck: (deckId: string) => void;
  onCreateDeck: () => void;
  onEditDeck: (deck: Deck) => void;
  onManageCover: (deck: Deck) => void;
  onDeleteDeck: (deck: Deck) => void;
  onAddShelf: () => void;
  onRemoveShelf: (shelfIndex: number) => void;
  onReorderDecks: (updates: DeckPlacementUpdate[]) => void;
}

interface PendingPressState {
  pointerId: number;
  deckId: string;
  sourceShelfIndex: number;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  bookWidth: number;
  bookHeight: number;
  timerId: number;
  cancelledBySwipe: boolean;
}

interface ActiveDragState {
  pointerId: number;
  deck: Deck;
  deckWidth: number;
  deckHeight: number;
  sourceShelfIndex: number;
  sourceIndexInShelf: number;
  targetShelfIndex: number;
  targetInsertIndex: number;
  pointerX: number;
  pointerY: number;
  offsetX: number;
  offsetY: number;
}

export function DecksView({
  folder,
  onOpenDeck,
  onCreateDeck,
  onEditDeck,
  onManageCover,
  onDeleteDeck,
  onAddShelf,
  onRemoveShelf,
  onReorderDecks,
}: DecksViewProps) {
  const [selectedDeckId, setSelectedDeckId] = useState<string | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);
  const [newlyAddedDeckIds, setNewlyAddedDeckIds] = useState<Set<string>>(() => new Set());
  const [justDroppedDeckId, setJustDroppedDeckId] = useState<string | null>(null);

  const shelfScrollRefs = useRef<(HTMLDivElement | null)[]>([]);
  const shelfContainerRefs = useRef<(HTMLDivElement | null)[]>([]);
  const bookElementRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const pendingPressRef = useRef<PendingPressState | null>(null);
  const activeDragRef = useRef<ActiveDragState | null>(null);
  const suppressNextClickRef = useRef<string | null>(null);
  const lastTapRef = useRef<LastTapRecord | null>(null);
  const rafAutoScrollRef = useRef<number | null>(null);
  const committedDeckIdsRef = useRef<{ folderId: string; ids: Set<string> } | null>(null);
  const newlyAddedTimersRef = useRef<Map<string, number>>(new Map());
  const dropTimerRef = useRef<number | null>(null);

  const shelves = useMemo(
    () => groupDecksIntoShelves(folder.decks, folder.shelfCount ?? 1),
    [folder.decks, folder.shelfCount]
  );
  const shelvesRef = useRef(shelves);
  shelvesRef.current = shelves;

  const selectedDeck = useMemo(() => {
    if (!selectedDeckId) return null;
    return folder.decks.find((d) => d.id === selectedDeckId) ?? null;
  }, [folder.decks, selectedDeckId]);

  const selectedShelfIndex = useMemo(() => {
    if (!selectedDeckId) return -1;
    return shelves.findIndex((shelf) => shelf.some((d) => d.id === selectedDeckId));
  }, [shelves, selectedDeckId]);

  // Clear stale selection if deck was removed
  useEffect(() => {
    if (selectedDeckId && !folder.decks.some((d) => d.id === selectedDeckId)) {
      setSelectedDeckId(null);
    }
  }, [folder.decks, selectedDeckId]);

  // Track newly added decks so they settle onto the shelf and fade in their shadows
  useEffect(() => {
    const currentIds = folder.decks.map((d) => d.id);
    const prev = committedDeckIdsRef.current;
    if (!prev || prev.folderId !== folder.id) {
      committedDeckIdsRef.current = { folderId: folder.id, ids: new Set(currentIds) };
      setNewlyAddedDeckIds(new Set());
      return;
    }

    const added = currentIds.filter((id) => !prev.ids.has(id));
    committedDeckIdsRef.current = { folderId: folder.id, ids: new Set(currentIds) };
    if (added.length === 0) return;

    setNewlyAddedDeckIds((existing) => {
      const next = new Set(existing);
      for (const id of added) next.add(id);
      return next;
    });

    for (const id of added) {
      const prevTimer = newlyAddedTimersRef.current.get(id);
      if (prevTimer !== undefined) window.clearTimeout(prevTimer);
      const timer = window.setTimeout(() => {
        newlyAddedTimersRef.current.delete(id);
        setNewlyAddedDeckIds((existing) => {
          if (!existing.has(id)) return existing;
          const next = new Set(existing);
          next.delete(id);
          return next;
        });
      }, 300);
      newlyAddedTimersRef.current.set(id, timer);
    }
  }, [folder.id, folder.decks]);

  // Clean up shadow animation timers on unmount
  useEffect(() => {
    const addTimers = newlyAddedTimersRef.current;
    return () => {
      for (const timer of addTimers.values()) {
        window.clearTimeout(timer);
      }
      addTimers.clear();
      if (dropTimerRef.current !== null) {
        window.clearTimeout(dropTimerRef.current);
        dropTimerRef.current = null;
      }
    };
  }, []);

  // Close selection bar on Escape
  useEffect(() => {
    if (!selectedDeckId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedDeckId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDeckId]);

  const computeDropTarget = useCallback(
    (pointerX: number, pointerY: number, draggedDeckId: string) => {
      const currentShelves = shelvesRef.current;
      if (currentShelves.length === 0) {
        return { targetShelfIndex: 0, targetInsertIndex: 0 };
      }

      // Find hovered shelf vertically (or closest shelf)
      let bestShelf = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (let i = 0; i < currentShelves.length; i += 1) {
        const container = shelfContainerRefs.current[i];
        if (!container) continue;
        const rect = container.getBoundingClientRect();
        if (pointerY >= rect.top && pointerY <= rect.bottom) {
          bestShelf = i;
          bestDistance = 0;
          break;
        }
        const dist = pointerY < rect.top ? rect.top - pointerY : pointerY - rect.bottom;
        if (dist < bestDistance) {
          bestDistance = dist;
          bestShelf = i;
        }
      }

      const shelfBooks = currentShelves[bestShelf] ?? [];
      const shelfScrollEl = shelfScrollRefs.current[bestShelf];
      const shelfScrollLeft = shelfScrollEl?.scrollLeft ?? 0;
      const shelfRectLeft = shelfScrollEl?.getBoundingClientRect().left ?? 0;
      const siblingCentersX: number[] = [];
      for (const book of shelfBooks) {
        if (book.id === draggedDeckId) continue;
        const el = bookElementRefs.current.get(book.id);
        if (!el) continue;
        const slotEl = el.parentElement;
        if (slotEl && shelfScrollEl) {
          // Use layout offsetLeft (ignores CSS translate3d slide-aside transforms) to eliminate boundary jitter
          siblingCentersX.push(
            shelfRectLeft + (slotEl.offsetLeft - shelfScrollLeft) + slotEl.offsetWidth / 2
          );
        } else {
          const rect = el.getBoundingClientRect();
          siblingCentersX.push(rect.left + rect.width / 2);
        }
      }

      return {
        targetShelfIndex: bestShelf,
        targetInsertIndex: computeInsertionIndex(pointerX, siblingCentersX),
      };
    },
    []
  );

  const stopAutoScroll = useCallback(() => {
    if (rafAutoScrollRef.current !== null) {
      cancelAnimationFrame(rafAutoScrollRef.current);
      rafAutoScrollRef.current = null;
    }
  }, []);

  const clearPendingPress = useCallback(() => {
    if (pendingPressRef.current) {
      window.clearTimeout(pendingPressRef.current.timerId);
      pendingPressRef.current = null;
    }
  }, []);

  const finishDrag = useCallback(() => {
    stopAutoScroll();
    const drag = activeDragRef.current;
    activeDragRef.current = null;
    setActiveDrag(null);
    if (!drag) return;

    if (dropTimerRef.current !== null) {
      window.clearTimeout(dropTimerRef.current);
    }
    setJustDroppedDeckId(drag.deck.id);
    dropTimerRef.current = window.setTimeout(() => {
      dropTimerRef.current = null;
      setJustDroppedDeckId((prev) => (prev === drag.deck.id ? null : prev));
    }, 260);

    const { updates } = moveDeckToShelfAndPosition(
      shelvesRef.current,
      drag.deck.id,
      drag.targetShelfIndex,
      drag.targetInsertIndex
    );
    if (updates.length > 0) {
      onReorderDecks(updates);
    }
  }, [onReorderDecks, stopAutoScroll]);

  // Attach global listeners while pressing or dragging
  useEffect(() => {
    const startAutoScrollLoop = () => {
      if (rafAutoScrollRef.current !== null) return;
      const step = () => {
        const drag = activeDragRef.current;
        if (!drag) {
          rafAutoScrollRef.current = null;
          return;
        }

        let didScroll = false;
        const shelfEl = shelfScrollRefs.current[drag.targetShelfIndex];
        if (shelfEl && shelfEl.scrollWidth > shelfEl.clientWidth) {
          const rect = shelfEl.getBoundingClientRect();
          const dx = computeEdgeAutoScrollSpeed(drag.pointerX, rect.left, rect.right, 56, 11);
          if (dx !== 0) {
            const prev = shelfEl.scrollLeft;
            shelfEl.scrollLeft += dx;
            if (shelfEl.scrollLeft !== prev) {
              didScroll = true;
            }
          }
        }

        const dy = computeEdgeAutoScrollSpeed(
          drag.pointerY,
          56,
          window.innerHeight - 84,
          64,
          10
        );
        if (dy !== 0) {
          const prevY = window.scrollY;
          window.scrollBy(0, dy);
          if (window.scrollY !== prevY) {
            didScroll = true;
          }
        }

        if (didScroll) {
          const next = computeDropTarget(drag.pointerX, drag.pointerY, drag.deck.id);
          if (
            next.targetShelfIndex !== drag.targetShelfIndex ||
            next.targetInsertIndex !== drag.targetInsertIndex
          ) {
            const updated: ActiveDragState = {
              ...drag,
              targetShelfIndex: next.targetShelfIndex,
              targetInsertIndex: next.targetInsertIndex,
            };
            activeDragRef.current = updated;
            setActiveDrag(updated);
          }
        }

        rafAutoScrollRef.current = requestAnimationFrame(step);
      };
      rafAutoScrollRef.current = requestAnimationFrame(step);
    };

    const handlePointerMove = (event: PointerEvent) => {
      const drag = activeDragRef.current;
      if (drag && event.pointerId === drag.pointerId) {
        const next = computeDropTarget(event.clientX, event.clientY, drag.deck.id);
        const updated: ActiveDragState = {
          ...drag,
          pointerX: event.clientX,
          pointerY: event.clientY,
          targetShelfIndex: next.targetShelfIndex,
          targetInsertIndex: next.targetInsertIndex,
        };
        activeDragRef.current = updated;
        setActiveDrag(updated);
        startAutoScrollLoop();
        return;
      }

      const pending = pendingPressRef.current;
      if (pending && event.pointerId === pending.pointerId) {
        const dist = Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY);
        if (dist > SWIPE_CANCEL_DISTANCE_PX) {
          // Normal swipe: cancel long-press and never open, select, or move the book
          pending.cancelledBySwipe = true;
          suppressNextClickRef.current = pending.deckId;
          lastTapRef.current = null;
          clearPendingPress();
        }
      }
    };

    const handleTouchMove = (event: TouchEvent) => {
      // Only block scrolling while actively carrying a picked-up book
      if (activeDragRef.current) {
        event.preventDefault();
      }
    };

    const handlePointerUpOrCancel = (event: PointerEvent) => {
      const drag = activeDragRef.current;
      if (drag && event.pointerId === drag.pointerId) {
        suppressNextClickRef.current = drag.deck.id;
        lastTapRef.current = null;
        finishDrag();
        return;
      }

      const pending = pendingPressRef.current;
      if (pending && event.pointerId === pending.pointerId) {
        const wasSwipe = pending.cancelledBySwipe;
        const dist = Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY);
        const deckId = pending.deckId;
        clearPendingPress();
        if (wasSwipe || dist > SWIPE_CANCEL_DISTANCE_PX) {
          suppressNextClickRef.current = deckId;
          lastTapRef.current = null;
        }
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUpOrCancel);
    window.addEventListener('pointercancel', handlePointerUpOrCancel);
    window.addEventListener('touchmove', handleTouchMove, { passive: false });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUpOrCancel);
      window.removeEventListener('pointercancel', handlePointerUpOrCancel);
      window.removeEventListener('touchmove', handleTouchMove);
      stopAutoScroll();
      clearPendingPress();
    };
  }, [clearPendingPress, computeDropTarget, finishDrag, stopAutoScroll]);

  const handleBookPointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    deck: Deck,
    shelfIndex: number,
    indexInShelf: number
  ) => {
    if (event.button && event.button !== 0) return;
    if (activeDragRef.current) return;
    clearPendingPress();
    suppressNextClickRef.current = null;

    const rect = event.currentTarget.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const offsetX = startX - rect.left;
    const offsetY = startY - rect.top;
    const pointerId = event.pointerId;
    const appearance = resolveBookAppearance(deck);
    const width = computeBookThickness(getDeckCardCount(deck));

    const timerId = window.setTimeout(() => {
      const pending = pendingPressRef.current;
      if (!pending || pending.pointerId !== pointerId || pending.cancelledBySwipe) {
        return;
      }
      pendingPressRef.current = null;
      suppressNextClickRef.current = deck.id;
      lastTapRef.current = null;
      setSelectedDeckId(null);

      try {
        navigator.vibrate?.(18);
      } catch {
        // Ignore unsupported vibration API
      }

      const initialDrop = computeDropTarget(startX, startY, deck.id);
      const drag: ActiveDragState = {
        pointerId,
        deck,
        deckWidth: width,
        deckHeight: appearance.height,
        sourceShelfIndex: shelfIndex,
        sourceIndexInShelf: indexInShelf,
        targetShelfIndex: initialDrop.targetShelfIndex,
        targetInsertIndex: initialDrop.targetInsertIndex,
        pointerX: startX,
        pointerY: startY,
        offsetX,
        offsetY,
      };
      activeDragRef.current = drag;
      setActiveDrag(drag);
    }, LONG_PRESS_DELAY_MS);

    pendingPressRef.current = {
      pointerId,
      deckId: deck.id,
      sourceShelfIndex: shelfIndex,
      startX,
      startY,
      offsetX,
      offsetY,
      bookWidth: width,
      bookHeight: appearance.height,
      timerId,
      cancelledBySwipe: false,
    };
  };

  const handleBookClick = (event: ReactMouseEvent<HTMLButtonElement>, deckId: string) => {
    event.stopPropagation();
    if (suppressNextClickRef.current === deckId) {
      suppressNextClickRef.current = null;
      lastTapRef.current = null;
      return;
    }

    const result = evaluateBookTap(lastTapRef.current, deckId, Date.now(), DOUBLE_TAP_WINDOW_MS);
    lastTapRef.current = result.nextLastTap;
    if (result.action === 'open') {
      setSelectedDeckId(null);
      onOpenDeck(deckId);
      return;
    }
    setSelectedDeckId((prev) => (prev === deckId ? null : deckId));
  };

  const handleBookKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    deck: Deck,
    shelfIndex: number,
    indexInShelf: number
  ) => {
    if (!event.altKey) return;
    const shelf = shelves[shelfIndex];
    if (!shelf) return;

    let targetShelf = shelfIndex;
    let targetPos = indexInShelf;

    if (event.key === 'ArrowLeft' && indexInShelf > 0) {
      targetPos = indexInShelf - 1;
    } else if (event.key === 'ArrowRight' && indexInShelf < shelf.length - 1) {
      targetPos = indexInShelf + 1;
    } else if (event.key === 'ArrowUp' && shelfIndex > 0) {
      targetShelf = shelfIndex - 1;
      targetPos = shelves[targetShelf].length;
    } else if (event.key === 'ArrowDown' && shelfIndex < shelves.length - 1) {
      targetShelf = shelfIndex + 1;
      targetPos = shelves[targetShelf].length;
    } else {
      return;
    }

    event.preventDefault();
    const { updates } = moveDeckToShelfAndPosition(shelves, deck.id, targetShelf, targetPos);
    if (updates.length > 0) {
      onReorderDecks(updates);
    }
  };

  /**
   * Computes GPU-composited horizontal slide offset so other books slide aside
   * smoothly to reveal the exact landing gap for the dragged book.
   */
  const computeSlideOffsetX = (
    shelfIndex: number,
    deckId: string,
    siblingIndexAmongNonDragged: number
  ): number => {
    if (!activeDrag || deckId === activeDrag.deck.id) return 0;
    const slotStride = activeDrag.deckWidth + BOOK_GAP_PX;
    let offset = 0;

    // Close the gap left on the source shelf
    if (shelfIndex === activeDrag.sourceShelfIndex && siblingIndexAmongNonDragged >= activeDrag.sourceIndexInShelf) {
      offset -= slotStride;
    }
    // Open the landing gap on the target shelf
    if (shelfIndex === activeDrag.targetShelfIndex && siblingIndexAmongNonDragged >= activeDrag.targetInsertIndex) {
      offset += slotStride;
    }
    return offset;
  };

  const canAddShelf = shelves.length < MAX_SHELF_COUNT;

  return (
    <section
      aria-label="Bookshelf"
      className="bookshelf-no-select bookshelf-no-zoom space-y-6"
      style={{ touchAction: activeDrag ? 'none' : 'pan-x pan-y' }}
      onClick={() => {
        lastTapRef.current = null;
        setSelectedDeckId(null);
      }}
    >
      {shelves.map((shelfDecks, shelfIndex) => {
        const isDraggedTargetShelf = activeDrag?.targetShelfIndex === shelfIndex;
        const isEmptyShelf = shelfDecks.length === 0;
        const canRemoveEmptyExtraShelf =
          isEmptyShelf && shelves.length > 1 && shelfIndex === shelves.length - 1 && !activeDrag;
        const trailingGapPx =
          activeDrag &&
          isDraggedTargetShelf &&
          activeDrag.targetInsertIndex >=
            shelfDecks.filter((d) => d.id !== activeDrag.deck.id).length
            ? activeDrag.deckWidth + BOOK_GAP_PX
            : 0;

        let nonDraggedCursor = 0;
        const isSelectedOnThisShelf = selectedDeck && selectedShelfIndex === shelfIndex;

        return (
          <div
            key={`shelf-${shelfIndex}`}
            ref={(node) => {
              shelfContainerRefs.current[shelfIndex] = node;
            }}
            data-testid={`bookshelf-shelf-${shelfIndex}`}
            className="space-y-0"
          >
            {/* Open shelf space directly over the textured wall + horizontal scroll area */}
            <div
              ref={(node) => {
                shelfScrollRefs.current[shelfIndex] = node;
              }}
              className={`bookshelf-scroll relative z-[3] px-4 pt-6 transition-colors ${
                isDraggedTargetShelf
                  ? 'rounded-t-xl bg-white/[0.04] ring-1 ring-inset ring-[#E5D3DC]/45'
                  : ''
              }`}
              style={{
                minHeight: `${BOOK_MIN_HEIGHT_PX + BOOK_PAGE_EDGE_HEIGHT_PX + 68}px`,
                touchAction: activeDrag ? 'none' : 'pan-x pan-y',
              }}
            >
              {isEmptyShelf && !activeDrag ? (
                <div className="flex h-[228px] w-full flex-col items-center justify-center gap-3 text-center">
                  {folder.decks.length === 0 && shelfIndex === 0 ? (
                    <>
                      <p className="text-[14px] font-medium text-[#E4D7DF]">
                        No decks on this shelf yet
                      </p>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onCreateDeck();
                        }}
                        onPointerDown={triggerRipple}
                        className="md-ripple-container inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-[#6B4258] px-5 text-[14px] font-semibold text-[#F5EFE7] transition-transform active:scale-[0.97]"
                      >
                        <Icon name="add" size={18} />
                        <span>Create your first deck</span>
                      </button>
                    </>
                  ) : (
                    <div className="flex items-center gap-3">
                      <p className="text-[13px] font-medium text-[#DDD0D8]">
                        Empty shelf · long-press a book to move it here
                      </p>
                      {canRemoveEmptyExtraShelf && (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            onRemoveShelf(shelfIndex);
                          }}
                          aria-label={`Remove shelf ${shelfIndex + 1}`}
                          className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-full px-3 text-[12px] font-medium text-[#DDD0D8] transition-colors hover:bg-white/10 hover:text-[#F5EFE7]"
                        >
                          <Icon name="close" size={16} />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className="flex min-h-[264px] w-max min-w-full items-end pb-1"
                  style={{
                    gap: `${BOOK_GAP_PX}px`,
                    paddingRight: `${20 + trailingGapPx}px`,
                  }}
                >
                  {shelfDecks.map((deck, indexInShelf) => {
                    const cardCount = getDeckCardCount(deck);
                    const appearance = resolveBookAppearance(deck);
                    const isDragged = activeDrag?.deck.id === deck.id;
                    const siblingIdx = isDragged ? -1 : nonDraggedCursor;
                    if (!isDragged) nonDraggedCursor += 1;

                    const slideX = computeSlideOffsetX(shelfIndex, deck.id, siblingIdx);
                    const isSelected = selectedDeckId === deck.id;
                    const isRenderNew =
                      committedDeckIdsRef.current !== null &&
                      committedDeckIdsRef.current.folderId === folder.id &&
                      !committedDeckIdsRef.current.ids.has(deck.id);
                    const isNewlyAdded = isRenderNew || newlyAddedDeckIds.has(deck.id);
                    const isJustDropped = justDroppedDeckId === deck.id;

                    return (
                      <div
                        key={deck.id}
                        className="book-spine-slot relative shrink-0"
                        style={{
                          transform: slideX !== 0 ? `translate3d(${slideX}px, 0, 0)` : undefined,
                          zIndex: isSelected ? 10 : 1,
                        }}
                      >
                        <button
                          ref={(node) => {
                            if (node) bookElementRefs.current.set(deck.id, node);
                            else bookElementRefs.current.delete(deck.id);
                          }}
                          type="button"
                          data-deck-id={deck.id}
                          aria-label={`${deck.name}, ${formatCount(cardCount, 'card')}`}
                          aria-pressed={isSelected}
                          onContextMenu={(event) => event.preventDefault()}
                          onPointerDown={(event) =>
                            handleBookPointerDown(event, deck, shelfIndex, indexInShelf)
                          }
                          onClick={(event) => handleBookClick(event, deck.id)}
                          onKeyDown={(event) =>
                            handleBookKeyDown(event, deck, shelfIndex, indexInShelf)
                          }
                          className="bookshelf-no-select bookshelf-no-zoom block cursor-pointer rounded-t-[6px] rounded-b-[3px] border-0 bg-transparent p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5EFE7]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent"
                          style={{
                            touchAction: activeDrag ? 'none' : 'pan-x pan-y',
                          }}
                        >
                          <BookSpine
                            name={deck.name}
                            cardCount={cardCount}
                            color={appearance.color}
                            height={appearance.height}
                            titleFont={appearance.titleFont}
                            titleStyle={appearance.titleStyle}
                            coverImage={appearance.coverImage}
                            selected={isSelected}
                            isPlaceholderHidden={isDragged}
                            isNewlyAdded={isNewlyAdded}
                            isJustDropped={isJustDropped}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Matte dark walnut shelf plank with depth, bronze brackets, and wall shadow */}
            <div className="relative z-[1] -mt-1">
              <ShelfPlank />
            </div>

            {/* Anchored tapped-book panel directly under its shelf (never clipped by horizontal scroll) */}
            {isSelectedOnThisShelf && selectedDeck && (
              <div
                role="region"
                aria-label={`${selectedDeck.name} options`}
                onClick={(event) => event.stopPropagation()}
                className="animate-md-fade mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#22161F]/90 px-4 py-3 text-[#F5EFE7] ring-1 ring-[#F5EFE7]/15 backdrop-blur-sm"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="book-cloth-texture h-9 w-3.5 shrink-0 rounded-[2px] border border-white/15"
                    style={{ backgroundColor: resolveBookAppearance(selectedDeck).color }}
                  />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[16px] font-semibold leading-snug text-[#F5EFE7]">
                      {selectedDeck.name}
                    </h2>
                    <p className="text-[13px] text-[#DDD0D8] tabular-nums">
                      {formatCount(getDeckCardCount(selectedDeck), 'card')}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onManageCover(selectedDeck)}
                    onPointerDown={triggerRipple}
                    aria-label={
                      resolveBookAppearance(selectedDeck).coverImage
                        ? `Change cover for ${selectedDeck.name}`
                        : `Create cover for ${selectedDeck.name}`
                    }
                    title={
                      resolveBookAppearance(selectedDeck).coverImage
                        ? 'Change cover'
                        : 'Create cover'
                    }
                    className="md-ripple-container inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-[#EFE6EC] transition-colors hover:bg-white/10 hover:text-[#F5EFE7]"
                  >
                    <Icon name="image" size={19} />
                    <span className="hidden sm:inline">
                      {resolveBookAppearance(selectedDeck).coverImage
                        ? 'Change cover'
                        : 'Create cover'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditDeck(selectedDeck)}
                    onPointerDown={triggerRipple}
                    aria-label={`Edit ${selectedDeck.name}`}
                    title={`Edit ${selectedDeck.name}`}
                    className="md-ripple-container inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-[#E4D7DF] transition-colors hover:bg-white/10 hover:text-[#F5EFE7]"
                  >
                    <Icon name="edit" size={20} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteDeck(selectedDeck)}
                    onPointerDown={triggerRipple}
                    aria-label={`Delete ${selectedDeck.name}`}
                    title={`Delete ${selectedDeck.name}`}
                    className="md-ripple-container inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-[#E4D7DF] transition-colors hover:bg-[#93000a]/75 hover:text-[#ffdad6]"
                  >
                    <Icon name="delete" size={20} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = selectedDeck.id;
                      setSelectedDeckId(null);
                      onOpenDeck(targetId);
                    }}
                    onPointerDown={triggerRipple}
                    className="md-ripple-container ml-1 inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#6B4258] px-5 text-[14px] font-semibold text-[#F5EFE7] transition-transform active:scale-[0.97]"
                  >
                    <span>Open</span>
                    <Icon name="arrow_forward" size={18} />
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* Add shelf button */}
      {canAddShelf && (
        <div className="pt-1">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onAddShelf();
            }}
            onPointerDown={triggerRipple}
            className="md-ripple-container inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-dashed border-[#E4D7DF]/35 bg-white/[0.03] px-4 text-[13px] font-medium text-[#EFE6EC] transition-colors hover:border-[#F5EFE7]/60 hover:bg-white/[0.09] hover:text-[#F5EFE7]"
          >
            <Icon name="add" size={18} />
            <span>Add shelf</span>
          </button>
        </div>
      )}

      {/* Floating upright ghost book while dragging */}
      {activeDrag && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-0 top-0 z-50"
          style={{
            transform: `translate3d(${activeDrag.pointerX - activeDrag.offsetX}px, ${
              activeDrag.pointerY - activeDrag.offsetY
            }px, 0)`,
          }}
        >
          <BookSpine
            name={activeDrag.deck.name}
            cardCount={getDeckCardCount(activeDrag.deck)}
            color={resolveBookAppearance(activeDrag.deck).color}
            height={activeDrag.deckHeight}
            titleFont={resolveBookAppearance(activeDrag.deck).titleFont}
            titleStyle={resolveBookAppearance(activeDrag.deck).titleStyle}
            coverImage={resolveBookAppearance(activeDrag.deck).coverImage}
            isDragGhost
          />
        </div>
      )}
    </section>
  );
}
