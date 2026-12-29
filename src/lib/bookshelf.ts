import type { Deck, DeckTitleFont, DeckTitlePosition, DeckTitleStyle } from './flashcards';

export interface DeckTitleFontOption {
  name: DeckTitleFont;
  label: string;
  fontFamily: string;
  fontWeight: number;
  fontSizePx: number;
  letterSpacing: string;
  /** Average vertical glyph advance factor (em per char) when rotated in vertical-rl. */
  verticalAdvanceFactor: number;
}

export const DEFAULT_DECK_TITLE_FONT: DeckTitleFont = 'Inter';

/**
 * Curated offline-bundled title fonts for deck book spines.
 * Every family has its Latin .woff2 bundled under /public/fonts/.
 */
export const DECK_TITLE_FONT_OPTIONS: readonly DeckTitleFontOption[] = [
  {
    name: 'Inter',
    label: 'Inter',
    fontFamily: '"Inter", system-ui, sans-serif',
    fontWeight: 500,
    fontSizePx: 12,
    letterSpacing: '0.02em',
    verticalAdvanceFactor: 0.54,
  },
  {
    name: 'Playfair Display',
    label: 'Playfair Display',
    fontFamily: '"Playfair Display", Georgia, serif',
    fontWeight: 600,
    fontSizePx: 12.5,
    letterSpacing: '0.015em',
    verticalAdvanceFactor: 0.56,
  },
  {
    name: 'Cinzel',
    label: 'Cinzel',
    fontFamily: '"Cinzel", Georgia, serif',
    fontWeight: 600,
    fontSizePx: 11,
    letterSpacing: '0.055em',
    verticalAdvanceFactor: 0.68,
  },
  {
    name: 'Lora',
    label: 'Lora',
    fontFamily: '"Lora", Georgia, serif',
    fontWeight: 500,
    fontSizePx: 12.5,
    letterSpacing: '0.015em',
    verticalAdvanceFactor: 0.55,
  },
  {
    name: 'Bebas Neue',
    label: 'Bebas Neue',
    fontFamily: '"Bebas Neue", system-ui, sans-serif',
    fontWeight: 400,
    fontSizePx: 15,
    letterSpacing: '0.05em',
    verticalAdvanceFactor: 0.42,
  },
  {
    name: 'Caveat',
    label: 'Caveat',
    fontFamily: '"Caveat", cursive',
    fontWeight: 600,
    fontSizePx: 16,
    letterSpacing: '0.01em',
    verticalAdvanceFactor: 0.45,
  },
];

export const DECK_TITLE_FONT_NAMES = DECK_TITLE_FONT_OPTIONS.map((f) => f.name) as readonly DeckTitleFont[];

export const TITLE_FONT_SIZE_MIN = 10;
export const TITLE_FONT_SIZE_MAX = 20;
export const TITLE_TRANSPARENCY_MIN = 0;
export const TITLE_TRANSPARENCY_MAX = 100;
export const TITLE_LABEL_MAX_HEIGHT_RATIO = 0.6;
export const TITLE_TWO_LINE_MIN_BOOK_WIDTH_PX = 56;
export const TITLE_MIN_CONTRAST_RATIO = 4.5;

export const DECK_TITLE_POSITIONS: readonly DeckTitlePosition[] = ['top', 'center', 'bottom'];

export const DEFAULT_DECK_TITLE_STYLE: DeckTitleStyle = {
  bgColor: '#1B1118',
  transparency: 28,
  textColor: '#F5EFE7',
  fontSize: 13,
  position: 'center',
};

export interface TitleColorSwatch {
  hex: string;
  label: string;
}

export const TITLE_BG_SWATCHES: readonly TitleColorSwatch[] = [
  { hex: '#1B1118', label: 'Deep Plum' },
  { hex: '#231917', label: 'Espresso' },
  { hex: '#181C24', label: 'Slate Ink' },
  { hex: '#3A1E2B', label: 'Burgundy' },
  { hex: '#F4EDE0', label: 'Aged Cream' },
  { hex: '#E8DEC9', label: 'Parchment' },
];

export const TITLE_TEXT_SWATCHES: readonly TitleColorSwatch[] = [
  { hex: '#F5EFE7', label: 'Warm Cream' },
  { hex: '#FFFDF8', label: 'Soft Ivory' },
  { hex: '#EBD5DE', label: 'Rose Mist' },
  { hex: '#E8CFA0', label: 'Soft Gold' },
  { hex: '#231A20', label: 'Charcoal' },
  { hex: '#141014', label: 'Ink' },
];

