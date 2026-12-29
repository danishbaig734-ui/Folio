import type { Folder } from './flashcards';

const ACTIVE_FOLDER_STORAGE_PREFIX = 'folio_active_home_folder:';

function getSessionStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function getStorageKey(uid: string): string {
  return `${ACTIVE_FOLDER_STORAGE_PREFIX}${uid}`;
}

export function resolveFolderIndexById(
  folders: readonly Pick<Folder, 'id'>[],
  activeFolderId?: string | null
): number {
  if (!activeFolderId || folders.length === 0) return 0;
  const idx = folders.findIndex((folder) => folder.id === activeFolderId);
  return idx >= 0 ? idx : 0;
}

export function getStoredActiveFolderId(uid: string, storage?: Storage): string | null {
  if (!uid) return null;
  const target = getSessionStorage(storage);
  if (!target) return null;
  try {
    const value = target.getItem(getStorageKey(uid));
    return value && value.trim().length > 0 ? value : null;
  } catch {
    return null;
  }
}

export function saveActiveFolderId(
  uid: string,
  folderId: string | null,
  storage?: Storage
): void {
  if (!uid) return;
  const target = getSessionStorage(storage);
  if (!target) return;
  try {
    if (folderId) {
      target.setItem(getStorageKey(uid), folderId);
    } else {
      target.removeItem(getStorageKey(uid));
    }
  } catch {
    // Ignore storage write errors in restricted environments.
  }
}

export function clearStoredActiveFolderId(uid?: string | null, storage?: Storage): void {
  if (!uid) return;
  const target = getSessionStorage(storage);
  if (!target) return;
  try {
    target.removeItem(getStorageKey(uid));
  } catch {
    // Ignore storage remove errors in restricted environments.
  }
}
