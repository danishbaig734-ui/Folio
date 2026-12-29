import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AddFlashcardChoiceSheet } from './components/AddFlashcardChoiceSheet';
import { BottomNavBar, type NavTab } from './components/BottomNavBar';
import { CardSheet } from './components/CardSheet';
import { ConfirmSheet } from './components/ConfirmSheet';
import { DeckWallBackdrop } from './components/DeckWallBackdrop';
import { FolderBackdrop } from './components/FolderBackdrop';
import { FoldersView } from './components/FoldersView';
import { Icon } from './components/Icon';
import { LoginScreen } from './components/LoginScreen';
import { DeckCoverSheet } from './components/DeckCoverSheet';
import { DeckFormSheet } from './components/DeckFormSheet';
import { triggerRipple } from './components/Ripple';
import { SkeletonList } from './components/SkeletonList';
import { Snackbar, type SnackbarState } from './components/Snackbar';
import { TopAppBar, type OverflowMenuItem } from './components/TopAppBar';
import { auth, authPersistenceReady, ensureAuthPersistence, googleProvider } from './lib/firebase';
import {
  getNextPositionOnShelf,
  groupDecksIntoShelves,
  MAX_SHELF_COUNT,
  resolveBookAppearance,
  type DeckPlacementUpdate,
} from './lib/bookshelf';
import {
  createCardDoc,
  createCardsBatch,
  createDeckDoc,
  createFolderDoc,
  deleteCardDoc,
  deleteDeckCascade,
  deleteFolderCascade,
  isAuthSessionChangedError,
  isMissingFirestoreIndexError,
  loadDeckCards,
  loadSpecialCards,
  loadUserLibrary,
  reorderDecksBatchDoc,
  reviewCardAtomic,
  saveUserReviewIntervals,
  scanSpecialCardsFromFolders,
  syncUserProfile,
  updateAllDecksTitleStyleBatchDoc,
  updateCardDoc,
  updateDeckCoverDoc,
  updateDeckDoc,
  updateFolderDoc,
  updateFolderShelfCountDoc,
  updateFolderStatsDoc,
  type SpecialFlashcardEntry,
} from './lib/firestoreService';
import {
  areFolderSummariesEqual,
  buildFolderSummaryStats,
  computeFolderBucketsIncremental,
  getFolderAllCards,
  isFolderCardsReady,
} from './lib/folderVisuals';
import {
  clearStoredActiveFolderId,
  getStoredActiveFolderId,
  saveActiveFolderId,
} from './lib/folderSession';
import { parseFillinQuestion } from './lib/fillinCard';
import { parseMultiQuestion } from './lib/multiCard';
import {
  getStoredReviewIntervals,
  saveStoredReviewIntervals,
} from './lib/reviewIntervalsStorage';
import { resolveCardType, validateSeriesItems } from './lib/seriesCard';
import { parseYesNoQuestion } from './lib/yesNoCard';
import {
  DEFAULT_REVIEW_INTERVALS,
  detectUserTimezone,
  getDueCards,
  getTodayDateKey,
  type ReviewIntervals,
  type ReviewRating,
} from './lib/srs';
import { buildDeckStudyQueue, type DeckStudyMode } from './lib/studySession';
import { type GeneratedCardDraft } from './lib/aiBridge';
import {
  deleteDeck,
  deleteFlashcard,
  deleteFolder,
  formatCount,
  getDeckCardCount,
  getFolderStats,
  resolveRoute,
  type Deck,
  type Flashcard,
  type Folder,
  type LibraryState,
  type ViewRoute,
} from './lib/flashcards';
import { runOneTimeCardsMigration } from './lib/cardMigration';
import {
  applyThemeMode,
  getStoredThemeMode,
  resolveIsDark,
  saveThemeMode,
  type ThemeMode,
} from './lib/theme';