export const COVER_TARGET_WIDTH_PX = 300;
export const COVER_TARGET_HEIGHT_PX = 700;
export const COVER_MAX_BYTES = 100 * 1024;
export const COVER_MAX_DATA_URL_LENGTH = 140_000;
export const COVER_DATA_URL_PREFIX = 'data:image/webp;base64,';
const COVER_DATA_URL_PATTERN = /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/;

export interface BookColorOption {
  hex: string;
  label: string;
  ink: string;
  border: string;
}

/**
 * Curated matte cloth tones harmonized with Folio's deep plum aesthetic.
 * Zero gloss, zero shine.
 */
export const BOOK_MATTE_COLORS: readonly BookColorOption[] = [
  { hex: '#4A2C40', label: 'Deep Plum', ink: '#F3ECE4', border: '#351F2D' },
  { hex: '#5D3549', label: 'Mulberry', ink: '#F5EFE7', border: '#442535' },
  { hex: '#6B4258', label: 'Dusty Fig', ink: '#F5EFE7', border: '#503042' },
  { hex: '#3E2F4B', label: 'Night Iris', ink: '#F2ECF5', border: '#2C2136' },
  { hex: '#4E3E5C', label: 'Muted Heather', ink: '#F3EEF6', border: '#382D44' },
  { hex: '#6D3A46', label: 'Claret', ink: '#F6EFE8', border: '#502933' },
  { hex: '#7A5463', label: 'Mauve Ash', ink: '#F8F2EC', border: '#5C3F4A' },
  { hex: '#383A4E', label: 'Plum Slate', ink: '#EFEFF4', border: '#272939' },
  { hex: '#59414E', label: 'Aubergine', ink: '#F5EFEA', border: '#402F39' },
  { hex: '#634A5E', label: 'Soft Amethyst', ink: '#F6F0F4', border: '#4A3646' },
  { hex: '#4B3642', label: 'Raisin', ink: '#F3EDE6', border: '#36262F' },
  { hex: '#734B54', label: 'Rosewood', ink: '#F7F1EB', border: '#56373F' },
];

export const BOOK_MIN_WIDTH_PX = 48;
export const BOOK_MAX_WIDTH_PX = 96;
export const BOOK_MAX_WIDTH_CARDS = 60;

export const BOOK_MIN_HEIGHT_PX = 212;
export const BOOK_MAX_HEIGHT_PX = 256;
export const BOOK_PAGE_EDGE_HEIGHT_PX = 8;
export const BOOK_GAP_PX = 4;

export const MIN_SHELF_COUNT = 1;
export const MAX_SHELF_COUNT = 50;

export const LONG_PRESS_DELAY_MS = 320;
export const SWIPE_CANCEL_DISTANCE_PX = 8;

const COLOR_HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;
const FONT_BY_NAME = new Map(DECK_TITLE_FONT_OPTIONS.map((f) => [f.name, f]));
const COLOR_BY_HEX = new Map(BOOK_MATTE_COLORS.map((c) => [c.hex.toUpperCase(), c]));

export function isValidDeckTitleFont(value: unknown): value is DeckTitleFont {
  return typeof value === 'string' && FONT_BY_NAME.has(value as DeckTitleFont);
}

export function getDeckTitleFontOption(font?: string | null): DeckTitleFontOption {
  if (font && FONT_BY_NAME.has(font as DeckTitleFont)) {
    return FONT_BY_NAME.get(font as DeckTitleFont)!;
  }
  return DECK_TITLE_FONT_OPTIONS[0];
}

export function estimateDataUrlByteSize(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

export function isValidDeckCoverDataUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > COVER_MAX_DATA_URL_LENGTH) return false;
  if (!COVER_DATA_URL_PATTERN.test(value)) return false;
  return estimateDataUrlByteSize(value) <= COVER_MAX_BYTES;
}

export function isValidBookColor(value: unknown): value is string {
  return typeof value === 'string' && COLOR_HEX_PATTERN.test(value);
}

export function isValidDeckTitlePosition(value: unknown): value is DeckTitlePosition {
  return value === 'top' || value === 'center' || value === 'bottom';
}

