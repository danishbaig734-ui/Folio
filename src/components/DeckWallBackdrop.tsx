import { memo } from 'react';

/**
 * Fixed full-viewport textured plum wall backdrop scoped to the Deck bookshelf screen only.
 * Uses an object-cover <img> so it never stretches and stays fixed during scroll on iOS/mobile
 * without background-attachment: fixed glitches, layered under a ~30% dark overlay for legibility.
 */
export const DeckWallBackdrop = memo(function DeckWallBackdrop() {
  return (
    <div
      aria-hidden="true"
      data-testid="deck-wall-backdrop"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#1a1118] select-none"
      style={{ contain: 'strict' }}
    >
      <img
        src="/assets/aistudio/deck-wall.webp"
        alt=""
        decoding="async"
        className="h-full w-full object-cover object-center"
      />
      <div className="absolute inset-0 bg-black/30" />
    </div>
  );
});
