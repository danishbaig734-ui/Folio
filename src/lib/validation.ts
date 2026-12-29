/**
 * Schema bounds synchronized verbatim with firebase-blueprint.json and firestore.rules.
 */
export const SCHEMA_LIMITS = {
  idMaxLength: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  folderNameMin: 1,
  folderNameMax: 80,
  deckNameMin: 1,
  deckNameMax: 80,
  deckColorPattern: /^#[0-9a-fA-F]{6}$/,
  deckBookHeightMin: 200,
  deckBookHeightMax: 280,
  deckCoverMaxLength: 140_000,
  deckCoverMaxBytes: 100 * 1024,
  deckCoverDataUrlPattern: /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/,
  titleTransparencyMin: 0,
  titleTransparencyMax: 100,
  titleFontSizeMin: 10,
  titleFontSizeMax: 20,
  deckShelfIndexMin: 0,
  deckShelfIndexMax: 49,
  deckPositionMin: 0,
  deckPositionMax: 999,
  folderShelfCountMin: 1,
  folderShelfCountMax: 50,
  descriptionMax: 200,
  iconValueMin: 1,
  iconValueMax: 40,
  materialIconPattern: /^[a-z0-9_]+$/,
  questionMin: 1,
  questionMax: 5000,
  answerMin: 1,
  answerMax: 10000,
  seriesMinItems: 2,
  seriesMaxItems: 50,
  seriesItemMaxLength: 200,
  timezoneMax: 100,
  timezonePattern: /^[a-zA-Z0-9_/+-]+$/,
  reviewIntervalMin: 1,
  reviewIntervalMax: 3650,
} as const;

export type ValidFolderIconType = 'material' | 'emoji' | 'ascii';

export function isValidFolderIconType(value: unknown): value is ValidFolderIconType {
  return value === 'material' || value === 'emoji' || value === 'ascii';
}

export function isValidFirestoreId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= SCHEMA_LIMITS.idMaxLength &&
    SCHEMA_LIMITS.idPattern.test(id)
  );
}

export function isValidTimezoneId(timezone: string): boolean {
  return (
    typeof timezone === 'string' &&
    timezone.length >= 1 &&
    timezone.length <= SCHEMA_LIMITS.timezoneMax &&
    SCHEMA_LIMITS.timezonePattern.test(timezone)
  );
}

export function validateBoundedText(
  value: string,
  fieldLabel: string,
  minLength: number,
  maxLength: number
): string | null {
  const trimmed = value.trim();
  if (trimmed.length < minLength) {
    return `${fieldLabel} is required.`;
  }
  if (trimmed.length > maxLength) {
    return `${fieldLabel} must be ${maxLength} characters or fewer.`;
  }
  return null;
}

export function sanitizeFolderIcon(input?: {
  iconType?: ValidFolderIconType;
  iconValue?: string;
}): { iconType: ValidFolderIconType; iconValue: string } {
  const rawType = input?.iconType ?? 'material';
  const rawValue = (input?.iconValue ?? '').trim();

  if (!isValidFolderIconType(rawType)) {
    return { iconType: 'material', iconValue: 'folder' };
  }

  if (!rawValue) {
    return { iconType: 'material', iconValue: 'folder' };
  }

  if (rawValue.length > SCHEMA_LIMITS.iconValueMax) {
    throw new Error(`Icon must be ${SCHEMA_LIMITS.iconValueMax} characters or fewer.`);
  }

  if (rawType === 'material') {
    const normalized = rawValue.toLowerCase();
    if (!SCHEMA_LIMITS.materialIconPattern.test(normalized)) {
      throw new Error('Material icon names may only use lowercase letters, numbers, and underscores.');
    }
    return { iconType: 'material', iconValue: normalized };
  }

  return { iconType: rawType, iconValue: rawValue };
}

export function sanitizeFolderInput(input: {
  name: string;
  description?: string;
  iconType?: ValidFolderIconType;
  iconValue?: string;
}): {
  name: string;
  description: string;
  iconType: ValidFolderIconType;
  iconValue: string;
} {
  const name = input.name.trim();
  const description = (input.description ?? '').trim();
  const nameErr = validateBoundedText(
    name,
    'Folder name',
    SCHEMA_LIMITS.folderNameMin,
    SCHEMA_LIMITS.folderNameMax
  );
  if (nameErr) throw new Error(nameErr);
  const descErr = validateBoundedText(description, 'Description', 0, SCHEMA_LIMITS.descriptionMax);
  if (descErr) throw new Error(descErr);
  const icon = sanitizeFolderIcon({ iconType: input.iconType, iconValue: input.iconValue });
  return { name, description, iconType: icon.iconType, iconValue: icon.iconValue };
}

export const VALID_DECK_TITLE_FONTS = [
  'Inter',
  'Playfair Display',
  'Cinzel',
  'Lora',
  'Bebas Neue',
  'Caveat',
] as const;

export type ValidDeckTitleFont = (typeof VALID_DECK_TITLE_FONTS)[number];