export function normalizeDeckTitleStyle(raw?: Partial<DeckTitleStyle> | null): DeckTitleStyle {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_DECK_TITLE_STYLE };
  }
  const bgColor = isValidBookColor(raw.bgColor)
    ? raw.bgColor.toUpperCase()
    : DEFAULT_DECK_TITLE_STYLE.bgColor;
  const textColor = isValidBookColor(raw.textColor)
    ? raw.textColor.toUpperCase()
    : DEFAULT_DECK_TITLE_STYLE.textColor;
  const transparency =
    typeof raw.transparency === 'number' && Number.isFinite(raw.transparency)
      ? Math.max(TITLE_TRANSPARENCY_MIN, Math.min(TITLE_TRANSPARENCY_MAX, Math.round(raw.transparency)))
      : DEFAULT_DECK_TITLE_STYLE.transparency;
  const fontSize =
    typeof raw.fontSize === 'number' && Number.isFinite(raw.fontSize)
      ? Math.max(TITLE_FONT_SIZE_MIN, Math.min(TITLE_FONT_SIZE_MAX, Math.round(raw.fontSize)))
      : DEFAULT_DECK_TITLE_STYLE.fontSize;
  const position = isValidDeckTitlePosition(raw.position)
    ? raw.position
    : DEFAULT_DECK_TITLE_STYLE.position;

  return { bgColor, transparency, textColor, fontSize, position };
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): RgbColor | null {
  if (!COLOR_HEX_PATTERN.test(hex)) return null;
  const clean = hex.slice(1);
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  };
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const toByte = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`.toUpperCase();
}

export function hexToRgba(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex) ?? { r: 27, g: 17, b: 24 };
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Number(clamped.toFixed(3))})`;
}

export function relativeLuminance(rgb: RgbColor): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

export function compositeHexOverBg(fgHex: string, fgAlpha: number, bgHex: string): string {
  const fg = hexToRgb(fgHex);
  const bg = hexToRgb(bgHex);
  if (!fg || !bg) return fgHex;
  const a = Math.max(0, Math.min(1, fgAlpha));
  return rgbToHex({
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
  });
}

export function computeContrastRatio(hexA: string, hexB: string): number {
  const rgbA = hexToRgb(hexA);
  const rgbB = hexToRgb(hexB);
  if (!rgbA || !rgbB) return 21;
  const lA = relativeLuminance(rgbA);
  const lB = relativeLuminance(rgbB);
  const lighter = Math.max(lA, lB);
  const darker = Math.min(lA, lB);
  return (lighter + 0.05) / (darker + 0.05);
}

export interface TitleContrastResult {
  ratio: number;
  isLow: boolean;
  effectiveBgHex: string;
}

/**
 * Evaluates text readability against the label background composited over the book spine color.
 * When transparency is 100% (text-only with soft shadow), compares directly against the spine color.
 */
export function evaluateTitleContrast(
  style: DeckTitleStyle,
  bookSpineHex: string
): TitleContrastResult {
  const bgOpacity = Math.max(0, Math.min(1, 1 - style.transparency / 100));
  const effectiveBgHex =
    bgOpacity <= 0
      ? bookSpineHex
      : compositeHexOverBg(style.bgColor, bgOpacity, bookSpineHex);
  const ratio = computeContrastRatio(style.textColor, effectiveBgHex);
  return {
    ratio,
    isLow: ratio < TITLE_MIN_CONTRAST_RATIO,
    effectiveBgHex,
  };
}

/**
 * Splits a title into 2 balanced lines at the word boundary closest to the middle.
 * Returns a single-element array if there is only one short word.
 */
export function splitTitleIntoTwoLines(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return ['Untitled'];
  const words = trimmed.split(/\s+/);
  if (words.length <= 1) {
    if (trimmed.length < 10) return [trimmed];
    const mid = Math.ceil(trimmed.length / 2);
    return [trimmed.slice(0, mid), trimmed.slice(mid)];
  }

  let bestSplit = 1;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (let i = 1; i < words.length; i += 1) {
    const leftLen = words.slice(0, i).join(' ').length;
    const rightLen = words.slice(i).join(' ').length;
    const diff = Math.abs(leftLen - rightLen);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestSplit = i;
    }
  }
  return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
}

export interface VerticalTitleLayout {
  lines: string[];
  fontSizePx: number;
  maxLabelHeightPx: number;
  maxTextHeightPx: number;
}

