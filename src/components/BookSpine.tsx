import {
  BOOK_PAGE_EDGE_HEIGHT_PX,
  computeBookThickness,
  computeSpineTopCurvePx,
  computeVerticalTitleLayout,
  getBookColorOption,
  getDeckTitleFontOption,
  hexToRgba,
  isValidDeckCoverDataUrl,
  normalizeDeckTitleStyle,
} from '../lib/bookshelf';
import type { DeckTitleFont, DeckTitleStyle } from '../lib/flashcards';

interface BookSpineProps {
  name: string;
  cardCount: number;
  color: string;
  height: number;
  titleFont?: DeckTitleFont;
  titleStyle?: DeckTitleStyle;
  coverImage?: string | null;
  selected?: boolean;
  isDragGhost?: boolean;
  isPlaceholderHidden?: boolean;
  isNewlyAdded?: boolean;
  isJustDropped?: boolean;
}

/**
 * Pure upright book spine visual:
 * - Matte cloth color + shared CSS weave pattern by default (zero gloss/shine)
 * - Optional compressed WebP cover image with a light dark tint behind the label
 * - Short off-white top page-edge strip with fine page lines, slightly narrower than the spine
 * - Compact vertical title label (max 60% of book height), customizable background, transparency,
 *   font, text color, size, and position (top/center/bottom). Reduces size slightly or wraps to
 *   2 vertical lines on wide books before adding "…".
 */
