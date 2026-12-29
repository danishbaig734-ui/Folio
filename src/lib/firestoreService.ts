import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import {
  createId,
  DEFAULT_FOLDER_ICON,
  type CardType,
  type Deck,
  type DeckTitleFont,
  type DeckTitleStyle,
  type Flashcard,
  type Folder,
  type FolderIconType,
  type FolderSummaryStats,
  type LibraryState,
} from './flashcards';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  computeNextSchedule,
  createInitialCardSchedule,
  DEFAULT_REVIEW_INTERVALS,
  detectUserTimezone,
  getTodayDateKey,
  isValidRating,
  normalizeReviewIntervals,
  normalizeTimezone,
  validateReviewIntervals,
  type CardScheduleIso,
  type ReviewIntervals,
  type ReviewRating,
} from './srs';
import {
  isValidCardType,
  isValidDeckTitleFontName,
  isValidDeckTitlePositionName,
  isValidFirestoreId,
  isValidFolderIconType,
  SCHEMA_LIMITS,
  sanitizeCardInput,
  sanitizeDeckBookHeight,
  sanitizeDeckColor,
  sanitizeDeckCoverImage,
  sanitizeDeckInput,
  sanitizeDeckPlacement,
  sanitizeDeckTitleFont,
  sanitizeDeckTitleStyle,
  sanitizeFolderInput,
  sanitizeShelfCount,
} from './validation';
import { evaluateCardMigration } from './cardMigration';
import { parseFillinQuestion } from './fillinCard';
import { parseMultiQuestion } from './multiCard';
import { parseYesNoQuestion } from './yesNoCard';

const MAX_BATCH_OPS = 400;

export class MissingFirestoreIndexError extends Error {
  readonly indexUrl: string | null;

  constructor(message: string, indexUrl: string | null) {
    super(message);
    this.name = 'MissingFirestoreIndexError';
    this.indexUrl = indexUrl;
  }
}

export function isMissingFirestoreIndexError(error: unknown): error is MissingFirestoreIndexError {
  return error instanceof MissingFirestoreIndexError;
}

export interface SpecialFlashcardEntry {
  card: Flashcard;
  folderId: string;
  deckId: string;
  cardType: 'series' | 'yesno' | 'fillin' | 'multi';
}

export class AuthSessionChangedError extends Error {
  constructor(message = 'Authentication session changed.') {
    super(message);
    this.name = 'AuthSessionChangedError';
  }
}

export function isAuthSessionChangedError(error: unknown): boolean {
  return error instanceof AuthSessionChangedError;
}

function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code) : '';
  if (code === 'permission-denied') return true;
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes('Missing or insufficient permissions') ||
    message.includes('PERMISSION_DENIED')
  );
}

function assertActiveSession(expectedUid: string): void {
  if (!auth.currentUser || auth.currentUser.uid !== expectedUid) {
    throw new AuthSessionChangedError();
  }
}

async function ensureFreshSessionToken(expectedUid: string): Promise<void> {
  assertActiveSession(expectedUid);
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new AuthSessionChangedError();
  }
  try {
    await currentUser.getIdToken();
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (
      !auth.currentUser ||
      auth.currentUser.uid !== expectedUid ||
      code === 'auth/user-token-expired' ||
      code === 'auth/user-disabled' ||
      code === 'auth/user-not-found' ||
      code === 'auth/no-current-user'
    ) {
      throw new AuthSessionChangedError();
    }
    throw error;
  }
  assertActiveSession(expectedUid);
}

function handleScopedFirestoreError(
  expectedUid: string,
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  if (error instanceof AuthSessionChangedError) {
    throw error;
  }
  if (
    isPermissionDeniedError(error) &&
    (!auth.currentUser || auth.currentUser.uid !== expectedUid)
  ) {
    throw new AuthSessionChangedError();
  }
  handleFirestoreError(error, operationType, path);
}

function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

function toNullableIsoString(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return null;
}

function sortByCreatedAtAsc<T extends { createdAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function isNonNegInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function parseFolderSummaryStats(raw: unknown): FolderSummaryStats | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const record = raw as Record<string, unknown>;
  const dateKey = typeof record.summaryDateKey === 'string' ? record.summaryDateKey : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return undefined;
  if (
    !isNonNegInt(record.deckCount) ||
    !isNonNegInt(record.cardCount) ||
    !isNonNegInt(record.dueCount) ||
    !isNonNegInt(record.againCount) ||
    !isNonNegInt(record.hardCount) ||
    !isNonNegInt(record.goodCount) ||
    !isNonNegInt(record.easyCount)
  ) {
    return undefined;
  }
  return {
    deckCount: record.deckCount,
    cardCount: record.cardCount,
    dueCount: record.dueCount,
    againCount: record.againCount,
    hardCount: record.hardCount,
    goodCount: record.goodCount,
    easyCount: record.easyCount,
    summaryDateKey: dateKey,
  };
}

async function deleteRefsInBatches(refs: DocumentReference[], pathLabel: string): Promise<void> {
  for (let i = 0; i < refs.length; i += MAX_BATCH_OPS) {
    const chunk = refs.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, pathLabel);
    }
  }
}

export interface UserProfileSettings {
  timezone: string;
  reviewIntervals: ReviewIntervals;
}