export function isValidDeckTitleFontName(value: unknown): value is ValidDeckTitleFont {
  return (
    typeof value === 'string' && (VALID_DECK_TITLE_FONTS as readonly string[]).includes(value)
  );
}

export function sanitizeDeckInput(input: { name: string; description?: string }): {
  name: string;
  description: string;
} {
  const name = input.name.trim();
  const description = (input.description ?? '').trim();
  const nameErr = validateBoundedText(
    name,
    'Deck name',
    SCHEMA_LIMITS.deckNameMin,
    SCHEMA_LIMITS.deckNameMax
  );
  if (nameErr) throw new Error(nameErr);
  const descErr = validateBoundedText(description, 'Description', 0, SCHEMA_LIMITS.descriptionMax);
  if (descErr) throw new Error(descErr);
  return { name, description };
}

export function sanitizeDeckColor(color?: string): string | undefined {
  if (color === undefined) return undefined;
  const trimmed = color.trim().toUpperCase();
  if (!SCHEMA_LIMITS.deckColorPattern.test(trimmed)) {
    throw new Error('Book color must be a valid 6-digit hex color.');
  }
  return trimmed;
}

export function sanitizeDeckBookHeight(height?: number): number | undefined {
  if (height === undefined) return undefined;
  if (
    typeof height !== 'number' ||
    !Number.isInteger(height) ||
    height < SCHEMA_LIMITS.deckBookHeightMin ||
    height > SCHEMA_LIMITS.deckBookHeightMax
  ) {
    throw new Error(
      `Book height must be an integer between ${SCHEMA_LIMITS.deckBookHeightMin} and ${SCHEMA_LIMITS.deckBookHeightMax}.`
    );
  }
  return height;
}

export function sanitizeDeckTitleFont(font?: string | null): ValidDeckTitleFont | undefined {
  if (font === undefined || font === null || font === '') return undefined;
  if (!isValidDeckTitleFontName(font)) {
    throw new Error('Selected title font is not allowed.');
  }
  return font;
}

export type ValidDeckTitlePosition = 'top' | 'center' | 'bottom';

export function isValidDeckTitlePositionName(value: unknown): value is ValidDeckTitlePosition {
  return value === 'top' || value === 'center' || value === 'bottom';
}

export interface SanitizedDeckTitleStyle {
  bgColor: string;
  transparency: number;
  textColor: string;
  fontSize: number;
  position: ValidDeckTitlePosition;
}

export function sanitizeDeckTitleStyle(style?: Partial<SanitizedDeckTitleStyle> | null): SanitizedDeckTitleStyle | undefined {
  if (style === undefined || style === null) return undefined;
  if (typeof style !== 'object') {
    throw new Error('Title style must be an object.');
  }
  const bgColor = String(style.bgColor ?? '').trim().toUpperCase();
  if (!SCHEMA_LIMITS.deckColorPattern.test(bgColor)) {
    throw new Error('Label background color must be a valid 6-digit hex color.');
  }
  const textColor = String(style.textColor ?? '').trim().toUpperCase();
  if (!SCHEMA_LIMITS.deckColorPattern.test(textColor)) {
    throw new Error('Label text color must be a valid 6-digit hex color.');
  }
  const transparency = Number(style.transparency);
  if (
    !Number.isInteger(transparency) ||
    transparency < SCHEMA_LIMITS.titleTransparencyMin ||
    transparency > SCHEMA_LIMITS.titleTransparencyMax
  ) {
    throw new Error('Label transparency must be an integer between 0 and 100.');
  }
  const fontSize = Number(style.fontSize);
  if (
    !Number.isInteger(fontSize) ||
    fontSize < SCHEMA_LIMITS.titleFontSizeMin ||
    fontSize > SCHEMA_LIMITS.titleFontSizeMax
  ) {
    throw new Error('Label text size must be an integer between 10 and 20.');
  }
  if (!isValidDeckTitlePositionName(style.position)) {
    throw new Error('Label position must be top, center, or bottom.');
  }
  return {
    bgColor,
    transparency,
    textColor,
    fontSize,
    position: style.position,
  };
}