export function BookSpine({
  name,
  cardCount,
  color,
  height,
  titleFont,
  titleStyle,
  coverImage,
  selected = false,
  isDragGhost = false,
  isPlaceholderHidden = false,
  isNewlyAdded = false,
  isJustDropped = false,
}: BookSpineProps) {
  const width = computeBookThickness(cardCount);
  const topCurvePx = computeSpineTopCurvePx(width);
  // Overlap the curved paper strip slightly behind the curved spine crown so zero corner gaps appear
  const pageStripOverlapPx = Math.max(3, topCurvePx - 1);
  const spineBorderRadius = `50% 50% 3px 3px / ${topCurvePx}px ${topCurvePx}px 3px 3px`;
  const pageStripBorderRadius = `50% 50% 1px 1px / ${topCurvePx}px ${topCurvePx}px 1px 1px`;
  const colorOption = getBookColorOption(color);
  const fontOption = getDeckTitleFontOption(titleFont);
  const style = normalizeDeckTitleStyle(titleStyle);
  const validCover = isValidDeckCoverDataUrl(coverImage) ? coverImage : null;
  const displayName = name.trim() || 'Untitled';

  const layout = computeVerticalTitleLayout(
    displayName,
    fontOption,
    style.fontSize,
    width,
    height
  );

  const bgOpacity = Math.max(0, Math.min(1, 1 - style.transparency / 100));
  const isTextOnly = style.transparency >= 100 || bgOpacity <= 0;
  const positionClass =
    style.position === 'top'
      ? 'justify-start'
      : style.position === 'bottom'
        ? 'justify-end'
        : 'justify-center';

  const textShadow = isTextOnly
    ? '0 1px 4px rgba(0, 0, 0, 0.78), 0 0 10px rgba(0, 0, 0, 0.45)'
    : undefined;

  const wrapperMotionClass =
    !isDragGhost && !selected
      ? isNewlyAdded
        ? ' book-add-settle'
        : isJustDropped
          ? ' book-drop-settle'
          : ''
      : '';

  return (
    <div
      className={`bookshelf-no-select relative flex flex-col items-center${wrapperMotionClass}`}
      style={{
        width: `${width}px`,
        height: `${height + BOOK_PAGE_EDGE_HEIGHT_PX}px`,
        opacity: isPlaceholderHidden ? 0 : 1,
        transform: isDragGhost
          ? 'translate3d(0, -4px, 0) scale(1.04)'
          : selected
            ? 'translate3d(0, -7px, 0)'
            : isNewlyAdded || isJustDropped
              ? undefined
              : 'translate3d(0, 0, 0)',
        transition: isDragGhost
          ? 'transform 160ms cubic-bezier(0.2, 0, 0, 1)'
          : 'transform 180ms cubic-bezier(0.2, 0, 0, 1), opacity 140ms ease-out',
      }}
    >
      {/* Wall shadow matching book width & height, cast down-right from top-left light */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-0 flex flex-col items-center${
          isNewlyAdded && !isDragGhost ? ' book-shadow-fade-in' : ''
        }`}
      >
        <div
          className={`shrink-0 book-page-wall-shadow ${
            isDragGhost
              ? 'book-page-wall-shadow-drag'
              : isJustDropped
                ? 'book-page-wall-shadow-drop'
                : selected
                  ? 'book-page-wall-shadow-selected'
                  : ''
          }`}
          style={{
            width: `${Math.max(28, width - 8)}px`,
            height: `${BOOK_PAGE_EDGE_HEIGHT_PX + pageStripOverlapPx}px`,
            marginBottom: `-${pageStripOverlapPx}px`,
            borderRadius: pageStripBorderRadius,
          }}
        />
        <div
          className={`w-full book-spine-wall-shadow ${
            isDragGhost
              ? 'book-spine-wall-shadow-drag'
              : isJustDropped
                ? 'book-spine-wall-shadow-drop'
                : selected
                  ? 'book-spine-wall-shadow-selected'
                  : ''
          }`}
          style={{
            height: `${height}px`,
            borderRadius: spineBorderRadius,
          }}
        />
      </div>

      {/* Short off-white page-edge strip slightly narrower than the spine, sharing the top curve */}
      <div
        aria-hidden="true"
        className="book-page-edges relative z-[1] shrink-0"
        style={{
          width: `${Math.max(28, width - 8)}px`,
          height: `${BOOK_PAGE_EDGE_HEIGHT_PX + pageStripOverlapPx}px`,
          marginBottom: `-${pageStripOverlapPx}px`,
          borderRadius: pageStripBorderRadius,
        }}
      />

      {/* Upright gently curved matte spine body (matte cloth fallback or tinted cover image) */}
      <div
        className={`relative z-[2] flex w-full flex-col items-center overflow-hidden ${
          validCover ? '' : 'book-cloth-texture'
        }`}
        style={{
          height: `${height}px`,
          backgroundColor: colorOption.hex,
          borderRadius: spineBorderRadius,
          borderTop: `1px solid ${colorOption.border}`,
          borderLeft: `1px solid ${colorOption.border}`,
          borderRight: `1px solid ${colorOption.border}`,
          boxShadow: selected ? `0 0 0 2px ${colorOption.ink}` : undefined,
        }}
      >
        {validCover && (
          <>
            <img
              src={validCover}
              alt=""
              aria-hidden="true"
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-center"
            />
            {/* Light dark tint over custom covers so the spine stays calm and matte */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-black/[0.24]"
            />
          </>
        )}

        {/* Soft matte left/right edge shading with flat clear center (no gloss or white shine) */}
        <div
          aria-hidden="true"
          className="book-spine-curve-shadow pointer-events-none absolute inset-0 z-[2]"
        />

        {/* Compact vertical title label (max 60% height, positioned top/center/bottom) */}
        <div
          className={`relative z-10 flex min-h-0 w-full flex-1 flex-col items-center px-1 py-3 ${positionClass}`}
        >
          <div
            className="book-label-strip flex min-h-0 max-w-full flex-row-reverse items-start justify-center overflow-hidden"
            style={{
              maxHeight: `${layout.maxLabelHeightPx}px`,
              padding: isTextOnly ? '4px 2px' : '8px 6px',
              gap: layout.lines.length > 1 ? '2px' : '0px',
              backgroundColor: isTextOnly ? 'transparent' : hexToRgba(style.bgColor, bgOpacity),
              border: isTextOnly
                ? '1px solid transparent'
                : `1px solid ${hexToRgba(style.textColor, Math.max(0.08, 0.24 * bgOpacity))}`,
              color: style.textColor,
              textShadow,
            }}
          >
            {layout.lines.map((line, idx) => (
              <span
                key={idx}
                className="book-vertical-title block leading-[1.15]"
                style={{
                  maxHeight: `${layout.maxTextHeightPx}px`,
                  fontFamily: fontOption.fontFamily,
                  fontWeight: fontOption.fontWeight,
                  fontSize: `${layout.fontSizePx}px`,
                  letterSpacing: fontOption.letterSpacing,
                }}
              >
                {line}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Tight, dark contact shadow where the book touches the shelf (zero blur filter) */}
      {!isDragGhost && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -bottom-[2.5px] z-[1] rounded-full${
            isNewlyAdded ? ' book-shadow-fade-in' : isJustDropped && !selected ? ' book-contact-tighten' : ''
          }`}
          style={{
            left: '1px',
            width: `${width + 2}px`,
            height: '5px',
            background:
              'radial-gradient(ellipse 52% 50% at 50% 50%, rgba(6, 2, 6, 0.88) 0%, rgba(8, 3, 8, 0.54) 48%, rgba(8, 3, 8, 0.16) 78%, transparent 100%)',
            transform: selected
              ? 'translate3d(1px, 7px, 0) scale(0.92)'
              : isJustDropped
                ? undefined
                : 'translate3d(0, 0, 0)',
            opacity: selected ? 0.38 : isNewlyAdded || isJustDropped ? undefined : 1,
            transition: 'transform 180ms cubic-bezier(0.2, 0, 0, 1), opacity 180ms ease-out',
          }}
        />
      )}
    </div>
  );
}
