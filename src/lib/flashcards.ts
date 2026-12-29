import type { ReviewRating } from './srs';

export type CardType = 'standard' | 'yesno' | 'series' | 'fillin' | 'multi';

export interface Flashcard {
  id: string;
  question: string;
  answer: string;
  cardType?: CardType;
  seriesItems?: string[];
  createdAt: string;
  nextReviewAt?: string;
  intervalDays?: number;
  lastReviewedAt?: string | null;
  lastRating?: ReviewRating | null;
  reviewCount?: number;
  lapseCount?: number;
}

export type DeckTitleFont =
  | 'Inter'
  | 'Playfair Display'
  | 'Cinzel'
  | 'Lora'
  | 'Bebas Neue'
  | 'Caveat';

export type DeckTitlePosition = 'top' | 'center' | 'bottom';

export interface DeckTitleStyle {
  bgColor: string;
  transparency: number;
  textColor: string;
  fontSize: number;
  position: DeckTitlePosition;
}

export interface Deck {
  id: string;
  name: string;
  description: string;
  cards: Flashcard[];
  cardCount?: number;
  cardsLoaded?: boolean;
  color?: string;
  bookHeight?: number;
  titleFont?: DeckTitleFont;
  titleStyle?: DeckTitleStyle;
  coverImage?: string | null;
  shelfIndex?: number;
  position?: number;
  createdAt: string;
  updatedAt?: string;
}

export type FolderIconType = 'material' | 'emoji' | 'ascii';

export interface FolderIcon {
  iconType: FolderIconType;
  iconValue: string;
}

export const DEFAULT_FOLDER_ICON: FolderIcon = {
  iconType: 'material',
  iconValue: 'folder',
};

export interface FolderSummaryStats {
  deckCount: number;
  cardCount: number;
  dueCount: number;
  againCount: number;
  hardCount: number;
  goodCount: number;
  easyCount: number;
  summaryDateKey: string;
}

export interface Folder {
  id: string;
  name: string;
  description: string;
  iconType?: FolderIconType;
  iconValue?: string;
  summary?: FolderSummaryStats;
  shelfCount?: number;
  decks: Deck[];
  createdAt: string;
}

export interface LibraryState {
  folders: Folder[];
}

export type ViewRoute =
  | { view: 'home' }
  | { view: 'folder'; folderId: string }
  | { view: 'deck'; folderId: string; deckId: string };

export interface ResolvedRoute {
  view: 'home' | 'folder' | 'deck';
  folder: Folder | null;
  deck: Deck | null;
}

export interface FolderInput {
  name: string;
  description?: string;
  iconType?: FolderIconType;
  iconValue?: string;
}

export interface DeckInput {
  name: string;
  description?: string;
  color?: string;
  bookHeight?: number;
  titleFont?: DeckTitleFont;
  coverImage?: string | null;
  shelfIndex?: number;
  position?: number;
}

export interface FlashcardInput {
  question: string;
  answer: string;
  cardType?: CardType;
  seriesItems?: string[];
}