export function sanitizeDeckCoverImage(
  coverImage?: string | null
): string | null | undefined {
  if (coverImage === undefined) return undefined;
  if (coverImage === null || coverImage === '') return null;
  if (typeof coverImage !== 'string') {
    throw new Error('Cover image must be a valid WebP image.');
  }
  if (coverImage.length > SCHEMA_LIMITS.deckCoverMaxLength) {
    throw new Error('Cover image must be under 100 KB.');
  }
  if (!SCHEMA_LIMITS.deckCoverDataUrlPattern.test(coverImage)) {
    throw new Error('Cover image must be saved as a WebP data URL.');
  }
  const commaIdx = coverImage.indexOf(',');
  const b64 = commaIdx === -1 ? '' : coverImage.slice(commaIdx + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  const byteSize = Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
  if (byteSize > SCHEMA_LIMITS.deckCoverMaxBytes) {
    throw new Error('Cover image must be under 100 KB.');
  }
  return coverImage;
}

export function sanitizeDeckPlacement(input: {
  shelfIndex?: number;
  position?: number;
}): { shelfIndex?: number; position?: number } {
  const out: { shelfIndex?: number; position?: number } = {};
  if (input.shelfIndex !== undefined) {
    if (
      typeof input.shelfIndex !== 'number' ||
      !Number.isInteger(input.shelfIndex) ||
      input.shelfIndex < SCHEMA_LIMITS.deckShelfIndexMin ||
      input.shelfIndex > SCHEMA_LIMITS.deckShelfIndexMax
    ) {
      throw new Error(
        `Shelf index must be an integer between ${SCHEMA_LIMITS.deckShelfIndexMin} and ${SCHEMA_LIMITS.deckShelfIndexMax}.`
      );
    }
    out.shelfIndex = input.shelfIndex;
  }
  if (input.position !== undefined) {
    if (
      typeof input.position !== 'number' ||
      !Number.isInteger(input.position) ||
      input.position < SCHEMA_LIMITS.deckPositionMin ||
      input.position > SCHEMA_LIMITS.deckPositionMax
    ) {
      throw new Error(
        `Book position must be an integer between ${SCHEMA_LIMITS.deckPositionMin} and ${SCHEMA_LIMITS.deckPositionMax}.`
      );
    }
    out.position = input.position;
  }
  return out;
}

export function sanitizeShelfCount(shelfCount: number): number {
  if (
    typeof shelfCount !== 'number' ||
    !Number.isInteger(shelfCount) ||
    shelfCount < SCHEMA_LIMITS.folderShelfCountMin ||
    shelfCount > SCHEMA_LIMITS.folderShelfCountMax
  ) {
    throw new Error(
      `Shelf count must be an integer between ${SCHEMA_LIMITS.folderShelfCountMin} and ${SCHEMA_LIMITS.folderShelfCountMax}.`
    );
  }
  return shelfCount;
}

export type ValidCardType = 'standard' | 'yesno' | 'series' | 'fillin' | 'multi';

export function isValidCardType(value: unknown): value is ValidCardType {
  return (
    value === 'standard' ||
    value === 'yesno' ||
    value === 'series' ||
    value === 'fillin' ||
    value === 'multi'
  );
}

export function sanitizeCardInput(input: {
  question: string;
  answer: string;
  cardType?: ValidCardType;
  seriesItems?: string[];
}): {
  question: string;
  answer: string;
  cardType: ValidCardType;
  seriesItems: string[];
} {
  const cardType: ValidCardType = isValidCardType(input.cardType) ? input.cardType : 'standard';
  const question = input.question.trim();
  const answer = input.answer.trim();

  if (cardType === 'series') {
    const qErr = validateBoundedText(question, 'Title', 0, SCHEMA_LIMITS.questionMax);
    if (qErr) throw new Error(qErr);
    const aErr = validateBoundedText(answer, 'Explanation', 0, SCHEMA_LIMITS.answerMax);
    if (aErr) throw new Error(aErr);

    const rawItems = Array.isArray(input.seriesItems) ? input.seriesItems : [];
    const seriesItems = rawItems.map((item) => String(item).trim()).filter(Boolean);
    if (seriesItems.length < SCHEMA_LIMITS.seriesMinItems) {
      throw new Error(`Add at least ${SCHEMA_LIMITS.seriesMinItems} items for a series card.`);
    }
    if (seriesItems.length > SCHEMA_LIMITS.seriesMaxItems) {
      throw new Error(`Series cards can have at most ${SCHEMA_LIMITS.seriesMaxItems} items.`);
    }
    for (const item of seriesItems) {
      if (item.length > SCHEMA_LIMITS.seriesItemMaxLength) {
        throw new Error(
          `Each series item must be ${SCHEMA_LIMITS.seriesItemMaxLength} characters or fewer.`
        );
      }
    }
    return { question, answer, cardType: 'series', seriesItems };
  }

  if (cardType === 'fillin' || cardType === 'multi') {
    const qErr = validateBoundedText(
      question,
      'Question',
      SCHEMA_LIMITS.questionMin,
      SCHEMA_LIMITS.questionMax
    );
    if (qErr) throw new Error(qErr);
    const aErr = validateBoundedText(answer, 'Explanation', 0, SCHEMA_LIMITS.answerMax);
    if (aErr) throw new Error(aErr);
    return { question, answer, cardType, seriesItems: [] };
  }

  const qErr = validateBoundedText(
    question,
    'Question',
    SCHEMA_LIMITS.questionMin,
    SCHEMA_LIMITS.questionMax
  );
  if (qErr) throw new Error(qErr);
  const aErr = validateBoundedText(
    answer,
    'Answer',
    SCHEMA_LIMITS.answerMin,
    SCHEMA_LIMITS.answerMax
  );
  if (aErr) throw new Error(aErr);
  return { question, answer, cardType, seriesItems: [] };
}
