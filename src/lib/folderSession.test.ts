import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearStoredActiveFolderId,
  getStoredActiveFolderId,
  resolveFolderIndexById,
  saveActiveFolderId,
} from './folderSession';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test('resolveFolderIndexById returns matching folder index or falls back to 0', () => {
  const folders = [{ id: 'f-1' }, { id: 'f-2' }, { id: 'f-3' }];

  assert.equal(resolveFolderIndexById(folders, 'f-2'), 1);
  assert.equal(resolveFolderIndexById(folders, 'f-3'), 2);
  assert.equal(resolveFolderIndexById(folders, 'f-1'), 0);
  assert.equal(resolveFolderIndexById(folders, 'missing'), 0);
  assert.equal(resolveFolderIndexById(folders, null), 0);
  assert.equal(resolveFolderIndexById([], 'f-2'), 0);
});

test('sessionStorage helpers store, read, and clear active folder IDs scoped by uid', () => {
  const storage = createMemoryStorage();

  assert.equal(getStoredActiveFolderId('user-1', storage), null);

  saveActiveFolderId('user-1', 'folder-bio', storage);
  saveActiveFolderId('user-2', 'folder-hist', storage);

  assert.equal(getStoredActiveFolderId('user-1', storage), 'folder-bio');
  assert.equal(getStoredActiveFolderId('user-2', storage), 'folder-hist');

  saveActiveFolderId('user-1', null, storage);
  assert.equal(getStoredActiveFolderId('user-1', storage), null);
  assert.equal(getStoredActiveFolderId('user-2', storage), 'folder-hist');

  clearStoredActiveFolderId('user-2', storage);
  assert.equal(getStoredActiveFolderId('user-2', storage), null);
});

test('sessionStorage helpers fail safely when storage throws', () => {
  const brokenStorage = {
    get length() {
      return 0;
    },
    clear() {
      throw new Error('blocked');
    },
    getItem() {
      throw new Error('blocked');
    },
    key() {
      return null;
    },
    removeItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  } satisfies Storage;

  assert.doesNotThrow(() => saveActiveFolderId('user-1', 'folder-1', brokenStorage));
  assert.equal(getStoredActiveFolderId('user-1', brokenStorage), null);
  assert.doesNotThrow(() => clearStoredActiveFolderId('user-1', brokenStorage));
});