export function createId(prefix: string): string {
  const randomPart =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${randomPart}`;
}

export function validateRequiredText(value: string, fieldLabel: string): string | null {
  if (value.trim().length === 0) {
    return `${fieldLabel} is required.`;
  }
  return null;
}

export function formatCount(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function formatRelativeDate(isoDate?: string, nowMs: number = Date.now()): string {
  if (!isoDate) return 'Recently';
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return 'Recently';

  const diffSec = Math.floor((nowMs - parsed) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
  }).format(new Date(parsed));
}

export function getDeckCardCount(deck: Deck): number {
  if (deck.cardsLoaded === false && typeof deck.cardCount === 'number') {
    return deck.cardCount;
  }
  return deck.cards.length;
}

export function getFolderStats(folder: Folder): { deckCount: number; cardCount: number } {
  const deckCount = folder.decks.length;
  const cardCount = folder.decks.reduce((sum, deck) => sum + getDeckCardCount(deck), 0);
  return { deckCount, cardCount };
}

export function getLibraryStats(state: LibraryState): {
  folderCount: number;
  deckCount: number;
  cardCount: number;
} {
  let deckCount = 0;
  let cardCount = 0;
  for (const folder of state.folders) {
    const stats = getFolderStats(folder);
    deckCount += stats.deckCount;
    cardCount += stats.cardCount;
  }
  return {
    folderCount: state.folders.length,
    deckCount,
    cardCount,
  };
}

export function resolveRoute(state: LibraryState, route: ViewRoute): ResolvedRoute {
  if (route.view === 'home') {
    return { view: 'home', folder: null, deck: null };
  }

  const folder = state.folders.find((f) => f.id === route.folderId) ?? null;
  if (!folder) {
    return { view: 'home', folder: null, deck: null };
  }

  if (route.view === 'folder') {
    return { view: 'folder', folder, deck: null };
  }

  const deck = folder.decks.find((d) => d.id === route.deckId) ?? null;
  if (!deck) {
    return { view: 'folder', folder, deck: null };
  }

  return { view: 'deck', folder, deck };
}

export function createFolder(
  state: LibraryState,
  input: FolderInput,
  idOverride?: string,
  createdAtOverride?: string
): { state: LibraryState; folder: Folder } {
  const name = input.name.trim();
  const description = (input.description ?? '').trim();
  if (!name) {
    throw new Error('Folder name is required.');
  }

  const folder: Folder = {
    id: idOverride ?? createId('folder'),
    name,
    description,
    decks: [],
    createdAt: createdAtOverride ?? new Date().toISOString(),
  };

  return {
    state: {
      ...state,
      folders: [...state.folders, folder],
    },
    folder,
  };
}

export function updateFolder(
  state: LibraryState,
  folderId: string,
  input: FolderInput
): LibraryState {
  const name = input.name.trim();
  const description = (input.description ?? '').trim();
  if (!name) {
    throw new Error('Folder name is required.');
  }

  return {
    ...state,
    folders: state.folders.map((folder) =>
      folder.id === folderId ? { ...folder, name, description } : folder
    ),
  };
}

export function deleteFolder(state: LibraryState, folderId: string): LibraryState {
  return {
    ...state,
    folders: state.folders.filter((folder) => folder.id !== folderId),
  };
}

export function createDeck(
  state: LibraryState,
  folderId: string,
  input: DeckInput,
  idOverride?: string,
  createdAtOverride?: string
): { state: LibraryState; deck: Deck } {
  const name = input.name.trim();
  const description = (input.description ?? '').trim();
  if (!name) {
    throw new Error('Deck name is required.');
  }

  const targetFolder = state.folders.find((f) => f.id === folderId);
  if (!targetFolder) {
    throw new Error('Target folder not found.');
  }

  const deck: Deck = {
    id: idOverride ?? createId('deck'),
    name,
    description,
    cards: [],
    createdAt: createdAtOverride ?? new Date().toISOString(),
  };

  return {
    state: {
      ...state,
      folders: state.folders.map((folder) =>
        folder.id === folderId ? { ...folder, decks: [...folder.decks, deck] } : folder
      ),
    },
    deck,
  };
}

export function updateDeck(
  state: LibraryState,
  folderId: string,
  deckId: string,
  input: DeckInput
): LibraryState {
  const name = input.name.trim();
  const description = (input.description ?? '').trim();
  if (!name) {
    throw new Error('Deck name is required.');
  }

  return {
    ...state,
    folders: state.folders.map((folder) =>
      folder.id !== folderId
        ? folder
        : {
            ...folder,
            decks: folder.decks.map((deck) =>
              deck.id === deckId ? { ...deck, name, description } : deck
            ),
          }
    ),
  };
}

export function deleteDeck(state: LibraryState, folderId: string, deckId: string): LibraryState {
  return {
    ...state,
    folders: state.folders.map((folder) =>
      folder.id !== folderId
        ? folder
        : {
            ...folder,
            decks: folder.decks.filter((deck) => deck.id !== deckId),
          }
    ),
  };
}

export function addFlashcard(
  state: LibraryState,
  folderId: string,
  deckId: string,
  input: FlashcardInput,
  idOverride?: string,
  createdAtOverride?: string
): { state: LibraryState; card: Flashcard } {
  const cardType: CardType = input.cardType ?? 'standard';
  const question = input.question.trim();
  const answer = input.answer.trim();
  const seriesItems =
    cardType === 'series'
      ? (input.seriesItems ?? []).map((item) => item.trim()).filter(Boolean)
      : [];

  if (cardType === 'series') {
    if (seriesItems.length < 2) {
      throw new Error('At least 2 series items are required.');
    }
  } else if (cardType === 'fillin' || cardType === 'multi') {
    if (!question) {
      throw new Error('Question is required.');
    }
  } else {
    if (!question) {
      throw new Error('Question is required.');
    }
    if (!answer) {
      throw new Error('Answer is required.');
    }
  }

  const targetFolder = state.folders.find((f) => f.id === folderId);
  if (!targetFolder) {
    throw new Error('Target folder not found.');
  }
  const targetDeck = targetFolder.decks.find((d) => d.id === deckId);
  if (!targetDeck) {
    throw new Error('Target deck not found.');
  }

  const card: Flashcard = {
    id: idOverride ?? createId('card'),
    question,
    answer,
    cardType,
    seriesItems,
    createdAt: createdAtOverride ?? new Date().toISOString(),
  };

  return {
    state: {
      ...state,
      folders: state.folders.map((folder) =>
        folder.id !== folderId
          ? folder
          : {
              ...folder,
              decks: folder.decks.map((deck) =>
                deck.id === deckId ? { ...deck, cards: [...deck.cards, card] } : deck
              ),
            }
      ),
    },
    card,
  };
}

export function updateFlashcard(
  state: LibraryState,
  folderId: string,
  deckId: string,
  cardId: string,
  input: FlashcardInput
): LibraryState {
  const cardType: CardType = input.cardType ?? 'standard';
  const question = input.question.trim();
  const answer = input.answer.trim();
  const seriesItems =
    cardType === 'series'
      ? (input.seriesItems ?? []).map((item) => item.trim()).filter(Boolean)
      : [];

  if (cardType === 'series') {
    if (seriesItems.length < 2) {
      throw new Error('At least 2 series items are required.');
    }
  } else if (cardType === 'fillin' || cardType === 'multi') {
    if (!question) {
      throw new Error('Question is required.');
    }
  } else {
    if (!question) {
      throw new Error('Question is required.');
    }
    if (!answer) {
      throw new Error('Answer is required.');
    }
  }

  return {
    ...state,
    folders: state.folders.map((folder) =>
      folder.id !== folderId
        ? folder
        : {
            ...folder,
            decks: folder.decks.map((deck) =>
              deck.id !== deckId
                ? deck
                : {
                    ...deck,
                    cards: deck.cards.map((card) =>
                      card.id === cardId
                        ? { ...card, question, answer, cardType, seriesItems }
                        : card
                    ),
                  }
            ),
          }
    ),
  };
}

export function deleteFlashcard(
  state: LibraryState,
  folderId: string,
  deckId: string,
  cardId: string
): LibraryState {
  return {
    ...state,
    folders: state.folders.map((folder) =>
      folder.id !== folderId
        ? folder
        : {
            ...folder,
            decks: folder.decks.map((deck) =>
              deck.id !== deckId
                ? deck
                : {
                    ...deck,
                    cards: deck.cards.filter((card) => card.id !== cardId),
                  }
            ),
          }
    ),
  };
}

export function shuffleIndices(length: number, rng: () => number = Math.random): number[] {
  const result = Array.from({ length }, (_, index) => index);
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export const INITIAL_LIBRARY_STATE: LibraryState = {
  folders: [
    {
      id: 'folder-spanish',
      name: 'Spanish Essentials',
      description: 'Core vocabulary and phrases for everyday conversation and travel.',
      createdAt: '2026-12-01T09:00:00.000Z',
      decks: [
        {
          id: 'deck-travel',
          name: 'Travel Phrases',
          description: 'Getting around airports, trains, cafés, and hotels.',
          createdAt: '2026-12-02T10:30:00.000Z',
          cards: [
            {
              id: 'card-tr-1',
              question: '¿Dónde está la estación de tren?',
              answer: 'Where is the train station?',
              createdAt: '2026-12-02T10:31:00.000Z',
            },
            {
              id: 'card-tr-2',
              question: 'La cuenta, por favor.',
              answer: 'The check (bill), please.',
              createdAt: '2026-12-02T10:32:00.000Z',
            },
            {
              id: 'card-tr-3',
              question: '¿Cuánto cuesta un boleto de ida?',
              answer: 'How much does a one-way ticket cost?',
              createdAt: '2026-12-02T10:33:00.000Z',
            },
            {
              id: 'card-tr-4',
              question: '¿Me puede ayudar con mi equipaje?',
              answer: 'Can you help me with my luggage?',
              createdAt: '2026-12-02T10:34:00.000Z',
            },
          ],
        },
        {
          id: 'deck-verbs',
          name: 'Everyday Verbs',
          description: 'High-frequency infinitives and their English meanings.',
          createdAt: '2026-12-03T11:00:00.000Z',
          cards: [
            {
              id: 'card-vb-1',
              question: 'Aprender',
              answer: 'To learn',
              createdAt: '2026-12-03T11:01:00.000Z',
            },
            {
              id: 'card-vb-2',
              question: 'Escuchar',
              answer: 'To listen',
              createdAt: '2026-12-03T11:02:00.000Z',
            },
            {
              id: 'card-vb-3',
              question: 'Escribir',
              answer: 'To write',
              createdAt: '2026-12-03T11:03:00.000Z',
            },
          ],
        },
      ],
    },
    {
      id: 'folder-biology',
      name: 'Cell Biology',
      description: 'Foundational cell structure, transport, and energy pathways.',
      createdAt: '2026-12-05T14:00:00.000Z',
      decks: [
        {
          id: 'deck-organelles',
          name: 'Organelles',
          description: 'Primary eukaryotic cell structures and their functions.',
          createdAt: '2026-12-05T14:15:00.000Z',
          cards: [
            {
              id: 'card-org-1',
              question: 'What is the primary role of the mitochondria?',
              answer: 'Generating ATP through aerobic cellular respiration.',
              createdAt: '2026-12-05T14:16:00.000Z',
            },
            {
              id: 'card-org-2',
              question: 'How does the Golgi apparatus process proteins?',
              answer: 'It modifies, sorts, and packages proteins into vesicles for secretion or delivery.',
              createdAt: '2026-12-05T14:17:00.000Z',
            },
            {
              id: 'card-org-3',
              question: 'What distinguishes rough ER from smooth ER?',
              answer: 'Rough ER is studded with ribosomes for protein synthesis; smooth ER synthesizes lipids and detoxifies compounds.',
              createdAt: '2026-12-05T14:18:00.000Z',
            },
            {
              id: 'card-org-4',
              question: 'What is the function of lysosomes?',
              answer: 'Breaking down worn-out organelles, cellular debris, and macromolecules with hydrolytic enzymes.',
              createdAt: '2026-12-05T14:19:00.000Z',
            },
          ],
        },
        {
          id: 'deck-respiration',
          name: 'Cellular Respiration',
          description: 'Stages and outputs from glycolysis to oxidative phosphorylation.',
          createdAt: '2026-12-06T09:20:00.000Z',
          cards: [
            {
              id: 'card-resp-1',
              question: 'Where does glycolysis take place in the cell?',
              answer: 'In the cytoplasm (cytosol). It does not require oxygen.',
              createdAt: '2026-12-06T09:21:00.000Z',
            },
            {
              id: 'card-resp-2',
              question: 'What is the final electron acceptor in the electron transport chain?',
              answer: 'Molecular oxygen (O₂), which combines with electrons and protons to form water.',
              createdAt: '2026-12-06T09:22:00.000Z',
            },
            {
              id: 'card-resp-3',
              question: 'How many net ATP molecules are produced per glucose in glycolysis?',
              answer: '2 net ATP (4 produced, 2 consumed) along with 2 NADH and 2 pyruvate.',
              createdAt: '2026-12-06T09:23:00.000Z',
            },
          ],
        },
      ],
    },
    {
      id: 'folder-history',
      name: 'World History',
      description: 'Key turning points, inventions, and economic shifts.',
      createdAt: '2026-12-08T16:00:00.000Z',
      decks: [
        {
          id: 'deck-industrial',
          name: 'Industrial Revolution',
          description: 'Technological innovations and social transformations from 1760 to 1840.',
          createdAt: '2026-12-08T16:10:00.000Z',
          cards: [
            {
              id: 'card-ind-1',
              question: 'Which industry led the earliest phase of the Industrial Revolution in Britain?',
              answer: 'The textile industry, transformed by inventions like the spinning jenny and power loom.',
              createdAt: '2026-12-08T16:11:00.000Z',
            },
            {
              id: 'card-ind-2',
              question: 'How did James Watt improve the Newcomen steam engine?',
              answer: 'He added a separate condenser, dramatically cutting coal consumption and expanding factory use.',
              createdAt: '2026-12-08T16:12:00.000Z',
            },
            {
              id: 'card-ind-3',
              question: 'Why did Britain have an early advantage in industrialization?',
              answer: 'Abundant coal and iron deposits, navigable waterways, stable institutions, and expanding trade networks.',
              createdAt: '2026-12-08T16:13:00.000Z',
            },
          ],
        },
      ],
    },
  ],
};
