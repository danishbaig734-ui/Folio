import { memo } from 'react';

/**
 * Solid matte dark walnut shelf plank with subtle plum tint:
 * - Thin top surface (8px) that the books stand on, showing horizontal wood grain
 * - Thicker, slightly darker front edge (15px) with softly rounded ends
 * - Two small matte dark-bronze architectural brackets under the shelf, inset from the ends
 * - Wider, faint ambient wall shadow cast below the shelf
 * - Zero gloss, shine or bright highlights
 * - 100% code-drawn, lightweight (no image files)
 */
export const ShelfPlank = memo(function ShelfPlank() {
  return (
    <div
      aria-hidden="true"
      className="bookshelf-shelf-unit relative w-full select-none"
    >
      {/* 1. Thin top surface that the books stand on */}
      <div className="bookshelf-plank-top relative z-[2] h-2 w-full rounded-t-[4px] overflow-hidden" />

      {/* 2. Slightly darker, thicker front edge with softly rounded ends */}
      <div className="bookshelf-plank-front relative z-[2] h-[15px] w-full rounded-b-[5px] overflow-hidden" />

      {/* 3. Two small matte dark-bronze brackets under the shelf, inset from the ends */}
      <div className="pointer-events-none absolute left-8 sm:left-14 top-[21px] z-[1]">
        <BronzeBracket />
      </div>
      <div className="pointer-events-none absolute right-8 sm:right-14 top-[21px] z-[1]">
        <BronzeBracket />
      </div>

      {/* 4. Wider, soft shadow on the wall below */}
      <div
        className="bookshelf-wall-shadow pointer-events-none absolute -bottom-[34px] inset-x-0 h-[36px] z-0"
      />
    </div>
  );
});

function BronzeBracket() {
  return (
    <div className="relative">
      {/* Subtle wall shadow cast down-right from top-left light (zero blur filter) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-[2px] top-[1px] h-[25px] w-[17px]"
        style={{
          background:
            'radial-gradient(ellipse 65% 58% at 45% 42%, rgba(8, 3, 8, 0.42) 0%, rgba(8, 3, 8, 0.18) 52%, transparent 100%)',
        }}
      />
      <svg
        width="15"
        height="22"
        viewBox="0 0 15 22"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative"
      >
        {/* Top mounting flange flush under the shelf */}
        <rect x="0" y="0" width="15" height="3" rx="0.5" fill="#362c22" />
        <rect x="0.5" y="0.5" width="14" height="2" rx="0.5" fill="#44382c" />

        {/* Main vertical support strap and gusset */}
        <path
          d="M 1 3 L 14 3 C 14 3 13 8 9.5 12 C 8.5 13.2 8 15 8 17 L 8 19 C 8 20.66 6.66 22 5 22 C 3.34 22 2 20.66 2 19 L 2 3 Z"
          fill="#261e16"
        />
        {/* Front matte face */}
        <path
          d="M 2 3 L 12 3 C 12 3 11 7.5 8.5 11 C 7.5 12.2 7 14 7 16.5 L 7 19 C 7 20.1 6.1 21 5 21 C 3.9 21 3 20.1 3 19 L 3 3 Z"
          fill="#463a2e"
        />
        {/* Subtle inner facet shading */}
        <path
          d="M 4 3.5 L 9 3.5 C 8.2 6.5 6.5 9 5.5 11 L 4.5 11 Z"
          fill="#392e24"
        />

        {/* Two small matte dark recessed rivets */}
        {/* Upper rivet */}
        <circle cx="5" cy="6.5" r="1.3" fill="#201811" />
        <circle cx="5" cy="6.3" r="0.6" fill="#18120c" />

        {/* Lower rivet near wall base */}
        <circle cx="5" cy="18" r="1.3" fill="#201811" />
        <circle cx="5" cy="17.8" r="0.6" fill="#18120c" />
      </svg>
    </div>
  );
}