/**
 * Computes a compact vertical spine title layout capped at 60% of the book height.
 * Tries reducing font size slightly, and switching to 2 vertical lines on wide books,
 * before falling back to CSS ellipsis truncation.
 */
export function computeVerticalTitleLayout(
  title: string,
  fontOption: DeckTitleFontOption,
  requestedFontSize: number,
  bookWidthPx: number,
  bookHeightPx: number
): VerticalTitleLayout {
  const safeTitle = title.trim() || 'Untitled';
  const maxLabelHeightPx = Math.max(56, Math.round(bookHeightPx * TITLE_LABEL_MAX_HEIGHT_RATIO));
  const verticalPaddingPx = 16; // py-2 top + bottom
  const maxTextHeightPx = Math.max(40, maxLabelHeightPx - verticalPaddingPx);

  const clampedReq = Math.max(TITLE_FONT_SIZE_MIN, Math.min(TITLE_FONT_SIZE_MAX, requestedFontSize));
  // Subtle font-family optical scaling (e.g., Bebas Neue is condensed, Caveat has small x-height)
  const trackingEm = Number.parseFloat(fontOption.letterSpacing) || 0.02;
  const estimateHeight = (line: string, sizePx: number) =>
    line.length * sizePx * (fontOption.verticalAdvanceFactor + trackingEm);

  // 1) Try 1 line at user's chosen size
  if (estimateHeight(safeTitle, clampedReq) <= maxTextHeightPx) {
    return { lines: [safeTitle], fontSizePx: clampedReq, maxLabelHeightPx, maxTextHeightPx };
  }

  // 2) Try slight size reduction (up to 2px down, floored at 10px) on 1 line
  const minOneLineSize = Math.max(TITLE_FONT_SIZE_MIN, clampedReq - 2);
  for (let s = clampedReq - 1; s >= minOneLineSize; s -= 1) {
    if (estimateHeight(safeTitle, s) <= maxTextHeightPx) {
      return { lines: [safeTitle], fontSizePx: s, maxLabelHeightPx, maxTextHeightPx };
    }
  }

  // 3) On wider books, try 2 balanced vertical lines before resorting to "…"
  const canUseTwoLines = bookWidthPx >= TITLE_TWO_LINE_MIN_BOOK_WIDTH_PX;
  if (canUseTwoLines) {
    const twoLines = splitTitleIntoTwoLines(safeTitle);
    if (twoLines.length === 2) {
      const innerWidthPx = bookWidthPx - 18; // spine padding + label padding
      const maxTwoLineSize = Math.min(
        clampedReq,
        Math.floor(innerWidthPx / (2 * 1.18))
      );
      const startSize = Math.max(TITLE_FONT_SIZE_MIN, maxTwoLineSize);
      const floorSize = Math.max(TITLE_FONT_SIZE_MIN, clampedReq - 3);
      for (let s = startSize; s >= floorSize; s -= 1) {
        const tallest = Math.max(estimateHeight(twoLines[0], s), estimateHeight(twoLines[1], s));
        if (tallest <= maxTextHeightPx) {
          return { lines: twoLines, fontSizePx: s, maxLabelHeightPx, maxTextHeightPx };
        }
      }
      // Still slightly long: keep 2 lines at floorSize so max text shows before "…"
      return {
        lines: twoLines,
        fontSizePx: Math.max(TITLE_FONT_SIZE_MIN, Math.min(startSize, floorSize)),
        maxLabelHeightPx,
        maxTextHeightPx,
      };
    }
  }

  // 4) Narrow book fallback: reduce up to 2px and truncate cleanly with "…"
  return {
    lines: [safeTitle],
    fontSizePx: minOneLineSize,
    maxLabelHeightPx,
    maxTextHeightPx,
  };
}

export function isValidBookHeight(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 200 &&
    value <= 280
  );
}

export function isValidShelfIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < MAX_SHELF_COUNT;
}

export function isValidBookPosition(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 999;
}

/**
 * Builds the copy-ready AI image generation prompt for a deck cover.
 * Pure client helper — makes zero AI API calls.
 */