export async function syncUserProfile(
  uid: string,
  timezone: string = detectUserTimezone()
): Promise<UserProfileSettings> {
  if (!isValidFirestoreId(uid)) {
    throw new Error('Invalid user ID.');
  }
  await ensureFreshSessionToken(uid);
  const safeZone = normalizeTimezone(timezone);
  const profilePath = `users/${uid}`;
  const profileRef = doc(db, profilePath);

  let snap;
  try {
    snap = await getDoc(profileRef);
  } catch (error) {
    handleScopedFirestoreError(uid, error, OperationType.GET, profilePath);
  }

  if (!snap.exists()) {
    assertActiveSession(uid);
    const defaultIntervals = { ...DEFAULT_REVIEW_INTERVALS };
    try {
      await setDoc(profileRef, {
        ownerId: uid,
        timezone: safeZone,
        reviewIntervals: defaultIntervals,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { timezone: safeZone, reviewIntervals: defaultIntervals };
    } catch (error) {
      handleScopedFirestoreError(uid, error, OperationType.CREATE, profilePath);
    }
  }

  const data = snap.data();
  const existingZone = typeof data?.timezone === 'string' ? data.timezone : null;
  if (existingZone !== safeZone) {
    assertActiveSession(uid);
    try {
      await updateDoc(profileRef, {
        timezone: safeZone,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleScopedFirestoreError(uid, error, OperationType.UPDATE, profilePath);
    }
  }

  const reviewIntervals = normalizeReviewIntervals(data?.reviewIntervals);
  return { timezone: safeZone, reviewIntervals };
}

export async function upsertUserProfileTimezone(
  uid: string,
  timezone: string = detectUserTimezone()
): Promise<string> {
  const profile = await syncUserProfile(uid, timezone);
  return profile.timezone;
}

export async function saveUserReviewIntervals(
  uid: string,
  intervals: ReviewIntervals,
  timezone: string = detectUserTimezone()
): Promise<ReviewIntervals> {
  if (!isValidFirestoreId(uid)) {
    throw new Error('Invalid user ID.');
  }
  const validation = validateReviewIntervals(intervals);
  if (!validation.valid || !validation.intervals) {
    throw new Error(validation.error || 'Invalid review intervals.');
  }

  await ensureFreshSessionToken(uid);
  const validatedIntervals = validation.intervals;
  const profilePath = `users/${uid}`;
  const profileRef = doc(db, profilePath);

  let snap;
  try {
    snap = await getDoc(profileRef);
  } catch (error) {
    handleScopedFirestoreError(uid, error, OperationType.GET, profilePath);
  }

  assertActiveSession(uid);
  if (!snap.exists()) {
    const safeZone = normalizeTimezone(timezone);
    try {
      await setDoc(profileRef, {
        ownerId: uid,
        timezone: safeZone,
        reviewIntervals: validatedIntervals,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return validatedIntervals;
    } catch (error) {
      handleScopedFirestoreError(uid, error, OperationType.CREATE, profilePath);
    }
  }

  try {
    await updateDoc(profileRef, {
      reviewIntervals: validatedIntervals,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleScopedFirestoreError(uid, error, OperationType.UPDATE, profilePath);
  }

  return validatedIntervals;
}

export async function loadUserLibrary(uid: string): Promise<LibraryState> {
  if (!isValidFirestoreId(uid)) {
    throw new Error('Invalid user ID.');
  }
  await ensureFreshSessionToken(uid);

  const foldersPath = `users/${uid}/folders`;
  let folderSnap;
  try {
    const foldersQuery = query(
      collection(db, foldersPath),
      where('ownerId', '==', uid),
      limit(100)
    );
    folderSnap = await getDocs(foldersQuery);
  } catch (error) {
    handleScopedFirestoreError(uid, error, OperationType.LIST, foldersPath);
  }

  const folders: Folder[] = await Promise.all(
    folderSnap.docs.map(async (folderDoc) => {
      assertActiveSession(uid);
      const fData = folderDoc.data();
      const folderId = folderDoc.id;
      const decksPath = `${foldersPath}/${folderId}/decks`;

      let deckSnap;
      try {
        const decksQuery = query(
          collection(db, decksPath),
          where('ownerId', '==', uid),
          limit(100)
        );
        deckSnap = await getDocs(decksQuery);
      } catch (error) {
        handleScopedFirestoreError(uid, error, OperationType.LIST, decksPath);
      }

      const decks: Deck[] = await Promise.all(
        deckSnap.docs.map(async (deckDoc) => {
          assertActiveSession(uid);
          const dData = deckDoc.data();
          const deckId = deckDoc.id;
          const cardsPath = `${decksPath}/${deckId}/cards`;
          let cardCount = 0;
          try {
            const countQuery = query(
              collection(db, cardsPath),
              where('ownerId', '==', uid)
            );
            const countSnap = await getCountFromServer(countQuery);
            cardCount = countSnap.data().count;
          } catch (error) {
            handleScopedFirestoreError(uid, error, OperationType.LIST, cardsPath);
          }

          const rawColor =
            typeof dData.color === 'string' && SCHEMA_LIMITS.deckColorPattern.test(dData.color)
              ? dData.color.toUpperCase()
              : undefined;
          const rawBookHeight =
            typeof dData.bookHeight === 'number' &&
            Number.isInteger(dData.bookHeight) &&
            dData.bookHeight >= SCHEMA_LIMITS.deckBookHeightMin &&
            dData.bookHeight <= SCHEMA_LIMITS.deckBookHeightMax
              ? dData.bookHeight
              : undefined;
          const rawTitleFont: DeckTitleFont | undefined = isValidDeckTitleFontName(dData.titleFont)
            ? dData.titleFont
            : undefined;
          let rawTitleStyle: DeckTitleStyle | undefined;
          if (dData.titleStyle && typeof dData.titleStyle === 'object') {
            const ts = dData.titleStyle as Record<string, unknown>;
            if (
              typeof ts.bgColor === 'string' &&
              SCHEMA_LIMITS.deckColorPattern.test(ts.bgColor) &&
              typeof ts.textColor === 'string' &&
              SCHEMA_LIMITS.deckColorPattern.test(ts.textColor) &&
              typeof ts.transparency === 'number' &&
              Number.isInteger(ts.transparency) &&
              ts.transparency >= SCHEMA_LIMITS.titleTransparencyMin &&
              ts.transparency <= SCHEMA_LIMITS.titleTransparencyMax &&
              typeof ts.fontSize === 'number' &&
              Number.isInteger(ts.fontSize) &&
              ts.fontSize >= SCHEMA_LIMITS.titleFontSizeMin &&
              ts.fontSize <= SCHEMA_LIMITS.titleFontSizeMax &&
              isValidDeckTitlePositionName(ts.position)
            ) {
              rawTitleStyle = {
                bgColor: ts.bgColor.toUpperCase(),
                transparency: ts.transparency,
                textColor: ts.textColor.toUpperCase(),
                fontSize: ts.fontSize,
                position: ts.position,
              };
            }
          }
          let rawCoverImage: string | null | undefined;
          if (dData.coverImage === null) {
            rawCoverImage = null;
          } else if (
            typeof dData.coverImage === 'string' &&
            dData.coverImage.length <= SCHEMA_LIMITS.deckCoverMaxLength &&
            SCHEMA_LIMITS.deckCoverDataUrlPattern.test(dData.coverImage)
          ) {
            rawCoverImage = dData.coverImage;
          }
          const rawShelfIndex =
            typeof dData.shelfIndex === 'number' &&
            Number.isInteger(dData.shelfIndex) &&
            dData.shelfIndex >= SCHEMA_LIMITS.deckShelfIndexMin &&
            dData.shelfIndex <= SCHEMA_LIMITS.deckShelfIndexMax
              ? dData.shelfIndex
              : undefined;
          const rawPosition =
            typeof dData.position === 'number' &&
            Number.isInteger(dData.position) &&
            dData.position >= SCHEMA_LIMITS.deckPositionMin &&
            dData.position <= SCHEMA_LIMITS.deckPositionMax
              ? dData.position
              : undefined;

          return {
            id: deckId,
            name: String(dData.name ?? ''),
            description: String(dData.description ?? ''),
            cards: [],
            cardCount,
            cardsLoaded: false,
            ...(rawColor !== undefined ? { color: rawColor } : {}),
            ...(rawBookHeight !== undefined ? { bookHeight: rawBookHeight } : {}),
            ...(rawTitleFont !== undefined ? { titleFont: rawTitleFont } : {}),
            ...(rawTitleStyle !== undefined ? { titleStyle: rawTitleStyle } : {}),
            ...(rawCoverImage !== undefined ? { coverImage: rawCoverImage } : {}),
            ...(rawShelfIndex !== undefined ? { shelfIndex: rawShelfIndex } : {}),
            ...(rawPosition !== undefined ? { position: rawPosition } : {}),
            createdAt: toIsoString(dData.createdAt),
            updatedAt: toIsoString(dData.updatedAt ?? dData.createdAt),
          };
        })
      );

      const rawIconType = fData.iconType;
      const rawIconValue = typeof fData.iconValue === 'string' ? fData.iconValue.trim() : '';
      const hasValidIcon = isValidFolderIconType(rawIconType) && rawIconValue.length > 0;
      const summary = parseFolderSummaryStats(fData.stats);
      const rawShelfCount =
        typeof fData.shelfCount === 'number' &&
        Number.isInteger(fData.shelfCount) &&
        fData.shelfCount >= SCHEMA_LIMITS.folderShelfCountMin &&
        fData.shelfCount <= SCHEMA_LIMITS.folderShelfCountMax
          ? fData.shelfCount
          : undefined;

      const sortedDecks = [...decks].sort((a, b) => {
        const sA = a.shelfIndex ?? 0;
        const sB = b.shelfIndex ?? 0;
        if (sA !== sB) return sA - sB;
        const pA = a.position ?? Number.MAX_SAFE_INTEGER;
        const pB = b.position ?? Number.MAX_SAFE_INTEGER;
        if (pA !== pB) return pA - pB;
        return a.createdAt.localeCompare(b.createdAt);
      });

      return {
        id: folderId,
        name: String(fData.name ?? ''),
        description: String(fData.description ?? ''),
        iconType: hasValidIcon ? rawIconType : undefined,
        iconValue: hasValidIcon ? rawIconValue : undefined,
        summary,
        ...(rawShelfCount !== undefined ? { shelfCount: rawShelfCount } : {}),
        decks: sortedDecks,
        createdAt: toIsoString(fData.createdAt),
      };
    })
  );

  return { folders: sortByCreatedAtAsc(folders) };
}

const DECK_CARD_PAGE_SIZE = 500;
const DECK_CARD_MAX_PAGES = 10;

function hydrateFlashcardDoc(
  cardDoc: QueryDocumentSnapshot<DocumentData>,
  fallbackNextIso: string
): Flashcard {
  const data = cardDoc.data();
  const nextReviewAt =
    data.nextReviewAt instanceof Timestamp || typeof data.nextReviewAt === 'string'
      ? toIsoString(data.nextReviewAt)
      : fallbackNextIso;

  const { needsMigration, migratedQuestion, migratedAnswer } = evaluateCardMigration(data);
  const question = needsMigration ? migratedQuestion : String(data.question ?? '');
  const answer = needsMigration ? migratedAnswer : String(data.answer ?? '');

  const rawSeries = Array.isArray(data.seriesItems)
    ? data.seriesItems.map((item) => String(item ?? '').trim()).filter(Boolean)
    : undefined;

  const rawType = isValidCardType(data.cardType) ? data.cardType : undefined;
  const resolvedType: CardType | undefined =
    rawType === 'series' && rawSeries && rawSeries.length >= 2
      ? 'series'
      : rawType === 'multi'
        ? 'multi'
        : rawType === 'fillin'
          ? parseMultiQuestion(question).hasMultiToken
            ? 'multi'
            : 'fillin'
          : rawType === 'yesno'
            ? parseMultiQuestion(question).hasMultiToken
              ? 'multi'
              : 'yesno'
            : rawType === 'standard'
              ? parseMultiQuestion(question).hasMultiToken
                ? 'multi'
                : parseFillinQuestion(question).isFillin
                  ? 'fillin'
                  : parseYesNoQuestion(question).isYesNo
                    ? 'yesno'
                    : 'standard'
              : parseMultiQuestion(question).hasMultiToken
                ? 'multi'
                : parseFillinQuestion(question).isFillin
                  ? 'fillin'
                  : undefined;

  return {
    id: cardDoc.id,
    question,
    answer,
    ...(resolvedType ? { cardType: resolvedType } : {}),
    ...(resolvedType === 'series' && rawSeries ? { seriesItems: rawSeries } : {}),
    createdAt: toIsoString(data.createdAt),
    nextReviewAt,
    intervalDays: typeof data.intervalDays === 'number' ? data.intervalDays : 0,
    lastReviewedAt: toNullableIsoString(data.lastReviewedAt),
    lastRating: isValidRating(data.lastRating) ? data.lastRating : null,
    reviewCount: typeof data.reviewCount === 'number' ? data.reviewCount : 0,
    lapseCount: typeof data.lapseCount === 'number' ? data.lapseCount : 0,
  };
}

export async function loadDeckCards(
  uid: string,
  folderId: string,
  deckId: string,
  timezone: string = detectUserTimezone()
): Promise<Flashcard[]> {
  const cardsPath = `users/${uid}/folders/${folderId}/decks/${deckId}/cards`;
  const fallbackSchedule = createInitialCardSchedule(timezone);
  const fallbackNextIso = fallbackSchedule.nextReviewAt.toISOString();

  try {
    await ensureFreshSessionToken(uid);
    const cards: Flashcard[] = [];
    let cursor: QueryDocumentSnapshot<DocumentData> | null = null;

    for (let page = 0; page < DECK_CARD_MAX_PAGES; page += 1) {
      assertActiveSession(uid);
      const cardsQuery: Query<DocumentData> = cursor
        ? query(
            collection(db, cardsPath),
            where('ownerId', '==', uid),
            limit(DECK_CARD_PAGE_SIZE),
            startAfter(cursor)
          )
        : query(
            collection(db, cardsPath),
            where('ownerId', '==', uid),
            limit(DECK_CARD_PAGE_SIZE)
          );

      const snap: QuerySnapshot<DocumentData> = await getDocs(cardsQuery);
      for (const cardDoc of snap.docs) {
        cards.push(hydrateFlashcardDoc(cardDoc, fallbackNextIso));
      }

      if (snap.docs.length < DECK_CARD_PAGE_SIZE) {
        break;
      }
      cursor = snap.docs[snap.docs.length - 1];
    }

    return sortByCreatedAtAsc(cards);
  } catch (error) {
    handleScopedFirestoreError(uid, error, OperationType.LIST, cardsPath);
  }
}

function extractFirestoreIndexUrl(error: unknown): string | null {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const match = /https:\/\/console\.firebase\.google\.com[^\s"'<>]+/i.exec(message);
  return match ? match[0] : null;
}

function isFailedPreconditionIndexError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code) : '';
  const message = error instanceof Error ? error.message : String(error);
  return (
    code === 'failed-precondition' ||
    message.toLowerCase().includes('requires an index') ||
    message.includes('console.firebase.google.com')
  );
}

export async function loadSpecialCards(
  uid: string,
  timezone: string = detectUserTimezone()
): Promise<SpecialFlashcardEntry[]> {
  if (!isValidFirestoreId(uid)) {
    throw new Error('Invalid user ID.');
  }

  const fallbackSchedule = createInitialCardSchedule(timezone);
  const fallbackNextIso = fallbackSchedule.nextReviewAt.toISOString();

  try {
    await ensureFreshSessionToken(uid);
    const specialQuery = query(
      collectionGroup(db, 'cards'),
      where('ownerId', '==', uid),
      where('cardType', 'in', ['series', 'yesno', 'fillin', 'multi']),
      limit(500)
    );
    const snap = await getDocs(specialQuery);
    const entries: SpecialFlashcardEntry[] = [];

    for (const cardDoc of snap.docs) {
      const data = cardDoc.data();
      const card = hydrateFlashcardDoc(cardDoc, fallbackNextIso);
      const deckId =
        typeof data.deckId === 'string' && data.deckId
          ? data.deckId
          : cardDoc.ref.parent.parent?.id ?? '';
      const folderId =
        typeof data.folderId === 'string' && data.folderId
          ? data.folderId
          : cardDoc.ref.parent.parent?.parent?.parent?.id ?? '';
      const resolvedType =
        card.cardType === 'series' && Array.isArray(card.seriesItems) && card.seriesItems.length >= 2
          ? 'series'
          : card.cardType === 'multi' || parseMultiQuestion(card.question).hasMultiToken
            ? 'multi'
            : card.cardType === 'fillin' || parseFillinQuestion(card.question).isFillin
              ? 'fillin'
              : card.cardType === 'yesno' || parseYesNoQuestion(card.question).isYesNo
                ? 'yesno'
                : null;

      if (!resolvedType || !folderId || !deckId) continue;

      entries.push({
        card,
        folderId,
        deckId,
        cardType: resolvedType,
      });
    }

    return entries.sort((a, b) => a.card.createdAt.localeCompare(b.card.createdAt));
  } catch (error) {
    if (isFailedPreconditionIndexError(error)) {
      const indexUrl = extractFirestoreIndexUrl(error);
      throw new MissingFirestoreIndexError(
        'A Firestore composite index is required to query special flashcards across all decks.',
        indexUrl
      );
    }
    handleScopedFirestoreError(uid, error, OperationType.LIST, 'cards');
  }
}

export async function scanSpecialCardsFromFolders(
  uid: string,
  folders: Folder[],
  timezone: string = detectUserTimezone()
): Promise<SpecialFlashcardEntry[]> {
  await ensureFreshSessionToken(uid);
  const results: SpecialFlashcardEntry[] = [];
  for (const folder of folders) {
    for (const deck of folder.decks) {
      const cards = deck.cardsLoaded
        ? deck.cards
        : await loadDeckCards(uid, folder.id, deck.id, timezone);
      for (const card of cards) {
        const isSeries =
          card.cardType === 'series' &&
          Array.isArray(card.seriesItems) &&
          card.seriesItems.length >= 2;
        const isMulti =
          !isSeries && (card.cardType === 'multi' || parseMultiQuestion(card.question).hasMultiToken);
        const isFillin =
          !isSeries &&
          !isMulti &&
          (card.cardType === 'fillin' || parseFillinQuestion(card.question).isFillin);
        const isYesNo =
          !isSeries &&
          !isMulti &&
          !isFillin &&
          (card.cardType === 'yesno' || parseYesNoQuestion(card.question).isYesNo);
        if (isSeries) {
          results.push({ card, folderId: folder.id, deckId: deck.id, cardType: 'series' });
        } else if (isMulti) {
          results.push({ card, folderId: folder.id, deckId: deck.id, cardType: 'multi' });
        } else if (isFillin) {
          results.push({ card, folderId: folder.id, deckId: deck.id, cardType: 'fillin' });
        } else if (isYesNo) {
          results.push({ card, folderId: folder.id, deckId: deck.id, cardType: 'yesno' });
        }
      }
    }
  }
  return results.sort((a, b) => a.card.createdAt.localeCompare(b.card.createdAt));
}

export async function createFolderDoc(
  uid: string,
  input: {
    name: string;
    description?: string;
    iconType?: FolderIconType;
    iconValue?: string;
  },
  timezone: string = detectUserTimezone()
): Promise<Folder> {
  const { name, description, iconType, iconValue } = sanitizeFolderInput({
    name: input.name,
    description: input.description,
    iconType: input.iconType ?? DEFAULT_FOLDER_ICON.iconType,
    iconValue: input.iconValue ?? DEFAULT_FOLDER_ICON.iconValue,
  });
  const folderId = createId('folder');
  const folderPath = `users/${uid}/folders/${folderId}`;
  const initialStats: FolderSummaryStats = {
    deckCount: 0,
    cardCount: 0,
    dueCount: 0,
    againCount: 0,
    hardCount: 0,
    goodCount: 0,
    easyCount: 0,
    summaryDateKey: getTodayDateKey(timezone),
  };
  try {
    await setDoc(doc(db, folderPath), {
      ownerId: uid,
      name,
      description,
      iconType,
      iconValue,
      stats: initialStats,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, folderPath);
  }

  return {
    id: folderId,
    name,
    description,
    iconType,
    iconValue,
    summary: initialStats,
    decks: [],
    createdAt: new Date().toISOString(),
  };
}

export async function updateFolderStatsDoc(
  uid: string,
  folderId: string,
  stats: FolderSummaryStats
): Promise<void> {
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(folderId)) {
    return;
  }
  const cleanStats: FolderSummaryStats = {
    deckCount: Math.max(0, Math.round(stats.deckCount)),
    cardCount: Math.max(0, Math.round(stats.cardCount)),
    dueCount: Math.max(0, Math.round(stats.dueCount)),
    againCount: Math.max(0, Math.round(stats.againCount)),
    hardCount: Math.max(0, Math.round(stats.hardCount)),
    goodCount: Math.max(0, Math.round(stats.goodCount)),
    easyCount: Math.max(0, Math.round(stats.easyCount)),
    summaryDateKey: /^\d{4}-\d{2}-\d{2}$/.test(stats.summaryDateKey)
      ? stats.summaryDateKey
      : getTodayDateKey(detectUserTimezone()),
  };
  const folderPath = `users/${uid}/folders/${folderId}`;
  try {
    assertActiveSession(uid);
    await updateDoc(doc(db, folderPath), {
      stats: cleanStats,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleScopedFirestoreError(uid, error, OperationType.UPDATE, folderPath);
  }
}

export async function updateFolderDoc(
  uid: string,
  folderId: string,
  input: {
    name: string;
    description?: string;
    iconType?: FolderIconType;
    iconValue?: string;
  }
): Promise<{ name: string; description: string; iconType: FolderIconType; iconValue: string }> {
  const { name, description, iconType, iconValue } = sanitizeFolderInput(input);
  const folderPath = `users/${uid}/folders/${folderId}`;
  try {
    await updateDoc(doc(db, folderPath), {
      name,
      description,
      iconType,
      iconValue,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, folderPath);
  }
  return { name, description, iconType, iconValue };
}

export async function deleteFolderCascade(uid: string, folder: Folder): Promise<void> {
  const folderPath = `users/${uid}/folders/${folder.id}`;
  const refsToDelete: DocumentReference[] = [];

  for (const deck of folder.decks) {
    assertActiveSession(uid);
    const cardsPath = `${folderPath}/decks/${deck.id}/cards`;
    try {
      const cardsSnap = await getDocs(
        query(collection(db, cardsPath), where('ownerId', '==', uid), limit(500))
      );
      for (const cardDoc of cardsSnap.docs) {
        refsToDelete.push(cardDoc.ref);
      }
    } catch (error) {
      handleScopedFirestoreError(uid, error, OperationType.LIST, cardsPath);
    }
    refsToDelete.push(doc(db, `${folderPath}/decks/${deck.id}`));
  }

  refsToDelete.push(doc(db, folderPath));
  await deleteRefsInBatches(refsToDelete, folderPath);
}

export async function updateFolderShelfCountDoc(
  uid: string,
  folderId: string,
  shelfCount: number
): Promise<number> {
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(folderId)) {
    throw new Error('Invalid folder ID.');
  }
  const safeCount = sanitizeShelfCount(shelfCount);
  const folderPath = `users/${uid}/folders/${folderId}`;
  try {
    assertActiveSession(uid);
    await updateDoc(doc(db, folderPath), {
      shelfCount: safeCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleScopedFirestoreError(uid, error, OperationType.UPDATE, folderPath);
  }
  return safeCount;
}

export async function createDeckDoc(
  uid: string,
  folderId: string,
  input: {
    name: string;
    description?: string;
    color?: string;
    bookHeight?: number;
    titleFont?: DeckTitleFont;
    titleStyle?: DeckTitleStyle;
    coverImage?: string | null;
    shelfIndex?: number;
    position?: number;
  }
): Promise<Deck> {
  const { name, description } = sanitizeDeckInput(input);
  const color = sanitizeDeckColor(input.color);
  const bookHeight = sanitizeDeckBookHeight(input.bookHeight);
  const titleFont = sanitizeDeckTitleFont(input.titleFont);
  const titleStyle = sanitizeDeckTitleStyle(input.titleStyle);
  const coverImage = sanitizeDeckCoverImage(input.coverImage);
  const placement = sanitizeDeckPlacement({
    shelfIndex: input.shelfIndex,
    position: input.position,
  });
  const deckId = createId('deck');
  const deckPath = `users/${uid}/folders/${folderId}/decks/${deckId}`;
  const payload: Record<string, unknown> = {
    ownerId: uid,
    folderId,
    name,
    description,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (color !== undefined) payload.color = color;
  if (bookHeight !== undefined) payload.bookHeight = bookHeight;
  if (titleFont !== undefined) payload.titleFont = titleFont;
  if (titleStyle !== undefined) payload.titleStyle = titleStyle;
  if (coverImage !== undefined) payload.coverImage = coverImage;
  if (placement.shelfIndex !== undefined) payload.shelfIndex = placement.shelfIndex;
  if (placement.position !== undefined) payload.position = placement.position;

  try {
    await setDoc(doc(db, deckPath), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, deckPath);
  }

  const nowIso = new Date().toISOString();
  return {
    id: deckId,
    name,
    description,
    cards: [],
    cardCount: 0,
    cardsLoaded: true,
    ...(color !== undefined ? { color } : {}),
    ...(bookHeight !== undefined ? { bookHeight } : {}),
    ...(titleFont !== undefined ? { titleFont } : {}),
    ...(titleStyle !== undefined ? { titleStyle } : {}),
    ...(coverImage !== undefined ? { coverImage } : {}),
    ...(placement.shelfIndex !== undefined ? { shelfIndex: placement.shelfIndex } : {}),
    ...(placement.position !== undefined ? { position: placement.position } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function updateDeckDoc(
  uid: string,
  folderId: string,
  deckId: string,
  input: {
    name: string;
    description?: string;
    color?: string;
    bookHeight?: number;
    titleFont?: DeckTitleFont;
    titleStyle?: DeckTitleStyle;
    coverImage?: string | null;
  }
): Promise<{
  name: string;
  description: string;
  color?: string;
  bookHeight?: number;
  titleFont?: DeckTitleFont;
  titleStyle?: DeckTitleStyle;
  coverImage?: string | null;
  updatedAt: string;
}> {
  const { name, description } = sanitizeDeckInput(input);
  const color = sanitizeDeckColor(input.color);
  const bookHeight = sanitizeDeckBookHeight(input.bookHeight);
  const titleFont = sanitizeDeckTitleFont(input.titleFont);
  const titleStyle = sanitizeDeckTitleStyle(input.titleStyle);
  const coverImage = sanitizeDeckCoverImage(input.coverImage);
  const deckPath = `users/${uid}/folders/${folderId}/decks/${deckId}`;
  const patch: Record<string, unknown> = {
    name,
    description,
    updatedAt: serverTimestamp(),
  };
  if (color !== undefined) patch.color = color;
  if (bookHeight !== undefined) patch.bookHeight = bookHeight;
  if (titleFont !== undefined) patch.titleFont = titleFont;
  if (titleStyle !== undefined) patch.titleStyle = titleStyle;
  if (coverImage !== undefined) patch.coverImage = coverImage;

  try {
    await updateDoc(doc(db, deckPath), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, deckPath);
  }
  return {
    name,
    description,
    ...(color !== undefined ? { color } : {}),
    ...(bookHeight !== undefined ? { bookHeight } : {}),
    ...(titleFont !== undefined ? { titleFont } : {}),
    ...(titleStyle !== undefined ? { titleStyle } : {}),
    ...(coverImage !== undefined ? { coverImage } : {}),
    updatedAt: new Date().toISOString(),
  };
}

export async function updateAllDecksTitleStyleBatchDoc(
  uid: string,
  folderId: string,
  deckIds: string[],
  titleFont: DeckTitleFont,
  titleStyle: DeckTitleStyle
): Promise<{ titleFont: DeckTitleFont; titleStyle: DeckTitleStyle; updatedAt: string }> {
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(folderId)) {
    throw new Error('Invalid folder ID.');
  }
  const safeFont = sanitizeDeckTitleFont(titleFont) ?? 'Inter';
  const safeStyle = sanitizeDeckTitleStyle(titleStyle);
  if (!safeStyle) {
    throw new Error('Invalid title style.');
  }
  assertActiveSession(uid);
  const decksBasePath = `users/${uid}/folders/${folderId}/decks`;
  const validIds = deckIds.filter((id) => isValidFirestoreId(id));
  for (let i = 0; i < validIds.length; i += MAX_BATCH_OPS) {
    const chunk = validIds.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const id of chunk) {
      batch.update(doc(db, `${decksBasePath}/${id}`), {
        titleFont: safeFont,
        titleStyle: safeStyle,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleScopedFirestoreError(uid, error, OperationType.UPDATE, decksBasePath);
    }
  }
  return {
    titleFont: safeFont,
    titleStyle: safeStyle,
    updatedAt: new Date().toISOString(),
  };
}

export async function updateDeckCoverDoc(
  uid: string,
  folderId: string,
  deckId: string,
  coverImage: string | null
): Promise<{ coverImage: string | null; updatedAt: string }> {
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(folderId) || !isValidFirestoreId(deckId)) {
    throw new Error('Invalid deck ID.');
  }
  const safeCover = sanitizeDeckCoverImage(coverImage) ?? null;
  const deckPath = `users/${uid}/folders/${folderId}/decks/${deckId}`;
  try {
    assertActiveSession(uid);
    await updateDoc(doc(db, deckPath), {
      coverImage: safeCover,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleScopedFirestoreError(uid, error, OperationType.UPDATE, deckPath);
  }
  return {
    coverImage: safeCover,
    updatedAt: new Date().toISOString(),
  };
}

export async function reorderDecksBatchDoc(
  uid: string,
  folderId: string,
  updates: Array<{ deckId: string; shelfIndex: number; position: number }>
): Promise<void> {
  if (updates.length === 0) return;
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(folderId)) {
    throw new Error('Invalid folder ID.');
  }
  assertActiveSession(uid);
  const decksBasePath = `users/${uid}/folders/${folderId}/decks`;
  for (let i = 0; i < updates.length; i += MAX_BATCH_OPS) {
    const chunk = updates.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const item of chunk) {
      if (!isValidFirestoreId(item.deckId)) continue;
      const safe = sanitizeDeckPlacement({
        shelfIndex: item.shelfIndex,
        position: item.position,
      });
      if (safe.shelfIndex === undefined || safe.position === undefined) continue;
      batch.update(doc(db, `${decksBasePath}/${item.deckId}`), {
        shelfIndex: safe.shelfIndex,
        position: safe.position,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleScopedFirestoreError(uid, error, OperationType.UPDATE, decksBasePath);
    }
  }
}

export async function deleteDeckCascade(
  uid: string,
  folderId: string,
  deckId: string
): Promise<void> {
  const deckPath = `users/${uid}/folders/${folderId}/decks/${deckId}`;
  const cardsPath = `${deckPath}/cards`;
  const refsToDelete: DocumentReference[] = [];

  try {
    assertActiveSession(uid);
    const cardsSnap = await getDocs(
      query(collection(db, cardsPath), where('ownerId', '==', uid), limit(500))
    );
    for (const cardDoc of cardsSnap.docs) {
      refsToDelete.push(cardDoc.ref);
    }
  } catch (error) {
    handleScopedFirestoreError(uid, error, OperationType.LIST, cardsPath);
  }

  refsToDelete.push(doc(db, deckPath));
  await deleteRefsInBatches(refsToDelete, deckPath);
}

function resolvePersistedCardType(
  question: string,
  requestedType?: CardType
): CardType {
  if (requestedType === 'series') return 'series';
  if (requestedType === 'multi' || parseMultiQuestion(question).hasMultiToken) return 'multi';
  if (requestedType === 'fillin' || parseFillinQuestion(question).isFillin) return 'fillin';
  if (requestedType === 'yesno' || parseYesNoQuestion(question).isYesNo) return 'yesno';
  return 'standard';
}

export async function createCardDoc(
  uid: string,
  folderId: string,
  deckId: string,
  input: { question: string; answer: string; cardType?: CardType; seriesItems?: string[] },
  timezone: string = detectUserTimezone()
): Promise<Flashcard> {
  const effectiveType = resolvePersistedCardType(input.question, input.cardType);
  const { question, answer, cardType, seriesItems } = sanitizeCardInput({
    ...input,
    cardType: effectiveType,
  });
  const cardId = createId('card');
  const cardPath = `users/${uid}/folders/${folderId}/decks/${deckId}/cards/${cardId}`;
  const initialSchedule = createInitialCardSchedule(timezone);
  const nextReviewTimestamp = Timestamp.fromDate(initialSchedule.nextReviewAt);

  try {
    await setDoc(doc(db, cardPath), {
      ownerId: uid,
      folderId,
      deckId,
      question,
      answer,
      cardType,
      seriesItems,
      nextReviewAt: nextReviewTimestamp,
      intervalDays: initialSchedule.intervalDays,
      lastReviewedAt: null,
      lastRating: null,
      reviewCount: 0,
      lapseCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, cardPath);
  }

  return {
    id: cardId,
    question,
    answer,
    cardType,
    seriesItems,
    createdAt: new Date().toISOString(),
    nextReviewAt: initialSchedule.nextReviewAt.toISOString(),
    intervalDays: 0,
    lastReviewedAt: null,
    lastRating: null,
    reviewCount: 0,
    lapseCount: 0,
  };
}

export async function createCardsBatch(
  uid: string,
  folderId: string,
  deckId: string,
  inputs: { question: string; answer: string; cardType?: CardType; seriesItems?: string[] }[],
  timezone: string = detectUserTimezone()
): Promise<Flashcard[]> {
  if (inputs.length === 0) return [];

  const sanitized = inputs.map((item) =>
    sanitizeCardInput({
      ...item,
      cardType: resolvePersistedCardType(item.question, item.cardType),
    })
  );
  const createdAt = new Date().toISOString();
  const initialSchedule = createInitialCardSchedule(timezone);
  const nextReviewTimestamp = Timestamp.fromDate(initialSchedule.nextReviewAt);
  const nextReviewIso = initialSchedule.nextReviewAt.toISOString();
  const createdCards: Flashcard[] = [];
  const cardsBasePath = `users/${uid}/folders/${folderId}/decks/${deckId}/cards`;

  for (let i = 0; i < sanitized.length; i += MAX_BATCH_OPS) {
    const chunk = sanitized.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const item of chunk) {
      const cardId = createId('card');
      const cardRef = doc(db, `${cardsBasePath}/${cardId}`);
      batch.set(cardRef, {
        ownerId: uid,
        folderId,
        deckId,
        question: item.question,
        answer: item.answer,
        cardType: item.cardType,
        seriesItems: item.seriesItems,
        nextReviewAt: nextReviewTimestamp,
        intervalDays: initialSchedule.intervalDays,
        lastReviewedAt: null,
        lastRating: null,
        reviewCount: 0,
        lapseCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdCards.push({
        id: cardId,
        question: item.question,
        answer: item.answer,
        cardType: item.cardType,
        seriesItems: item.seriesItems,
        createdAt,
        nextReviewAt: nextReviewIso,
        intervalDays: 0,
        lastReviewedAt: null,
        lastRating: null,
        reviewCount: 0,
        lapseCount: 0,
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, cardsBasePath);
    }
  }

  return createdCards;
}

export async function updateCardDoc(
  uid: string,
  folderId: string,
  deckId: string,
  cardId: string,
  input: { question: string; answer: string; cardType?: CardType; seriesItems?: string[] }
): Promise<{ question: string; answer: string; cardType: CardType; seriesItems: string[] }> {
  const effectiveType = resolvePersistedCardType(input.question, input.cardType);
  const { question, answer, cardType, seriesItems } = sanitizeCardInput({
    ...input,
    cardType: effectiveType,
  });
  const cardPath = `users/${uid}/folders/${folderId}/decks/${deckId}/cards/${cardId}`;
  try {
    await updateDoc(doc(db, cardPath), {
      question,
      answer,
      cardType,
      seriesItems,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, cardPath);
  }
  return { question, answer, cardType, seriesItems };
}

export async function reviewCardAtomic(
  uid: string,
  folderId: string,
  deckId: string,
  cardId: string,
  rating: ReviewRating,
  timezone: string,
  intervals: ReviewIntervals = DEFAULT_REVIEW_INTERVALS
): Promise<CardScheduleIso & { updatedAt: string }> {
  const safeZone = normalizeTimezone(timezone);
  const safeIntervals = normalizeReviewIntervals(intervals);
  const cardPath = `users/${uid}/folders/${folderId}/decks/${deckId}/cards/${cardId}`;
  const cardRef = doc(db, cardPath);
  const now = new Date();
  let updatedSchedule: CardScheduleIso | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(cardRef);
      if (!snap.exists()) {
        throw new Error('This flashcard no longer exists.');
      }

      const data = snap.data();
      const next = computeNextSchedule(
        {
          intervalDays: typeof data.intervalDays === 'number' ? data.intervalDays : 0,
          reviewCount: typeof data.reviewCount === 'number' ? data.reviewCount : 0,
          lapseCount: typeof data.lapseCount === 'number' ? data.lapseCount : 0,
        },
        rating,
        safeZone,
        now,
        safeIntervals
      );

      tx.update(cardRef, {
        nextReviewAt: Timestamp.fromDate(next.nextReviewAt),
        intervalDays: next.intervalDays,
        lastReviewedAt: serverTimestamp(),
        lastRating: next.lastRating,
        reviewCount: next.reviewCount,
        lapseCount: next.lapseCount,
        updatedAt: serverTimestamp(),
      });

      updatedSchedule = {
        nextReviewAt: next.nextReviewAt.toISOString(),
        intervalDays: next.intervalDays,
        lastReviewedAt: now.toISOString(),
        lastRating: next.lastRating,
        reviewCount: next.reviewCount,
        lapseCount: next.lapseCount,
      };
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'This flashcard no longer exists.') {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, cardPath);
  }

  return {
    ...(updatedSchedule as unknown as CardScheduleIso),
    updatedAt: now.toISOString(),
  };
}

export async function deleteCardDoc(
  uid: string,
  folderId: string,
  deckId: string,
  cardId: string
): Promise<void> {
  const cardPath = `users/${uid}/folders/${folderId}/decks/${deckId}/cards/${cardId}`;
  try {
    await deleteDoc(doc(db, cardPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, cardPath);
  }
}