const AiReviewQueue = lazy(() =>
  import('./components/AiReviewQueue').then((m) => ({ default: m.AiReviewQueue }))
);
const DeckDetailView = lazy(() =>
  import('./components/DeckDetailView').then((m) => ({ default: m.DeckDetailView }))
);
const DecksView = lazy(() =>
  import('./components/DecksView').then((m) => ({ default: m.DecksView }))
);
const FolderFormSheet = lazy(() =>
  import('./components/FolderFormSheet').then((m) => ({ default: m.FolderFormSheet }))
);
const AiBridgeSheet = lazy(() =>
  import('./components/AiBridgeSheet').then((m) => ({
    default: m.AiBridgeSheet,
  }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const SpecialTabView = lazy(() =>
  import('./components/SpecialTabView').then((m) => ({ default: m.SpecialTabView }))
);
const StudyMode = lazy(() =>
  import('./components/StudyMode').then((m) => ({ default: m.StudyMode }))
);
const StudySession = lazy(() =>
  import('./components/StudySession').then((m) => ({ default: m.StudySession }))
);
const StudyTabView = lazy(() =>
  import('./components/StudyTabView').then((m) => ({ default: m.StudyTabView }))
);

type SheetState =
  | { kind: 'none' }
  | { kind: 'create-folder' }
  | { kind: 'edit-folder'; folder: Folder }
  | { kind: 'delete-folder'; folder: Folder }
  | { kind: 'create-deck'; folderId: string }
  | { kind: 'edit-deck'; folderId: string; deck: Deck }
  | { kind: 'manage-deck-cover'; folderId: string; deck: Deck }
  | { kind: 'delete-deck'; folderId: string; deck: Deck }
  | { kind: 'choose-add-card'; folderId: string; deckId: string }
  | { kind: 'generate-cards'; folderId: string; deckId: string }
  | { kind: 'create-card'; folderId: string; deckId: string }
  | { kind: 'edit-card'; folderId: string; deckId: string; card: Flashcard }
  | { kind: 'delete-card'; folderId: string; deckId: string; card: Flashcard }
  | { kind: 'confirm-sign-out' };

type StudyTarget =
  | {
      kind: 'deck';
      folderId: string;
      deckId: string;
      mode: DeckStudyMode;
      cards: Flashcard[];
    }
  | {
      kind: 'special';
      cards: Flashcard[];
      cardOrigins: Record<string, { folderId: string; deckId: string; deckName: string }>;
    };

type TransitionDir = 'forward' | 'back' | 'fade';

const EMPTY_LIBRARY: LibraryState = { folders: [] };

export default function App() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => getStoredThemeMode());
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => resolveIsDark(getStoredThemeMode()));
  const [userTimezone, setUserTimezone] = useState<string>(() => detectUserTimezone());
  const [reviewIntervals, setReviewIntervals] = useState<ReviewIntervals>(() => ({
    ...DEFAULT_REVIEW_INTERVALS,
  }));
  const attemptedDeckLoadsRef = useRef<Set<string>>(new Set());
  const syncedFolderStatsRef = useRef<Map<string, string>>(new Map());
  const activeUserUidRef = useRef<string | null>(null);
  const pendingLoadsCountRef = useRef(0);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [library, setLibrary] = useState<LibraryState>(EMPTY_LIBRARY);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(false);
  const [isLoadingAllCards, setIsLoadingAllCards] = useState(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [loadingDeckId, setLoadingDeckId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [route, setRoute] = useState<ViewRoute>({ view: 'home' });
  const [transitionDir, setTransitionDir] = useState<TransitionDir>('fade');
  const [isScrolled, setIsScrolled] = useState(false);

  const [studyTarget, setStudyTarget] = useState<StudyTarget | null>(null);
  const [sheet, setSheet] = useState<SheetState>({ kind: 'none' });
  const [activeHomeFolderId, setActiveHomeFolderId] = useState<string | null>(null);

  const [specialCards, setSpecialCards] = useState<SpecialFlashcardEntry[]>([]);
  const [isLoadingSpecial, setIsLoadingSpecial] = useState(false);
  const [specialError, setSpecialError] = useState<string | null>(null);
  const [specialIndexUrl, setSpecialIndexUrl] = useState<string | null>(null);
  const hasLoadedSpecialRef = useRef(false);

  const [reviewDrafts, setReviewDrafts] = useState<GeneratedCardDraft[]>([]);
  const [reviewTotalCount, setReviewTotalCount] = useState(0);
  const [reviewDoneCount, setReviewDoneCount] = useState(0);
  const [reviewSkippedCount, setReviewSkippedCount] = useState(0);
  const [isReviewingAi, setIsReviewingAi] = useState(false);
  const [busyDraftId, setBusyDraftId] = useState<string | null>(null);
  const [isApprovingAll, setIsApprovingAll] = useState(false);

  const [snackbar, setSnackbar] = useState<SnackbarState | null>(null);

  const showSnackbar = useCallback(
    (
      message: string,
      options?: { tone?: 'default' | 'error'; actionLabel?: string; onAction?: () => void }
    ) => {
      setSnackbar({
        id: Date.now() + Math.floor(Math.random() * 1000),
        message,
        tone: options?.tone ?? 'default',
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      });
    },
    []
  );

  // Sync theme mode and system preference changes
  useEffect(() => {
    applyThemeMode(themeMode);
    setIsDarkMode(resolveIsDark(themeMode));
    if (themeMode !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      applyThemeMode('system');
      setIsDarkMode(resolveIsDark('system'));
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, [themeMode]);

  // Collapsing top app bar on scroll
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 44);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Auth listener with durable persistence
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    void authPersistenceReady.finally(() => {
      if (!active) return;
      unsubscribe = onAuthStateChanged(auth, (nextUser) => {
        const prevUid = activeUserUidRef.current;
        activeUserUidRef.current = nextUser?.uid ?? null;
        setUser(nextUser);
        setAuthReady(true);
        setAuthError(null);
        if (nextUser) {
          setActiveHomeFolderId(getStoredActiveFolderId(nextUser.uid));
          setReviewIntervals(getStoredReviewIntervals(nextUser.uid));
        } else {
          clearStoredActiveFolderId(prevUid);
          setActiveHomeFolderId(null);
          setReviewIntervals({ ...DEFAULT_REVIEW_INTERVALS });
          pendingLoadsCountRef.current = 0;
          setIsLoadingAllCards(false);
          setLibrary(EMPTY_LIBRARY);
          setActiveTab('home');
          setRoute({ view: 'home' });
          setStudyTarget(null);
          setSheet({ kind: 'none' });
          setLibraryError(null);
          setSpecialCards([]);
          setIsLoadingSpecial(false);
          setSpecialError(null);
          setSpecialIndexUrl(null);
          hasLoadedSpecialRef.current = false;
          setReviewDrafts([]);
          setReviewTotalCount(0);
          setReviewDoneCount(0);
          setReviewSkippedCount(0);
          setIsReviewingAi(false);
          attemptedDeckLoadsRef.current.clear();
          syncedFolderStatsRef.current.clear();
        }
      });
    });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  // Persist user's IANA timezone & sync spaced-repetition reviewIntervals on sign-in
  useEffect(() => {
    if (!authReady || !user) return;

    const detected = detectUserTimezone();
    setUserTimezone(detected);

    const fetchUid = user.uid;
    let cancelled = false;
    void syncUserProfile(fetchUid, detected)
      .then((profile) => {
        if (!cancelled && activeUserUidRef.current === fetchUid) {
          setUserTimezone(profile.timezone);
          setReviewIntervals(profile.reviewIntervals);
          saveStoredReviewIntervals(fetchUid, profile.reviewIntervals);
        }
      })
      .catch(() => {
        // Non-blocking: local detected timezone and cached intervals remain active.
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid]);

  // Load user library from Firestore
  useEffect(() => {
    if (!authReady || !user || auth.currentUser?.uid !== user.uid) return;

    const fetchUid = user.uid;
    let cancelled = false;
    setIsLoadingLibrary(true);
    setLibraryError(null);

    loadUserLibrary(fetchUid)
      .then((loaded) => {
        if (!cancelled && activeUserUidRef.current === fetchUid) {
          setLibrary(loaded);
          void runOneTimeCardsMigration(fetchUid, loaded.folders);
        }
      })
      .catch((error: unknown) => {
        if (
          !cancelled &&
          activeUserUidRef.current === fetchUid &&
          !isAuthSessionChangedError(error)
        ) {
          setLibraryError(formatFriendlyError(error, 'Could not load your folders and decks.'));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingLibrary(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid]);

  const resolved = resolveRoute(library, route);
  const closeSheet = () => setSheet({ kind: 'none' });
  const activeDeckId = resolved.view === 'deck' ? resolved.deck?.id ?? null : null;

  useEffect(() => {
    setReviewDrafts([]);
    setReviewTotalCount(0);
    setReviewDoneCount(0);
    setReviewSkippedCount(0);
    setIsReviewingAi(false);
  }, [activeDeckId]);

  // Lazy-load deck cards from Firestore when opening a deck
  useEffect(() => {
    if (
      !authReady ||
      !user ||
      auth.currentUser?.uid !== user.uid ||
      resolved.view !== 'deck' ||
      !resolved.folder ||
      !resolved.deck
    ) {
      return;
    }
    if (resolved.deck.cardsLoaded) {
      return;
    }

    const fetchUid = user.uid;
    const folderId = resolved.folder.id;
    const deckId = resolved.deck.id;
    let cancelled = false;
    setLoadingDeckId(deckId);

    loadDeckCards(fetchUid, folderId, deckId, userTimezone)
      .then((cards) => {
        if (cancelled || activeUserUidRef.current !== fetchUid) return;
        setLibrary((prev) => ({
          ...prev,
          folders: prev.folders.map((folder) =>
            folder.id !== folderId
              ? folder
              : {
                  ...folder,
                  decks: folder.decks.map((deck) =>
                    deck.id !== deckId
                      ? deck
                      : { ...deck, cards, cardCount: cards.length, cardsLoaded: true }
                  ),
                }
          ),
        }));
      })
      .catch((error: unknown) => {
        if (
          !cancelled &&
          activeUserUidRef.current === fetchUid &&
          !isAuthSessionChangedError(error)
        ) {
          setLibraryError(formatFriendlyError(error, 'Could not load flashcards for this deck.'));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingDeckId((current) => (current === deckId ? null : current));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    authReady,
    user?.uid,
    resolved.view,
    resolved.folder?.id,
    resolved.deck?.id,
    resolved.deck?.cardsLoaded,
  ]);

  // Clear deck studyTarget if the underlying deck was deleted or emptied
  const activeStudyFolder =
    studyTarget?.kind === 'deck'
      ? library.folders.find((f) => f.id === studyTarget.folderId)
      : undefined;
  const activeStudyDeck =
    studyTarget?.kind === 'deck' && activeStudyFolder
      ? activeStudyFolder.decks.find((d) => d.id === studyTarget.deckId)
      : undefined;

  const handleActiveHomeFolderChange = useCallback((folder: Folder | null) => {
    const nextFolderId = folder?.id ?? null;
    setActiveHomeFolderId(nextFolderId);
    const currentUid = activeUserUidRef.current;
    if (currentUid) {
      saveActiveFolderId(currentUid, nextFolderId);
    }
  }, []);

  // Lazy-load deck cards on Home strictly for the single front folder; load all folders only on Study tab
  useEffect(() => {
    if (
      !authReady ||
      !user ||
      auth.currentUser?.uid !== user.uid ||
      (activeTab !== 'home' && activeTab !== 'study') ||
      isLoadingLibrary
    ) {
      return;
    }

    const todayKey = getTodayDateKey(userTimezone);
    const frontFolderId = activeHomeFolderId ?? library.folders[0]?.id ?? null;

    let targetFolders: Folder[];
    if (activeTab === 'home') {
      targetFolders = library.folders.filter((f) => f.id === frontFolderId);
    } else {
      const nonEmptyFolders = library.folders.filter(
        (f) => f.decks.length > 0 && getFolderStats(f).cardCount > 0
      );
      const potentialDueFolders = nonEmptyFolders.filter(
        (f) => !f.summary || f.summary.summaryDateKey !== todayKey || f.summary.dueCount > 0
      );
      const allPotentialDueLoaded = potentialDueFolders.every((f) => isFolderCardsReady(f));
      const hasAnyLoadedDue = library.folders.some((f) =>
        getDueCards(
          f.decks.flatMap((d) => (d.cardsLoaded ? d.cards : [])),
          userTimezone
        ).length > 0
      );
      // Skip 0-due cached folders while there are due folders/cards to study; only fall back if 0 due so tomorrow preview stays accurate.
      targetFolders =
        potentialDueFolders.length > 0 && (!allPotentialDueLoaded || hasAnyLoadedDue)
          ? potentialDueFolders
          : nonEmptyFolders;
    }

    const unloadedTargets: Array<{ folderId: string; deckId: string; key: string }> = [];
    for (const folder of targetFolders) {
      for (const deck of folder.decks) {
        const key = `${folder.id}:${deck.id}`;
        if (!deck.cardsLoaded && !attemptedDeckLoadsRef.current.has(key)) {
          unloadedTargets.push({ folderId: folder.id, deckId: deck.id, key });
        }
      }
    }

    if (unloadedTargets.length === 0) {
      return;
    }

    for (const target of unloadedTargets) {
      attemptedDeckLoadsRef.current.add(target.key);
    }

    const fetchUid = user.uid;
    pendingLoadsCountRef.current += 1;
    setIsLoadingAllCards(true);

    Promise.all(
      unloadedTargets.map(async ({ folderId, deckId }) => ({
        folderId,
        deckId,
        cards: await loadDeckCards(fetchUid, folderId, deckId, userTimezone),
      }))
    )
      .then((results) => {
        if (activeUserUidRef.current !== fetchUid) return;
        const resultMap = new Map(results.map((r) => [`${r.folderId}:${r.deckId}`, r.cards]));
        setLibrary((prev) => ({
          ...prev,
          folders: prev.folders.map((folder) => ({
            ...folder,
            decks: folder.decks.map((deck) => {
              const loaded = resultMap.get(`${folder.id}:${deck.id}`);
              if (!loaded) return deck;
              return { ...deck, cards: loaded, cardCount: loaded.length, cardsLoaded: true };
            }),
          })),
        }));
      })
      .catch((error: unknown) => {
        for (const target of unloadedTargets) {
          attemptedDeckLoadsRef.current.delete(target.key);
        }
        if (activeUserUidRef.current === fetchUid && !isAuthSessionChangedError(error)) {
          setLibraryError(formatFriendlyError(error, 'Could not load cards for your folder progress and daily queue.'));
        }
      })
      .finally(() => {
        pendingLoadsCountRef.current = Math.max(0, pendingLoadsCountRef.current - 1);
        if (activeUserUidRef.current === fetchUid) {
          setIsLoadingAllCards(pendingLoadsCountRef.current > 0);
        }
      });
  }, [authReady, user?.uid, activeTab, activeHomeFolderId, isLoadingLibrary, userTimezone, library.folders]);

  // Keep cached folder summary stats synced to Firestore whenever a folder's cards are loaded & ready
  useEffect(() => {
    if (!authReady || !user || isLoadingLibrary) return;
    const syncUid = user.uid;
    const todayKey = getTodayDateKey(userTimezone);
    const now = new Date();
    const cancelWorkers: Array<() => void> = [];

    for (const folder of library.folders) {
      if (!isFolderCardsReady(folder)) continue;
      // Only overwrite an existing today summary if cards were actually loaded locally (or folder is empty).
      const hasLoadedAnyDeck = folder.decks.some((d) => d.cardsLoaded);
      if (folder.decks.length > 0 && !hasLoadedAnyDeck && folder.summary?.summaryDateKey === todayKey) {
        continue;
      }

      const cards = getFolderAllCards(folder);
      const cancel = computeFolderBucketsIncremental(cards, userTimezone, now, (buckets, done) => {
        if (!done || activeUserUidRef.current !== syncUid) return;
        const nextSummary = buildFolderSummaryStats(folder.decks.length, buckets, todayKey);
        if (areFolderSummariesEqual(folder.summary, nextSummary)) return;
        const serialized = JSON.stringify(nextSummary);
        if (syncedFolderStatsRef.current.get(folder.id) === serialized) return;

        syncedFolderStatsRef.current.set(folder.id, serialized);
        setLibrary((prev) => ({
          ...prev,
          folders: prev.folders.map((f) =>
            f.id === folder.id ? { ...f, summary: nextSummary } : f
          ),
        }));
        void updateFolderStatsDoc(syncUid, folder.id, nextSummary).catch(() => {
          syncedFolderStatsRef.current.delete(folder.id);
        });
      });
      cancelWorkers.push(cancel);
    }

    return () => {
      for (const cancel of cancelWorkers) cancel();
    };
  }, [authReady, user?.uid, isLoadingLibrary, userTimezone, library.folders]);

  const loadSpecialFlashcards = useCallback(async () => {
    if (!user || auth.currentUser?.uid !== user.uid) return;
    const fetchUid = user.uid;
    setIsLoadingSpecial(true);
    setSpecialError(null);
    setSpecialIndexUrl(null);
    try {
      const entries = await loadSpecialCards(fetchUid, userTimezone);
      if (activeUserUidRef.current !== fetchUid) return;
      setSpecialCards(entries);
      hasLoadedSpecialRef.current = true;
    } catch (error: unknown) {
      if (activeUserUidRef.current !== fetchUid || isAuthSessionChangedError(error)) return;
      if (isMissingFirestoreIndexError(error)) {
        setSpecialError(error.message);
        setSpecialIndexUrl(error.indexUrl);
      } else {
        setSpecialError(formatFriendlyError(error, 'Could not load special flashcards.'));
      }
    } finally {
      if (activeUserUidRef.current === fetchUid) {
        setIsLoadingSpecial(false);
      }
    }
  }, [user, userTimezone]);

  const handleFallbackSpecialScan = useCallback(async () => {
    if (!user || auth.currentUser?.uid !== user.uid) return;
    const fetchUid = user.uid;
    setIsLoadingSpecial(true);
    setSpecialError(null);
    try {
      const entries = await scanSpecialCardsFromFolders(fetchUid, library.folders, userTimezone);
      if (activeUserUidRef.current !== fetchUid) return;
      setSpecialCards(entries);
      setSpecialIndexUrl(null);
      hasLoadedSpecialRef.current = true;
    } catch (error: unknown) {
      if (activeUserUidRef.current !== fetchUid || isAuthSessionChangedError(error)) return;
      setSpecialError(formatFriendlyError(error, 'Could not scan special flashcards from folders.'));
    } finally {
      if (activeUserUidRef.current === fetchUid) {
        setIsLoadingSpecial(false);
      }
    }
  }, [user, library.folders, userTimezone]);

  useEffect(() => {
    if (
      !authReady ||
      !user ||
      auth.currentUser?.uid !== user.uid ||
      activeTab !== 'special' ||
      isLoadingLibrary ||
      hasLoadedSpecialRef.current
    ) {
      return;
    }
    void loadSpecialFlashcards();
  }, [authReady, user?.uid, activeTab, isLoadingLibrary, loadSpecialFlashcards]);

  useEffect(() => {
    if (studyTarget?.kind === 'deck' && !activeStudyDeck) {
      setStudyTarget(null);
    }
  }, [studyTarget, activeStudyDeck]);

  const navigateRoute = (nextRoute: ViewRoute, dir: TransitionDir) => {
    setTransitionDir(dir);
    setIsReviewingAi(false);
    setRoute(nextRoute);
    setIsScrolled(false);
    window.scrollTo({ top: 0 });
  };

  const handleSelectTab = (tab: NavTab) => {
    setTransitionDir('fade');
    setIsReviewingAi(false);
    setActiveTab(tab);
    setIsScrolled(false);
    window.scrollTo({ top: 0 });
  };

  const handleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await ensureAuthPersistence();
      await signInWithPopup(auth, googleProvider);
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Your browser blocked the sign-in popup. Please allow popups and try again.');
      } else {
        setAuthError('Sign-in failed. Please try again.');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    const prevUid = activeUserUidRef.current;
    clearStoredActiveFolderId(prevUid);
    activeUserUidRef.current = null;
    try {
      await signOut(auth);
    } catch (error) {
      activeUserUidRef.current = auth.currentUser?.uid ?? prevUid;
      showSnackbar(formatFriendlyError(error, 'Could not sign out.'), { tone: 'error' });
    }
  };

  const handleChangeThemeMode = (mode: ThemeMode) => {
    saveThemeMode(mode);
    setThemeMode(mode);
    applyThemeMode(mode);
    setIsDarkMode(resolveIsDark(mode));
  };

  if (!authReady) {
    return (
      <div className="min-h-[100dvh] bg-[var(--md-surface)] px-4 py-12 text-[var(--md-on-surface)]">
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="md-skeleton h-8 w-36 rounded-lg" />
          <SkeletonList count={4} variant="list" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        onSignIn={() => void handleSignIn()}
        isSigningIn={isSigningIn}
        errorMessage={authError}
      />
    );
  }

  const uid = user.uid;

  const openStudyForDeck = async (
    folder: Folder,
    deck: Deck,
    mode: DeckStudyMode = 'due',
    focusCardId?: string
  ) => {
    let cards = deck.cards;
    if (!deck.cardsLoaded) {
      try {
        setLoadingDeckId(deck.id);
        cards = await loadDeckCards(uid, folder.id, deck.id, userTimezone);
        setLibrary((prev) => ({
          ...prev,
          folders: prev.folders.map((f) =>
            f.id !== folder.id
              ? f
              : {
                  ...f,
                  decks: f.decks.map((d) =>
                    d.id !== deck.id
                      ? d
                      : { ...d, cards, cardCount: cards.length, cardsLoaded: true }
                  ),
                }
          ),
        }));
      } catch (error) {
        if (!isAuthSessionChangedError(error)) {
          showSnackbar(formatFriendlyError(error, 'Could not load deck flashcards.'), {
            tone: 'error',
          });
        }
        return;
      } finally {
        setLoadingDeckId((current) => (current === deck.id ? null : current));
      }
    }

    if (cards.length === 0) {
      showSnackbar('Add at least one flashcard before studying this deck.');
      return;
    }

    const { cards: queueCards, error } = buildDeckStudyQueue(cards, mode, userTimezone, {
      focusCardId,
    });
    if (error) {
      showSnackbar(error);
      return;
    }

    if (queueCards.length === 0) {
      showSnackbar(`All caught up in ${deck.name} for today.`);
      return;
    }

    setStudyTarget({
      kind: 'deck',
      folderId: folder.id,
      deckId: deck.id,
      mode,
      cards: queueCards,
    });
  };

  const openStudyForSpecial = (entries: SpecialFlashcardEntry[], focusCardId?: string) => {
    if (entries.length === 0) return;
    const ordered =
      focusCardId && entries.some((e) => e.card.id === focusCardId)
        ? [
            ...entries.filter((e) => e.card.id === focusCardId),
            ...entries.filter((e) => e.card.id !== focusCardId),
          ]
        : entries;

    const deckNamesByKey = new Map<string, string>();
    for (const folder of library.folders) {
      for (const deck of folder.decks) {
        deckNamesByKey.set(`${folder.id}:${deck.id}`, `${folder.name} › ${deck.name}`);
      }
    }

    const cardOrigins: Record<string, { folderId: string; deckId: string; deckName: string }> = {};
    for (const entry of ordered) {
      cardOrigins[entry.card.id] = {
        folderId: entry.folderId,
        deckId: entry.deckId,
        deckName: deckNamesByKey.get(`${entry.folderId}:${entry.deckId}`) ?? 'Special',
      };
    }

    setStudyTarget({
      kind: 'special',
      cards: ordered.map((e) => e.card),
      cardOrigins,
    });
  };

  const handleRateCard = async (
    folderId: string,
    deckId: string,
    card: Flashcard,
    rating: ReviewRating
  ) => {
    try {
      const updated = await reviewCardAtomic(
        uid,
        folderId,
        deckId,
        card.id,
        rating,
        userTimezone,
        reviewIntervals
      );
      const applyUpdatedSchedule = (item: Flashcard): Flashcard =>
        item.id === card.id
          ? {
              ...item,
              nextReviewAt: updated.nextReviewAt,
              intervalDays: updated.intervalDays,
              lastReviewedAt: updated.lastReviewedAt,
              lastRating: updated.lastRating,
              reviewCount: updated.reviewCount,
              lapseCount: updated.lapseCount,
            }
          : item;

      setLibrary((prev) => ({
        ...prev,
        folders: prev.folders.map((folder) =>
          folder.id !== folderId
            ? folder
            : {
                ...folder,
                decks: folder.decks.map((deck) =>
                  deck.id !== deckId
                    ? deck
                    : {
                        ...deck,
                        updatedAt: updated.updatedAt,
                        cards: deck.cards.map(applyUpdatedSchedule),
                      }
                ),
              }
        ),
      }));

      setSpecialCards((prev) =>
        prev.map((entry) =>
          entry.card.id === card.id ? { ...entry, card: applyUpdatedSchedule(entry.card) } : entry
        )
      );
    } catch (error) {
      throw new Error(formatFriendlyError(error, 'Could not save your review.'));
    }
  };

  // Full-screen distraction-free Study view
  if (studyTarget?.kind === 'deck' && activeStudyDeck) {
    return (
      <>
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--md-surface)] px-6">
              <div className="w-full max-w-md">
                <SkeletonList count={2} variant="card" />
              </div>
            </div>
          }
        >
          <StudyMode
            key={`${studyTarget.folderId}-${studyTarget.deckId}-${studyTarget.mode}-${studyTarget.cards.map((c) => c.id).join(',')}`}
            deckName={activeStudyDeck.name}
            cards={studyTarget.cards}
            sessionMode={studyTarget.mode}
            timezone={userTimezone}
            reviewIntervals={reviewIntervals}
            isDarkMode={isDarkMode}
            onRateCard={(card, rating) =>
              handleRateCard(studyTarget.folderId, studyTarget.deckId, card, rating)
            }
            onExit={() => setStudyTarget(null)}
          />
        </Suspense>
        <Snackbar
          snackbar={snackbar}
          onDismiss={() => setSnackbar(null)}
          hasBottomNav={false}
        />
      </>
    );
  }

  if (studyTarget?.kind === 'special') {
    const specialDeckNames: Record<string, string> = {};
    for (const [cardId, origin] of Object.entries(studyTarget.cardOrigins)) {
      specialDeckNames[cardId] = origin.deckName;
    }

    return (
      <>
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--md-surface)] px-6">
              <div className="w-full max-w-md">
                <SkeletonList count={2} variant="card" />
              </div>
            </div>
          }
        >
          <StudySession
            key={`special-${studyTarget.cards.map((c) => c.id).join(',')}`}
            variant="fullscreen"
            deckName="Special Flashcards"
            cardDeckNames={specialDeckNames}
            cards={studyTarget.cards}
            timezone={userTimezone}
            reviewIntervals={reviewIntervals}
            isDarkMode={isDarkMode}
            badgeText="Special"
            shuffleLabel="Shuffle special cards"
            completionTitle="Special review complete"
            completionDescription={(reviewedCount) =>
              `You reviewed ${formatCount(reviewedCount, 'special flashcard')}.`
            }
            exitLabel="Back to Special"
            onRateCard={async (card, rating) => {
              const origin = studyTarget.cardOrigins[card.id];
              if (!origin) return;
              await handleRateCard(origin.folderId, origin.deckId, card, rating);
            }}
            onExit={() => setStudyTarget(null)}
          />
        </Suspense>
        <Snackbar
          snackbar={snackbar}
          onDismiss={() => setSnackbar(null)}
          hasBottomNav={false}
        />
      </>
    );
  }

  const isDraftValidForSave = (draft: GeneratedCardDraft): boolean => {
    if (draft.cardType === 'series') {
      return validateSeriesItems(draft.seriesItems ?? []).valid;
    }
    const parsedMulti = parseMultiQuestion(draft.question);
    if (parsedMulti.hasMultiToken) {
      return parsedMulti.isMulti && !parsedMulti.hasInvalidToken && draft.question.trim().length > 0;
    }
    const parsedFillin = parseFillinQuestion(draft.question);
    if (parsedFillin.hasInvalidTokens) {
      return false;
    }
    if (parsedFillin.isFillin || draft.cardType === 'fillin') {
      return parsedFillin.isFillin && draft.question.trim().length > 0;
    }
    return draft.question.trim().length > 0 && draft.answer.trim().length > 0;
  };

  const hasMalformedFillinDraft = reviewDrafts.some(
    (draft) =>
      draft.cardType !== 'series' &&
      !parseMultiQuestion(draft.question).hasMultiToken &&
      parseFillinQuestion(draft.question).hasInvalidTokens
  );

  const syncCardsIntoSpecialList = (folderId: string, deckId: string, cards: Flashcard[]) => {
    if (!hasLoadedSpecialRef.current) return;
    const additions: SpecialFlashcardEntry[] = [];
    for (const card of cards) {
      const effectiveType = resolveCardType(card);
      if (
        effectiveType === 'series' ||
        effectiveType === 'yesno' ||
        effectiveType === 'fillin' ||
        effectiveType === 'multi'
      ) {
        additions.push({ card, folderId, deckId, cardType: effectiveType });
      }
    }
    if (additions.length === 0) return;
    setSpecialCards((prev) => [...prev, ...additions]);
  };

  const handleApproveDraft = async (draft: GeneratedCardDraft) => {
    if (!resolved.folder || !resolved.deck) return;
    if (!isDraftValidForSave(draft)) return;

    const folderId = resolved.folder.id;
    const deckId = resolved.deck.id;
    setBusyDraftId(draft.draftId);
    try {
      const card = await createCardDoc(
        uid,
        folderId,
        deckId,
        {
          question: draft.question.trim(),
          answer: draft.answer.trim(),
          cardType: draft.cardType,
          seriesItems: draft.seriesItems,
        },
        userTimezone
      );
      const nowIso = new Date().toISOString();
      setLibrary((prev) => ({
        ...prev,
        folders: prev.folders.map((folder) =>
          folder.id !== folderId
            ? folder
            : {
                ...folder,
                decks: folder.decks.map((deck) => {
                  if (deck.id !== deckId) return deck;
                  const nextCards = [...deck.cards, card];
                  return {
                    ...deck,
                    cards: nextCards,
                    cardCount: deck.cardsLoaded ? nextCards.length : getDeckCardCount(deck) + 1,
                    updatedAt: nowIso,
                  };
                }),
              }
        ),
      }));
      syncCardsIntoSpecialList(folderId, deckId, [card]);

      const remaining = reviewDrafts.filter((item) => item.draftId !== draft.draftId);
      setReviewDrafts(remaining);
      setReviewDoneCount((prev) => prev + 1);
      if (remaining.length === 0) {
        setIsReviewingAi(false);
        showSnackbar('All drafts reviewed and saved.');
      } else {
        showSnackbar('Card approved and saved.');
      }
    } catch (error) {
      showSnackbar(formatFriendlyError(error, 'Could not save flashcard.'), { tone: 'error' });
    } finally {
      setBusyDraftId(null);
    }
  };

  const handleRejectDraft = (draftId: string) => {
    const remaining = reviewDrafts.filter((draft) => draft.draftId !== draftId);
    setReviewDrafts(remaining);
    setReviewDoneCount((prev) => prev + 1);
    if (remaining.length === 0) {
      setIsReviewingAi(false);
      showSnackbar('Review queue complete.');
    }
  };

  const handleApproveAllDrafts = async () => {
    if (!resolved.folder || !resolved.deck || reviewDrafts.length === 0) return;
    if (hasMalformedFillinDraft) {
      showSnackbar('Fix or reject drafts with invalid @fillin tokens before approving all.', {
        tone: 'error',
      });
      return;
    }
    const validDrafts = reviewDrafts.filter(isDraftValidForSave);
    if (validDrafts.length === 0) {
      showSnackbar('Complete the required fields before approving.', { tone: 'error' });
      return;
    }

    const folderId = resolved.folder.id;
    const deckId = resolved.deck.id;
    setIsApprovingAll(true);
    try {
      const cards = await createCardsBatch(
        uid,
        folderId,
        deckId,
        validDrafts.map((draft) => ({
          question: draft.question.trim(),
          answer: draft.answer.trim(),
          cardType: draft.cardType,
          seriesItems: draft.seriesItems,
        })),
        userTimezone
      );
      const nowIso = new Date().toISOString();
      setLibrary((prev) => ({
        ...prev,
        folders: prev.folders.map((folder) =>
          folder.id !== folderId
            ? folder
            : {
                ...folder,
                decks: folder.decks.map((deck) => {
                  if (deck.id !== deckId) return deck;
                  const nextCards = [...deck.cards, ...cards];
                  return {
                    ...deck,
                    cards: nextCards,
                    cardCount: deck.cardsLoaded
                      ? nextCards.length
                      : getDeckCardCount(deck) + cards.length,
                    updatedAt: nowIso,
                  };
                }),
              }
        ),
      }));
      syncCardsIntoSpecialList(folderId, deckId, cards);
      const savedIds = new Set(validDrafts.map((d) => d.draftId));
      const remainingDrafts = reviewDrafts.filter((d) => !savedIds.has(d.draftId));
      setReviewDrafts(remainingDrafts);
      setReviewDoneCount((prev) =>
        remainingDrafts.length === 0 ? reviewTotalCount : prev + validDrafts.length
      );
      if (remainingDrafts.length === 0) {
        setIsReviewingAi(false);
        showSnackbar(`Added ${formatCount(cards.length, 'flashcard')} to ${resolved.deck.name}.`);
      } else {
        showSnackbar(
          `Added ${formatCount(cards.length, 'flashcard')}. ${formatCount(remainingDrafts.length, 'draft')} left to fix or reject.`
        );
      }
    } catch (error) {
      showSnackbar(formatFriendlyError(error, 'Could not approve all flashcards.'), {
        tone: 'error',
      });
    } finally {
      setIsApprovingAll(false);
    }
  };

  const handleSaveReviewIntervals = async (nextIntervals: ReviewIntervals) => {
    try {
      const saved = await saveUserReviewIntervals(uid, nextIntervals, userTimezone);
      setReviewIntervals(saved);
      saveStoredReviewIntervals(uid, saved);
      showSnackbar(
        `Review intervals saved (${saved.again}d / ${saved.hard}d / ${saved.good}d / ${saved.easy}d).`
      );
    } catch (error) {
      throw new Error(formatFriendlyError(error, 'Could not save review intervals.'));
    }
  };

  const handleAddShelf = async (folder: Folder) => {
    const currentShelves = groupDecksIntoShelves(folder.decks, folder.shelfCount ?? 1);
    if (currentShelves.length >= MAX_SHELF_COUNT) return;
    const prevCount = folder.shelfCount;
    const nextCount = currentShelves.length + 1;

    setLibrary((prev) => ({
      ...prev,
      folders: prev.folders.map((f) =>
        f.id === folder.id ? { ...f, shelfCount: nextCount } : f
      ),
    }));

    try {
      await updateFolderShelfCountDoc(uid, folder.id, nextCount);
    } catch (error) {
      setLibrary((prev) => ({
        ...prev,
        folders: prev.folders.map((f) =>
          f.id === folder.id ? { ...f, shelfCount: prevCount } : f
        ),
      }));
      showSnackbar(formatFriendlyError(error, 'Could not add shelf.'), { tone: 'error' });
    }
  };

  const handleRemoveShelf = async (folder: Folder, shelfIndex: number) => {
    const currentShelves = groupDecksIntoShelves(folder.decks, folder.shelfCount ?? 1);
    if (currentShelves.length <= 1 || shelfIndex !== currentShelves.length - 1) return;
    if (currentShelves[shelfIndex].length > 0) return;
    const prevCount = folder.shelfCount;
    const nextCount = currentShelves.length - 1;

    setLibrary((prev) => ({
      ...prev,
      folders: prev.folders.map((f) =>
        f.id === folder.id ? { ...f, shelfCount: nextCount } : f
      ),
    }));

    try {
      await updateFolderShelfCountDoc(uid, folder.id, nextCount);
    } catch (error) {
      setLibrary((prev) => ({
        ...prev,
        folders: prev.folders.map((f) =>
          f.id === folder.id ? { ...f, shelfCount: prevCount } : f
        ),
      }));
      showSnackbar(formatFriendlyError(error, 'Could not remove shelf.'), { tone: 'error' });
    }
  };

  const handleReorderDecks = async (folder: Folder, updates: DeckPlacementUpdate[]) => {
    if (updates.length === 0) return;
    const prevDecks = folder.decks;
    const updateMap = new Map(updates.map((u) => [u.deckId, u]));

    setLibrary((prev) => ({
      ...prev,
      folders: prev.folders.map((f) =>
        f.id !== folder.id
          ? f
          : {
              ...f,
              decks: f.decks.map((d) => {
                const patch = updateMap.get(d.id);
                if (!patch) return d;
                return { ...d, shelfIndex: patch.shelfIndex, position: patch.position };
              }),
            }
      ),
    }));

    try {
      await reorderDecksBatchDoc(uid, folder.id, updates);
    } catch (error) {
      setLibrary((prev) => ({
        ...prev,
        folders: prev.folders.map((f) =>
          f.id === folder.id ? { ...f, decks: prevDecks } : f
        ),
      }));
      showSnackbar(formatFriendlyError(error, 'Could not save book order.'), { tone: 'error' });
    }
  };

  // Resolve TopAppBar props per active screen
  let topTitle = 'Folio';
  let topSubtitle: string | undefined;
  let showBack = false;
  let backLabel = 'Back';
  let onBack: (() => void) | undefined;
  let overflowItems: OverflowMenuItem[] = [];
  let trailingAction = undefined;

  if (activeTab === 'settings') {
    topTitle = 'Settings';
    topSubtitle = 'Account, study, and appearance';
  } else if (activeTab === 'study') {
    topTitle = 'Study';
    topSubtitle = 'Daily review queue';
  } else if (activeTab === 'special') {
    topTitle = 'Special';
    topSubtitle = 'Series, Fill-in, Multi-choice & Yes/No flashcards';
  } else if (isReviewingAi && resolved.view === 'deck' && resolved.deck) {
    topTitle = 'Review queue';
    topSubtitle = resolved.deck.name;
    showBack = true;
    backLabel = `Back to ${resolved.deck.name}`;
    onBack = () => {
      setTransitionDir('back');
      setIsReviewingAi(false);
    };
    trailingAction = (
      <button
        type="button"
        onClick={() => void handleApproveAllDrafts()}
        onPointerDown={triggerRipple}
        disabled={isApprovingAll || reviewDrafts.length === 0 || hasMalformedFillinDraft}
        className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center gap-1 rounded-full px-4 text-[14px] font-semibold text-[var(--md-primary)] transition-colors hover:bg-[var(--md-primary-container)]/40 disabled:opacity-45"
      >
        <Icon name="done_all" size={18} />
        <span>{isApprovingAll ? 'Saving…' : 'Approve all'}</span>
      </button>
    );
  } else if (resolved.view === 'folder' && resolved.folder) {
    const stats = getFolderStats(resolved.folder);
    topTitle = resolved.folder.name;
    topSubtitle = `${formatCount(stats.deckCount, 'deck')} · ${formatCount(stats.cardCount, 'card')}`;
    showBack = true;
    backLabel = 'Back to folders';
    onBack = () => navigateRoute({ view: 'home' }, 'back');
    overflowItems = [
      {
        label: 'Edit folder',
        icon: 'edit',
        onSelect: () => setSheet({ kind: 'edit-folder', folder: resolved.folder! }),
      },
      {
        label: 'Delete folder',
        icon: 'delete',
        destructive: true,
        onSelect: () => setSheet({ kind: 'delete-folder', folder: resolved.folder! }),
      },
    ];
  } else if (resolved.view === 'deck' && resolved.folder && resolved.deck) {
    topTitle = resolved.deck.name;
    topSubtitle = `${resolved.folder.name} · ${formatCount(getDeckCardCount(resolved.deck), 'card')}`;
    showBack = true;
    backLabel = `Back to ${resolved.folder.name}`;
    onBack = () => navigateRoute({ view: 'folder', folderId: resolved.folder!.id }, 'back');
    overflowItems = [
      ...(resolved.deck.cards.length > 0
        ? [
            {
              label: 'Study Due',
              icon: 'school',
              onSelect: () => void openStudyForDeck(resolved.folder!, resolved.deck!, 'due'),
            },
            {
              label: 'Review All',
              icon: 'library_books',
              onSelect: () => void openStudyForDeck(resolved.folder!, resolved.deck!, 'all'),
            },
          ]
        : []),
      ...(reviewDrafts.length > 0
        ? [
            {
              label: `Review ${reviewDrafts.length} drafts`,
              icon: 'fact_check',
              onSelect: () => {
                setTransitionDir('forward');
                setIsReviewingAi(true);
              },
            },
          ]
        : []),
      {
        label: 'Edit deck',
        icon: 'edit',
        onSelect: () =>
          setSheet({ kind: 'edit-deck', folderId: resolved.folder!.id, deck: resolved.deck! }),
      },
      {
        label: 'Delete deck',
        icon: 'delete',
        destructive: true,
        onSelect: () =>
          setSheet({ kind: 'delete-deck', folderId: resolved.folder!.id, deck: resolved.deck! }),
      },
    ];
  }

  const isHomeScreen = activeTab === 'home' && !isReviewingAi && resolved.view === 'home';
  const isDeckShelfScreen =
    activeTab === 'home' && !isReviewingAi && resolved.view === 'folder' && Boolean(resolved.folder);
  const activeHomeFolder =
    library.folders.find((f) => f.id === activeHomeFolderId) ?? library.folders[0] ?? null;

  if (isHomeScreen) {
    topTitle = 'Folio';
    topSubtitle =
      library.folders.length > 0
        ? formatCount(library.folders.length, 'folder')
        : 'Your study library';
    overflowItems = [
      ...(activeHomeFolder
        ? [
            {
              label: 'Edit folder',
              icon: 'edit',
              onSelect: () => setSheet({ kind: 'edit-folder', folder: activeHomeFolder }),
            },
            {
              label: 'Delete folder',
              icon: 'delete',
              destructive: true,
              onSelect: () => setSheet({ kind: 'delete-folder', folder: activeHomeFolder }),
            },
          ]
        : []),
      {
        label: 'Settings',
        icon: 'settings',
        onSelect: () => handleSelectTab('settings'),
      },
    ];
  }

  // Single context-sensitive FAB (hidden on Home where New folder sits cleanly below pagination)
  const showFab =
    activeTab === 'home' &&
    !isReviewingAi &&
    !isLoadingLibrary &&
    resolved.view !== 'home';
  const fabLabel =
    resolved.view === 'home'
      ? 'New folder'
      : resolved.view === 'folder'
        ? 'New deck'
        : 'New card';
  const fabIcon = resolved.view === 'home' ? 'create_new_folder' : 'add';

  const handleFabClick = () => {
    if (resolved.view === 'home') {
      setSheet({ kind: 'create-folder' });
    } else if (resolved.view === 'folder' && resolved.folder) {
      setSheet({ kind: 'create-deck', folderId: resolved.folder.id });
    } else if (resolved.view === 'deck' && resolved.folder && resolved.deck) {
      setSheet({
        kind: 'choose-add-card',
        folderId: resolved.folder.id,
        deckId: resolved.deck.id,
      });
    }
  };

  const transitionClass =
    transitionDir === 'forward'
      ? 'animate-axis-forward'
      : transitionDir === 'back'
        ? 'animate-axis-back'
        : 'animate-md-fade';

  const screenKey = `${activeTab}-${isReviewingAi ? 'review' : resolved.view}-${resolved.folder?.id ?? ''}-${resolved.deck?.id ?? ''}`;

  return (
    <div
      className={`min-h-[100dvh] text-[var(--md-on-surface)] ${
        isHomeScreen
          ? 'bg-[#160f16]'
          : isDeckShelfScreen
            ? 'bg-[#1a1118]'
            : 'bg-[var(--md-surface)]'
      }`}
    >
      {isHomeScreen && <FolderBackdrop isDarkMode={isDarkMode} />}
      {isDeckShelfScreen && <DeckWallBackdrop />}

      <TopAppBar
        title={topTitle}
        subtitle={topSubtitle}
        showBack={showBack}
        backLabel={backLabel}
        onBack={onBack}
        trailingAction={trailingAction}
        overflowItems={overflowItems}
        collapsed={isScrolled}
        compactOnly={isReviewingAi}
        centered={isHomeScreen}
        darkBackdrop={isHomeScreen || isDeckShelfScreen}
      />

      <main
        className="relative z-10 mx-auto max-w-4xl px-4 pt-2 sm:px-6"
        style={{ paddingBottom: 'calc(168px + var(--safe-bottom))' }}
      >
        {libraryError && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-[var(--md-error-container)] px-4 py-3 text-[14px] text-[var(--md-on-error-container)]"
          >
            <span>{libraryError}</span>
            <button
              type="button"
              onClick={() => setLibraryError(null)}
              className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center rounded-full px-3 text-[13px] font-semibold underline underline-offset-2"
            >
              Dismiss
            </button>
          </div>
        )}

        <div key={screenKey} className={transitionClass}>
          {activeTab === 'settings' && (
            <Suspense fallback={<SkeletonList count={4} variant="list" />}>
              <SettingsView
                userDisplayName={user.displayName}
                userEmail={user.email}
                timezone={userTimezone}
                themeMode={themeMode}
                reviewIntervals={reviewIntervals}
                onChangeThemeMode={handleChangeThemeMode}
                onSaveReviewIntervals={handleSaveReviewIntervals}
                onRequestSignOut={() => setSheet({ kind: 'confirm-sign-out' })}
              />
            </Suspense>
          )}

          {activeTab === 'study' && (
            <Suspense fallback={<SkeletonList count={3} variant="card" />}>
              <StudyTabView
                folders={library.folders}
                timezone={userTimezone}
                reviewIntervals={reviewIntervals}
                isDarkMode={isDarkMode}
                isLoading={isLoadingLibrary || isLoadingAllCards}
                onRateCard={handleRateCard}
                onGoHome={() => handleSelectTab('home')}
              />
            </Suspense>
          )}

          {activeTab === 'special' && (
            <Suspense fallback={<SkeletonList count={4} variant="list" />}>
              <SpecialTabView
                entries={specialCards}
                folders={library.folders}
                timezone={userTimezone}
                isDarkMode={isDarkMode}
                isLoading={isLoadingLibrary || isLoadingSpecial}
                errorMessage={specialError}
                indexUrl={specialIndexUrl}
                onRetry={() => void loadSpecialFlashcards()}
                onFallbackScan={() => void handleFallbackSpecialScan()}
                onStartReview={openStudyForSpecial}
                onGoHome={() => handleSelectTab('home')}
              />
            </Suspense>
          )}

          {activeTab === 'home' &&
            (isLoadingLibrary ? (
              <SkeletonList count={4} variant="list" />
            ) : isReviewingAi && resolved.view === 'deck' && resolved.deck ? (
              <Suspense fallback={<SkeletonList count={3} variant="card" />}>
                <AiReviewQueue
                  drafts={reviewDrafts}
                  totalGenerated={reviewTotalCount}
                  reviewedCount={reviewDoneCount}
                  skippedCount={reviewSkippedCount}
                  busyDraftId={busyDraftId}
                  isApprovingAll={isApprovingAll}
                  onUpdateDraft={(draftId, patch) =>
                    setReviewDrafts((prev) =>
                      prev.map((draft) => {
                        if (draft.draftId !== draftId) return draft;
                        const next = { ...draft, ...patch };
                        if (patch.question !== undefined && next.cardType !== 'series') {
                          const parsedMulti = parseMultiQuestion(patch.question);
                          const parsedFillin = parseFillinQuestion(patch.question);
                          if (parsedMulti.hasMultiToken) {
                            next.cardType = 'multi';
                          } else if (parsedFillin.isFillin || parsedFillin.hasInvalidTokens) {
                            next.cardType = 'fillin';
                          } else if (parseYesNoQuestion(patch.question).isYesNo) {
                            next.cardType = 'yesno';
                          } else {
                            next.cardType = 'standard';
                          }
                        }
                        return next;
                      })
                    )
                  }
                  onApproveDraft={(draft) => void handleApproveDraft(draft)}
                  onRejectDraft={handleRejectDraft}
                  onApproveAll={() => void handleApproveAllDrafts()}
                />
              </Suspense>
            ) : resolved.view === 'home' ? (
              <FoldersView
                folders={library.folders}
                activeFolderId={activeHomeFolderId}
                timezone={userTimezone}
                reviewIntervals={reviewIntervals}
                isDarkMode={isDarkMode}
                onOpenFolder={(folderId) => {
                  setActiveHomeFolderId(folderId);
                  saveActiveFolderId(uid, folderId);
                  navigateRoute({ view: 'folder', folderId }, 'forward');
                }}
                onCreateFolder={() => setSheet({ kind: 'create-folder' })}
                onEditFolder={(folder) => setSheet({ kind: 'edit-folder', folder })}
                onDeleteFolder={(folder) => setSheet({ kind: 'delete-folder', folder })}
                onActiveFolderChange={handleActiveHomeFolderChange}
              />
            ) : resolved.view === 'folder' && resolved.folder ? (
              <Suspense fallback={<SkeletonList count={4} variant="list" />}>
                <DecksView
                  folder={resolved.folder}
                  onOpenDeck={(deckId) =>
                    navigateRoute({ view: 'deck', folderId: resolved.folder!.id, deckId }, 'forward')
                  }
                  onCreateDeck={() =>
                    setSheet({ kind: 'create-deck', folderId: resolved.folder!.id })
                  }
                  onEditDeck={(deck) =>
                    setSheet({ kind: 'edit-deck', folderId: resolved.folder!.id, deck })
                  }
                  onManageCover={(deck) =>
                    setSheet({ kind: 'manage-deck-cover', folderId: resolved.folder!.id, deck })
                  }
                  onDeleteDeck={(deck) =>
                    setSheet({ kind: 'delete-deck', folderId: resolved.folder!.id, deck })
                  }
                  onAddShelf={() => void handleAddShelf(resolved.folder!)}
                  onRemoveShelf={(shelfIndex) =>
                    void handleRemoveShelf(resolved.folder!, shelfIndex)
                  }
                  onReorderDecks={(updates) =>
                    void handleReorderDecks(resolved.folder!, updates)
                  }
                />
              </Suspense>
            ) : resolved.view === 'deck' && resolved.folder && resolved.deck ? (
              <div className="space-y-4">
                {reviewDrafts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTransitionDir('forward');
                      setIsReviewingAi(true);
                    }}
                    onPointerDown={triggerRipple}
                    className="md-ripple-container flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[var(--md-primary-container)] px-4 py-3 text-left text-[var(--md-on-primary-container)] transition-transform active:scale-[0.98]"
                  >
                    <div className="flex items-center gap-3">
                      <Icon name="fact_check" filled size={22} />
                      <span className="text-[14px] font-semibold">
                        {formatCount(reviewDrafts.length, 'AI draft')} ready to review
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[13px] font-semibold">
                      Review
                      <Icon name="chevron_right" size={18} />
                    </span>
                  </button>
                )}

                <Suspense fallback={<SkeletonList count={4} variant="list" />}>
                  <DeckDetailView
                    deck={resolved.deck}
                    timezone={userTimezone}
                    isLoadingCards={loadingDeckId === resolved.deck.id || !resolved.deck.cardsLoaded}
                    isDarkMode={isDarkMode}
                    onAddCard={() =>
                      setSheet({
                        kind: 'choose-add-card',
                        folderId: resolved.folder!.id,
                        deckId: resolved.deck!.id,
                      })
                    }
                    onGenerateWithAi={() =>
                      setSheet({
                        kind: 'generate-cards',
                        folderId: resolved.folder!.id,
                        deckId: resolved.deck!.id,
                      })
                    }
                    onEditCard={(card) =>
                      setSheet({
                        kind: 'edit-card',
                        folderId: resolved.folder!.id,
                        deckId: resolved.deck!.id,
                        card,
                      })
                    }
                    onDeleteCard={(card) =>
                      setSheet({
                        kind: 'delete-card',
                        folderId: resolved.folder!.id,
                        deckId: resolved.deck!.id,
                        card,
                      })
                    }
                    onStartStudyDue={(focusCardId) =>
                      void openStudyForDeck(resolved.folder!, resolved.deck!, 'due', focusCardId)
                    }
                    onReviewAll={() =>
                      void openStudyForDeck(resolved.folder!, resolved.deck!, 'all')
                    }
                  />
                </Suspense>
              </div>
            ) : null)}
        </div>
      </main>

      {/* Single Context-Sensitive FAB */}
      {showFab && (
        <div
          className="pointer-events-none fixed inset-x-0 z-30"
          style={{ bottom: 'calc(92px + var(--safe-bottom))' }}
        >
          <div className="mx-auto flex max-w-4xl justify-end px-4 sm:px-6">
            <button
              type="button"
              onClick={handleFabClick}
              onPointerDown={triggerRipple}
              title={fabLabel}
              aria-label={fabLabel}
              className="md-ripple-container md-elev-2 pointer-events-auto inline-flex h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[var(--md-primary-container)] px-5 text-[14px] font-semibold leading-none text-[var(--md-on-primary-container)] transition-transform duration-150 hover:opacity-95 active:scale-[0.96]"
            >
              <Icon name={fabIcon} size={22} />
              <span>{fabLabel}</span>
            </button>
          </div>
        </div>
      )}

      {sheet.kind !== 'create-card' && sheet.kind !== 'edit-card' && (
        <BottomNavBar activeTab={activeTab} onSelectTab={handleSelectTab} />
      )}

      <Snackbar snackbar={snackbar} onDismiss={() => setSnackbar(null)} hasBottomNav />

      {/* Bottom Sheets (heavy sheets mount lazily on demand) */}
      {(sheet.kind === 'create-folder' || sheet.kind === 'edit-folder') && (
        <Suspense fallback={null}>
          {sheet.kind === 'create-folder' ? (
            <FolderFormSheet
              isOpen
              title="New folder"
              descriptionText="Group related flashcard decks together."
              submitLabel="Create folder"
              isDarkMode={isDarkMode}
              timezone={userTimezone}
              onClose={closeSheet}
              onSubmit={async ({ name, description, iconType, iconValue }) => {
                try {
                  const folder = await createFolderDoc(
                    uid,
                    { name, description, iconType, iconValue },
                    userTimezone
                  );
                  setLibrary((prev) => ({ ...prev, folders: [...prev.folders, folder] }));
                  showSnackbar(`Created "${folder.name}".`);
                } catch (error) {
                  throw new Error(formatFriendlyError(error, 'Could not create folder.'));
                }
              }}
            />
          ) : (
            <FolderFormSheet
              isOpen
              title="Edit folder"
              submitLabel="Save changes"
              isDarkMode={isDarkMode}
              timezone={userTimezone}
              initialName={sheet.folder.name}
              initialDescription={sheet.folder.description}
              initialIconType={sheet.folder.iconType}
              initialIconValue={sheet.folder.iconValue}
              onClose={closeSheet}
              onSubmit={async ({ name, description, iconType, iconValue }) => {
                try {
                  const updated = await updateFolderDoc(uid, sheet.folder.id, {
                    name,
                    description,
                    iconType,
                    iconValue,
                  });
                  setLibrary((prev) => ({
                    ...prev,
                    folders: prev.folders.map((folder) =>
                      folder.id === sheet.folder.id ? { ...folder, ...updated } : folder
                    ),
                  }));
                  showSnackbar('Folder updated.');
                } catch (error) {
                  throw new Error(formatFriendlyError(error, 'Could not update folder.'));
                }
              }}
            />
          )}
        </Suspense>
      )}

      <DeckFormSheet
        isOpen={sheet.kind === 'create-deck'}
        title="New deck"
        descriptionText={
          resolved.folder ? `Add a deck inside ${resolved.folder.name}.` : undefined
        }
        submitLabel="Create deck"
        avoidColorHex={
          sheet.kind === 'create-deck' && resolved.folder && resolved.folder.decks.length > 0
            ? resolveBookAppearance(
                groupDecksIntoShelves(
                  resolved.folder.decks,
                  resolved.folder.shelfCount ?? 1
                )[0].slice(-1)[0] ?? resolved.folder.decks[resolved.folder.decks.length - 1]
              ).color
            : undefined
        }
        onClose={closeSheet}
        onSubmit={async ({ name, description, color, bookHeight, titleFont, titleStyle }) => {
          if (sheet.kind !== 'create-deck') return;
          const targetFolder = library.folders.find((f) => f.id === sheet.folderId);
          const position = targetFolder ? getNextPositionOnShelf(targetFolder.decks, 0) : 0;
          try {
            const deck = await createDeckDoc(uid, sheet.folderId, {
              name,
              description,
              color,
              bookHeight,
              titleFont,
              titleStyle,
              shelfIndex: 0,
              position,
            });
            setLibrary((prev) => ({
              ...prev,
              folders: prev.folders.map((folder) =>
                folder.id === sheet.folderId
                  ? { ...folder, decks: [...folder.decks, deck] }
                  : folder
              ),
            }));
            showSnackbar(`Created "${deck.name}".`);
          } catch (error) {
            throw new Error(formatFriendlyError(error, 'Could not create deck.'));
          }
        }}
      />

      <DeckFormSheet
        isOpen={sheet.kind === 'edit-deck'}
        title="Edit deck"
        submitLabel="Save changes"
        initialName={sheet.kind === 'edit-deck' ? sheet.deck.name : ''}
        initialDescription={sheet.kind === 'edit-deck' ? sheet.deck.description : ''}
        initialColor={
          sheet.kind === 'edit-deck' ? resolveBookAppearance(sheet.deck).color : undefined
        }
        initialHeight={
          sheet.kind === 'edit-deck' ? resolveBookAppearance(sheet.deck).height : undefined
        }
        initialTitleFont={
          sheet.kind === 'edit-deck' ? resolveBookAppearance(sheet.deck).titleFont : 'Inter'
        }
        initialTitleStyle={
          sheet.kind === 'edit-deck' ? resolveBookAppearance(sheet.deck).titleStyle : undefined
        }
        currentCoverImage={
          sheet.kind === 'edit-deck' ? resolveBookAppearance(sheet.deck).coverImage : null
        }
        previewCardCount={
          sheet.kind === 'edit-deck' ? getDeckCardCount(sheet.deck) : 12
        }
        folderDeckCount={
          sheet.kind === 'edit-deck'
            ? library.folders.find((f) => f.id === sheet.folderId)?.decks.length ?? 1
            : 1
        }
        onOpenCoverSheet={() => {
          if (sheet.kind !== 'edit-deck') return;
          setSheet({ kind: 'manage-deck-cover', folderId: sheet.folderId, deck: sheet.deck });
        }}
        onApplyTitleStyleToAll={async (titleFont, titleStyle) => {
          if (sheet.kind !== 'edit-deck') return;
          const targetFolder = library.folders.find((f) => f.id === sheet.folderId);
          if (!targetFolder || targetFolder.decks.length === 0) return;
          try {
            const applied = await updateAllDecksTitleStyleBatchDoc(
              uid,
              sheet.folderId,
              targetFolder.decks.map((d) => d.id),
              titleFont,
              titleStyle
            );
            setLibrary((prev) => ({
              ...prev,
              folders: prev.folders.map((folder) =>
                folder.id !== sheet.folderId
                  ? folder
                  : {
                      ...folder,
                      decks: folder.decks.map((deck) => ({
                        ...deck,
                        titleFont: applied.titleFont,
                        titleStyle: applied.titleStyle,
                        updatedAt: applied.updatedAt,
                      })),
                    }
              ),
            }));
            setSheet((prev) =>
              prev.kind === 'edit-deck' && prev.folderId === sheet.folderId
                ? {
                    ...prev,
                    deck: {
                      ...prev.deck,
                      titleFont: applied.titleFont,
                      titleStyle: applied.titleStyle,
                      updatedAt: applied.updatedAt,
                    },
                  }
                : prev
            );
            showSnackbar(
              `Applied title style to ${formatCount(targetFolder.decks.length, 'book')}.`
            );
          } catch (error) {
            throw new Error(formatFriendlyError(error, 'Could not apply title style to all books.'));
          }
        }}
        onRemoveCover={async () => {
          if (sheet.kind !== 'edit-deck') return;
          try {
            const updated = await updateDeckCoverDoc(uid, sheet.folderId, sheet.deck.id, null);
            const nextDeck: Deck = { ...sheet.deck, ...updated };
            setLibrary((prev) => ({
              ...prev,
              folders: prev.folders.map((folder) =>
                folder.id !== sheet.folderId
                  ? folder
                  : {
                      ...folder,
                      decks: folder.decks.map((deck) =>
                        deck.id === sheet.deck.id ? { ...deck, ...updated } : deck
                      ),
                    }
              ),
            }));
            setSheet({ kind: 'edit-deck', folderId: sheet.folderId, deck: nextDeck });
            showSnackbar('Cover removed.');
          } catch (error) {
            showSnackbar(formatFriendlyError(error, 'Could not remove cover.'), { tone: 'error' });
          }
        }}
        onClose={closeSheet}
        onSubmit={async ({ name, description, color, bookHeight, titleFont, titleStyle }) => {
          if (sheet.kind !== 'edit-deck') return;
          try {
            const updated = await updateDeckDoc(uid, sheet.folderId, sheet.deck.id, {
              name,
              description,
              color,
              bookHeight,
              titleFont,
              titleStyle,
            });
            setLibrary((prev) => ({
              ...prev,
              folders: prev.folders.map((folder) =>
                folder.id !== sheet.folderId
                  ? folder
                  : {
                      ...folder,
                      decks: folder.decks.map((deck) =>
                        deck.id === sheet.deck.id ? { ...deck, ...updated } : deck
                      ),
                    }
              ),
            }));
            showSnackbar('Deck updated.');
          } catch (error) {
            throw new Error(formatFriendlyError(error, 'Could not update deck.'));
          }
        }}
      />

      <DeckCoverSheet
        isOpen={sheet.kind === 'manage-deck-cover'}
        deckName={sheet.kind === 'manage-deck-cover' ? sheet.deck.name : ''}
        bookColor={
          sheet.kind === 'manage-deck-cover'
            ? resolveBookAppearance(sheet.deck).color
            : '#4A2C40'
        }
        titleFont={
          sheet.kind === 'manage-deck-cover'
            ? resolveBookAppearance(sheet.deck).titleFont
            : 'Inter'
        }
        titleStyle={
          sheet.kind === 'manage-deck-cover'
            ? resolveBookAppearance(sheet.deck).titleStyle
            : undefined
        }
        cardCount={
          sheet.kind === 'manage-deck-cover' ? getDeckCardCount(sheet.deck) : 12
        }
        initialCoverImage={
          sheet.kind === 'manage-deck-cover'
            ? resolveBookAppearance(sheet.deck).coverImage
            : null
        }
        onClose={closeSheet}
        onSave={async (coverImage) => {
          if (sheet.kind !== 'manage-deck-cover') return;
          try {
            const updated = await updateDeckCoverDoc(
              uid,
              sheet.folderId,
              sheet.deck.id,
              coverImage
            );
            setLibrary((prev) => ({
              ...prev,
              folders: prev.folders.map((folder) =>
                folder.id !== sheet.folderId
                  ? folder
                  : {
                      ...folder,
                      decks: folder.decks.map((deck) =>
                        deck.id === sheet.deck.id ? { ...deck, ...updated } : deck
                      ),
                    }
              ),
            }));
            showSnackbar(coverImage ? 'Cover saved.' : 'Cover removed.');
          } catch (error) {
            throw new Error(formatFriendlyError(error, 'Could not save cover.'));
          }
        }}
      />

      <AddFlashcardChoiceSheet
        isOpen={sheet.kind === 'choose-add-card'}
        deckName={resolved.deck?.name}
        onClose={closeSheet}
        onChooseAi={() => {
          if (sheet.kind !== 'choose-add-card') return;
          setSheet({
            kind: 'generate-cards',
            folderId: sheet.folderId,
            deckId: sheet.deckId,
          });
        }}
        onChooseManual={() => {
          if (sheet.kind !== 'choose-add-card') return;
          setSheet({
            kind: 'create-card',
            folderId: sheet.folderId,
            deckId: sheet.deckId,
          });
        }}
      />

      {sheet.kind === 'generate-cards' && (
        <Suspense fallback={null}>
          <AiBridgeSheet
            isOpen
            deckName={resolved.deck?.name}
            onClose={closeSheet}
            onCopiedPrompt={() => showSnackbar('Setup prompt copied! Paste it once into any AI chat.')}
            onImportDrafts={({ drafts, skippedCount }) => {
              setReviewDrafts(drafts);
              setReviewTotalCount(drafts.length);
              setReviewDoneCount(0);
              setReviewSkippedCount(skippedCount);
              closeSheet();
              setTransitionDir('forward');
              setIsReviewingAi(true);
              if (skippedCount > 0) {
                showSnackbar(
                  `Imported ${formatCount(drafts.length, 'card')} (${skippedCount} invalid skipped).`
                );
              } else {
                showSnackbar(`Imported ${formatCount(drafts.length, 'card')} to review.`);
              }
            }}
          />
        </Suspense>
      )}

      <CardSheet
        isOpen={sheet.kind === 'create-card'}
        title="Add flashcard"
        descriptionText={
          resolved.deck ? `Add a new card to ${resolved.deck.name}.` : undefined
        }
        submitLabel="Add card"
        onClose={closeSheet}
        onSubmit={async ({ question, answer, cardType, seriesItems }) => {
          if (sheet.kind !== 'create-card') return;
          try {
            const card = await createCardDoc(
              uid,
              sheet.folderId,
              sheet.deckId,
              {
                question,
                answer,
                cardType,
                seriesItems,
              },
              userTimezone
            );
            const nowIso = new Date().toISOString();
            setLibrary((prev) => ({
              ...prev,
              folders: prev.folders.map((folder) =>
                folder.id !== sheet.folderId
                  ? folder
                  : {
                      ...folder,
                      decks: folder.decks.map((deck) => {
                        if (deck.id !== sheet.deckId) return deck;
                        const nextCards = [...deck.cards, card];
                        return {
                          ...deck,
                          cards: nextCards,
                          cardCount: deck.cardsLoaded
                            ? nextCards.length
                            : getDeckCardCount(deck) + 1,
                          updatedAt: nowIso,
                        };
                      }),
                    }
              ),
            }));
            syncCardsIntoSpecialList(sheet.folderId, sheet.deckId, [card]);
            showSnackbar('Flashcard added.');
          } catch (error) {
            throw new Error(formatFriendlyError(error, 'Could not add flashcard.'));
          }
        }}
      />

      <CardSheet
        isOpen={sheet.kind === 'edit-card'}
        title="Edit flashcard"
        submitLabel="Save changes"
        initialQuestion={sheet.kind === 'edit-card' ? sheet.card.question : ''}
        initialAnswer={sheet.kind === 'edit-card' ? sheet.card.answer : ''}
        initialCardType={sheet.kind === 'edit-card' ? resolveCardType(sheet.card) : 'standard'}
        initialSeriesItems={sheet.kind === 'edit-card' ? sheet.card.seriesItems ?? [] : []}
        onClose={closeSheet}
        onSubmit={async ({ question, answer, cardType, seriesItems }) => {
          if (sheet.kind !== 'edit-card') return;
          try {
            const updated = await updateCardDoc(
              uid,
              sheet.folderId,
              sheet.deckId,
              sheet.card.id,
              { question, answer, cardType, seriesItems }
            );
            const nowIso = new Date().toISOString();
            const updatedCard: Flashcard = { ...sheet.card, ...updated };
            setLibrary((prev) => ({
              ...prev,
              folders: prev.folders.map((folder) =>
                folder.id !== sheet.folderId
                  ? folder
                  : {
                      ...folder,
                      decks: folder.decks.map((deck) =>
                        deck.id !== sheet.deckId
                          ? deck
                          : {
                              ...deck,
                              updatedAt: nowIso,
                              cards: deck.cards.map((card) =>
                                card.id === sheet.card.id ? updatedCard : card
                              ),
                            }
                      ),
                    }
              ),
            }));
            if (hasLoadedSpecialRef.current) {
              const nextType = resolveCardType(updatedCard);
              setSpecialCards((prev) => {
                const withoutCurrent = prev.filter((entry) => entry.card.id !== updatedCard.id);
                if (
                  nextType === 'series' ||
                  nextType === 'yesno' ||
                  nextType === 'fillin' ||
                  nextType === 'multi'
                ) {
                  return [
                    ...withoutCurrent,
                    {
                      card: updatedCard,
                      folderId: sheet.folderId,
                      deckId: sheet.deckId,
                      cardType: nextType,
                    },
                  ];
                }
                return withoutCurrent;
              });
            }
            showSnackbar('Flashcard updated.');
          } catch (error) {
            throw new Error(formatFriendlyError(error, 'Could not update flashcard.'));
          }
        }}
      />

      <ConfirmSheet
        isOpen={sheet.kind === 'delete-folder'}
        title={sheet.kind === 'delete-folder' ? `Delete "${sheet.folder.name}"?` : 'Delete folder?'}
        message={
          sheet.kind === 'delete-folder'
            ? (() => {
                const stats = getFolderStats(sheet.folder);
                return `This permanently deletes ${formatCount(stats.deckCount, 'deck')} and ${formatCount(stats.cardCount, 'flashcard')} inside this folder.`;
              })()
            : ''
        }
        confirmLabel="Delete folder"
        pendingLabel="Deleting…"
        onClose={closeSheet}
        onConfirm={async () => {
          if (sheet.kind !== 'delete-folder') return;
          try {
            await deleteFolderCascade(uid, sheet.folder);
            setLibrary((prev) => deleteFolder(prev, sheet.folder.id));
            setSpecialCards((prev) => prev.filter((entry) => entry.folderId !== sheet.folder.id));
            if (route.view !== 'home' && route.folderId === sheet.folder.id) {
              navigateRoute({ view: 'home' }, 'back');
            }
            showSnackbar(`Deleted "${sheet.folder.name}".`);
          } catch (error) {
            throw new Error(formatFriendlyError(error, 'Could not delete folder.'));
          }
        }}
      />

      <ConfirmSheet
        isOpen={sheet.kind === 'delete-deck'}
        title={sheet.kind === 'delete-deck' ? `Delete "${sheet.deck.name}"?` : 'Delete deck?'}
        message={
          sheet.kind === 'delete-deck'
            ? `This permanently deletes ${formatCount(getDeckCardCount(sheet.deck), 'flashcard')} inside this deck.`
            : ''
        }
        confirmLabel="Delete deck"
        pendingLabel="Deleting…"
        onClose={closeSheet}
        onConfirm={async () => {
          if (sheet.kind !== 'delete-deck') return;
          try {
            await deleteDeckCascade(uid, sheet.folderId, sheet.deck.id);
            setLibrary((prev) => deleteDeck(prev, sheet.folderId, sheet.deck.id));
            setSpecialCards((prev) => prev.filter((entry) => entry.deckId !== sheet.deck.id));
            if (route.view === 'deck' && route.deckId === sheet.deck.id) {
              navigateRoute({ view: 'folder', folderId: sheet.folderId }, 'back');
            }
            showSnackbar(`Deleted "${sheet.deck.name}".`);
          } catch (error) {
            throw new Error(formatFriendlyError(error, 'Could not delete deck.'));
          }
        }}
      />

      <ConfirmSheet
        isOpen={sheet.kind === 'delete-card'}
        title="Delete flashcard?"
        message={
          sheet.kind === 'delete-card'
            ? (() => {
                const rawLabel = sheet.card.question.trim();
                const displayLabel = rawLabel
                  ? `"${rawLabel.length > 72 ? `${rawLabel.slice(0, 72)}…` : rawLabel}"`
                  : 'this series flashcard';
                return `Remove ${displayLabel} from this deck?`;
              })()
            : ''
        }
        confirmLabel="Delete card"
        pendingLabel="Deleting…"
        onClose={closeSheet}
        onConfirm={async () => {
          if (sheet.kind !== 'delete-card') return;
          try {
            await deleteCardDoc(uid, sheet.folderId, sheet.deckId, sheet.card.id);
            setLibrary((prev) => {
              const next = deleteFlashcard(prev, sheet.folderId, sheet.deckId, sheet.card.id);
              return {
                ...next,
                folders: next.folders.map((folder) =>
                  folder.id !== sheet.folderId
                    ? folder
                    : {
                        ...folder,
                        decks: folder.decks.map((deck) =>
                          deck.id === sheet.deckId
                            ? { ...deck, cardCount: deck.cards.length }
                            : deck
                        ),
                      }
                ),
              };
            });
            setSpecialCards((prev) =>
              prev.filter((entry) => entry.card.id !== sheet.card.id)
            );
            showSnackbar('Flashcard deleted.');
          } catch (error) {
            throw new Error(formatFriendlyError(error, 'Could not delete flashcard.'));
          }
        }}
      />

      <ConfirmSheet
        isOpen={sheet.kind === 'confirm-sign-out'}
        title="Sign out?"
        message="You will need to sign in with Google again to access your folders, decks, and flashcards on this device."
        confirmLabel="Sign out"
        confirmIcon="logout"
        pendingLabel="Signing out…"
        onClose={closeSheet}
        onConfirm={handleSignOut}
      />
    </div>
  );
}

function formatFriendlyError(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed.error?.includes('Quota exceeded')) {
        return 'Daily database quota has been reached. Quota resets daily at midnight Pacific.';
      }
      if (parsed.error?.includes('permission') || parsed.error?.includes('PERMISSION_DENIED')) {
        return 'Permission denied. Please confirm you are signed in with a verified Google account.';
      }
    } catch {
      return error.message || fallback;
    }
  }
  return fallback;
}