export function buildCoverImagePrompt(deckName: string, customInstructions?: string): string {
  const safeName = deckName.trim() || 'Study Deck';
  const custom = (customInstructions ?? '').trim();
  const subjectClause = custom
    ? `Subject and artwork direction: ${custom}.`
    : `Artwork inspired by the subject "${safeName}".`;

  return [
    'Create a tall 9:21 portrait book cover texture.',
    subjectClause,
    'Use a rich tactile texture such as cloth, leather, aged paper, or linen.',
    'Keep a matte finish with deep, muted colors that harmonize with a dark plum bookshelf.',
    'Compose a centered design with a calm, uncluttered middle area where a vertical cream label can sit clearly.',
    'Strictly no text, no letters, no numbers, no logos, no borders, no frames, no gloss or shine, and no 3D book mockup or perspective angle—just the flat full-bleed cover artwork.',
  ].join(' ');
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Computes a centered cover-fit crop rectangle matching targetWidth:targetHeight
 * without stretching the source image.
 */
export function computeCenterCropRect(
  srcWidth: number,
  srcHeight: number,
  targetWidth: number = COVER_TARGET_WIDTH_PX,
  targetHeight: number = COVER_TARGET_HEIGHT_PX
): CropRect {
  const safeSrcW = Math.max(1, srcWidth);
  const safeSrcH = Math.max(1, srcHeight);
  const targetAspect = targetWidth / targetHeight;
  const srcAspect = safeSrcW / safeSrcH;

  if (srcAspect > targetAspect) {
    const sw = Math.max(1, Math.round(safeSrcH * targetAspect));
    const sx = Math.max(0, Math.round((safeSrcW - sw) / 2));
    return { sx, sy: 0, sw, sh: safeSrcH };
  }

  const sh = Math.max(1, Math.round(safeSrcW / targetAspect));
  const sy = Math.max(0, Math.round((safeSrcH - sh) / 2));
  return { sx: 0, sy, sw: safeSrcW, sh };
}

/** Deterministic FNV-1a hash for stable fallback visuals on legacy decks. */
export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Spine thickness scales linearly with card count:
 * minimum 48dp at 0 cards, maximum 96dp reached at 60 cards.
 */
export function computeBookThickness(cardCount: number): number {
  const safe = Number.isFinite(cardCount) ? cardCount : 0;
  const clamped = Math.max(0, Math.min(BOOK_MAX_WIDTH_CARDS, safe));
  const ratio = clamped / BOOK_MAX_WIDTH_CARDS;
  return Math.round(BOOK_MIN_WIDTH_PX + (BOOK_MAX_WIDTH_PX - BOOK_MIN_WIDTH_PX) * ratio);
}

/** Generates a slightly varied book height within [BOOK_MIN_HEIGHT_PX, BOOK_MAX_HEIGHT_PX]. */
export function generateRandomBookHeight(rng: () => number = Math.random): number {
  const span = BOOK_MAX_HEIGHT_PX - BOOK_MIN_HEIGHT_PX;
  return BOOK_MIN_HEIGHT_PX + Math.floor(Math.max(0, Math.min(0.999999, rng())) * (span + 1));
}

/** Picks a matte color from the plum-harmonized palette, optionally avoiding the previous color. */
export function pickDefaultBookColor(
  avoidHex?: string,
  rng: () => number = Math.random
): string {
  const normalizedAvoid = avoidHex?.toUpperCase();
  const candidates = normalizedAvoid
    ? BOOK_MATTE_COLORS.filter((c) => c.hex.toUpperCase() !== normalizedAvoid)
    : BOOK_MATTE_COLORS;
  const pool = candidates.length > 0 ? candidates : BOOK_MATTE_COLORS;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * pool.length);
  return pool[idx].hex;
}

export function getBookColorOption(hex: string): BookColorOption {
  const found = COLOR_BY_HEX.get(hex.toUpperCase());
  if (found) return found;
  return {
    hex: COLOR_HEX_PATTERN.test(hex) ? hex.toUpperCase() : BOOK_MATTE_COLORS[0].hex,
    label: 'Custom',
    ink: '#F4EDE5',
    border: 'rgba(18, 8, 16, 0.36)',
  };
}

export interface ResolvedBookAppearance {
  color: string;
  inkColor: string;
  borderColor: string;
  height: number;
  titleFont: DeckTitleFont;
  titleStyle: DeckTitleStyle;
  coverImage: string | null;
}

export function resolveBookAppearance(
  deck: Pick<Deck, 'id' | 'color' | 'bookHeight' | 'titleFont' | 'titleStyle' | 'coverImage'>
): ResolvedBookAppearance {
  const h = hashString(deck.id || 'deck');
  const fallbackColor = BOOK_MATTE_COLORS[h % BOOK_MATTE_COLORS.length].hex;
  const fallbackHeight =
    BOOK_MIN_HEIGHT_PX + ((h >>> 8) % (BOOK_MAX_HEIGHT_PX - BOOK_MIN_HEIGHT_PX + 1));

  const colorHex = isValidBookColor(deck.color) ? deck.color.toUpperCase() : fallbackColor;
  const colorOption = getBookColorOption(colorHex);
  const height = isValidBookHeight(deck.bookHeight) ? deck.bookHeight : fallbackHeight;
  const titleFont = isValidDeckTitleFont(deck.titleFont)
    ? deck.titleFont
    : DEFAULT_DECK_TITLE_FONT;
  const titleStyle = normalizeDeckTitleStyle(deck.titleStyle);
  const coverImage = isValidDeckCoverDataUrl(deck.coverImage) ? deck.coverImage : null;

  return {
    color: colorOption.hex,
    inkColor: colorOption.ink,
    borderColor: colorOption.border,
    height,
    titleFont,
    titleStyle,
    coverImage,
  };
}

export function getDeckShelfIndex(deck: Pick<Deck, 'shelfIndex'>): number {
  return isValidShelfIndex(deck.shelfIndex) ? deck.shelfIndex : 0;
}

export function getDeckPosition(deck: Pick<Deck, 'position'>): number {
  return isValidBookPosition(deck.position) ? deck.position : Number.MAX_SAFE_INTEGER;
}

export function groupDecksIntoShelves(decks: readonly Deck[], requestedShelfCount: number = 1): Deck[][] {
  let maxShelfIdx = 0;
  for (const deck of decks) {
    const idx = getDeckShelfIndex(deck);
    if (idx > maxShelfIdx) maxShelfIdx = idx;
  }

  const safeRequested =
    typeof requestedShelfCount === 'number' && Number.isFinite(requestedShelfCount)
      ? Math.max(MIN_SHELF_COUNT, Math.min(MAX_SHELF_COUNT, Math.floor(requestedShelfCount)))
      : MIN_SHELF_COUNT;
  const totalShelves = Math.max(safeRequested, maxShelfIdx + 1);

  const shelves: Deck[][] = Array.from({ length: totalShelves }, () => []);
  for (const deck of decks) {
    const idx = getDeckShelfIndex(deck);
    shelves[idx].push(deck);
  }

  for (const shelf of shelves) {
    shelf.sort((a, b) => {
      const posA = getDeckPosition(a);
      const posB = getDeckPosition(b);
      if (posA !== posB) return posA - posB;
      const createdCmp = a.createdAt.localeCompare(b.createdAt);
      if (createdCmp !== 0) return createdCmp;
      return a.id.localeCompare(b.id);
    });
  }

  return shelves;
}

export interface DeckPlacementUpdate {
  deckId: string;
  shelfIndex: number;
  position: number;
}

/**
 * Moves a deck to the target shelf and insertion index, returning updated shelves
 * and only the decks whose persisted shelfIndex or position actually changed.
 */
export function moveDeckToShelfAndPosition(
  shelves: readonly (readonly Deck[])[],
  deckId: string,
  targetShelfIndex: number,
  targetPosition: number
): { shelves: Deck[][]; updates: DeckPlacementUpdate[] } {
  const nextShelves: Deck[][] = shelves.map((shelf) => [...shelf]);
  let movedDeck: Deck | null = null;
  let sourceShelfIndex = -1;

  for (let s = 0; s < nextShelves.length; s += 1) {
    const idx = nextShelves[s].findIndex((d) => d.id === deckId);
    if (idx !== -1) {
      movedDeck = nextShelves[s][idx];
      sourceShelfIndex = s;
      nextShelves[s].splice(idx, 1);
      break;
    }
  }

  if (!movedDeck || sourceShelfIndex === -1) {
    return { shelves: shelves.map((shelf) => [...shelf]), updates: [] };
  }

  const clampedShelf = Math.max(
    0,
    Math.min(nextShelves.length - 1, Math.floor(targetShelfIndex))
  );
  const targetList = nextShelves[clampedShelf];
  const clampedPos = Math.max(0, Math.min(targetList.length, Math.floor(targetPosition)));
  targetList.splice(clampedPos, 0, movedDeck);

  const affectedShelfIndices =
    sourceShelfIndex === clampedShelf ? [clampedShelf] : [sourceShelfIndex, clampedShelf];

  const updates: DeckPlacementUpdate[] = [];
  for (const sIdx of affectedShelfIndices) {
    nextShelves[sIdx] = nextShelves[sIdx].map((deck, pos) => {
      if (deck.shelfIndex !== sIdx || deck.position !== pos) {
        updates.push({ deckId: deck.id, shelfIndex: sIdx, position: pos });
      }
      return {
        ...deck,
        shelfIndex: sIdx,
        position: pos,
      };
    });
  }

  return { shelves: nextShelves, updates };
}

/**
 * Calculates the horizontal insertion index from pointer X and sibling book center X positions.
 */
export function computeInsertionIndex(pointerX: number, siblingCentersX: readonly number[]): number {
  for (let i = 0; i < siblingCentersX.length; i += 1) {
    if (pointerX < siblingCentersX[i]) {
      return i;
    }
  }
  return siblingCentersX.length;
}

/**
 * Computes auto-scroll velocity (px per frame) when dragging near a container edge.
 * Returns negative when near start edge, positive when near end edge, 0 otherwise.
 */
export function computeEdgeAutoScrollSpeed(
  pointerCoord: number,
  edgeStart: number,
  edgeEnd: number,
  zoneSize: number = 56,
  maxSpeed: number = 11
): number {
  if (zoneSize <= 0 || edgeEnd <= edgeStart) return 0;
  if (pointerCoord < edgeStart + zoneSize) {
    const t = Math.max(0, Math.min(1, (edgeStart + zoneSize - pointerCoord) / zoneSize));
    return -Math.round(Math.max(2, t * maxSpeed));
  }
  if (pointerCoord > edgeEnd - zoneSize) {
    const t = Math.max(0, Math.min(1, (pointerCoord - (edgeEnd - zoneSize)) / zoneSize));
    return Math.round(Math.max(2, t * maxSpeed));
  }
  return 0;
}

/**
 * Computes the next position index when appending a newly created deck to shelf 0
 * (or the given target shelf).
 */
export function getNextPositionOnShelf(decks: readonly Deck[], shelfIndex: number = 0): number {
  const shelfDecks = decks.filter((d) => getDeckShelfIndex(d) === shelfIndex);
  if (shelfDecks.length === 0) return 0;
  let maxPos = -1;
  for (const d of shelfDecks) {
    if (isValidBookPosition(d.position) && d.position > maxPos) {
      maxPos = d.position;
    }
  }
  return maxPos >= 0 ? Math.min(999, maxPos + 1) : shelfDecks.length;
}

/**
 * Returns the gentle top-edge vertical arch (in px) for a book spine and its paper strip,
 * scaling subtly from 4px on thin books (48px) up to 6px on thick books (96px).
 */
export function computeSpineTopCurvePx(widthPx: number): number {
  const safeWidth = Number.isFinite(widthPx) ? widthPx : BOOK_MIN_WIDTH_PX;
  const clamped = Math.max(BOOK_MIN_WIDTH_PX, Math.min(BOOK_MAX_WIDTH_PX, safeWidth));
  const t = (clamped - BOOK_MIN_WIDTH_PX) / (BOOK_MAX_WIDTH_PX - BOOK_MIN_WIDTH_PX);
  return Math.round(4 + t * 2);
}

export const DOUBLE_TAP_WINDOW_MS = 300;

export interface LastTapRecord {
  deckId: string;
  timestampMs: number;
}

/**
 * Pure double-tap evaluator for book spines.
 * Returns 'open' when the same deck is tapped twice within `windowMs` (inclusive),
 * resetting state so subsequent taps start fresh. Otherwise returns 'select'.
 */
export function evaluateBookTap(
  lastTap: LastTapRecord | null,
  deckId: string,
  nowMs: number,
  windowMs: number = DOUBLE_TAP_WINDOW_MS
): { action: 'open' | 'select'; nextLastTap: LastTapRecord | null } {
  if (
    lastTap !== null &&
    lastTap.deckId === deckId &&
    nowMs >= lastTap.timestampMs &&
    nowMs - lastTap.timestampMs <= windowMs
  ) {
    return { action: 'open', nextLastTap: null };
  }
  return {
    action: 'select',
    nextLastTap: { deckId, timestampMs: nowMs },
  };
}

