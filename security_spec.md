# Security Specification — Folio Firestore Rules

## 1. Data Invariants

1. **Strict Per-User Isolation**: Every folder, deck, and flashcard lives under `/users/{userId}/...`, where `{userId}` must equal `request.auth.uid` and the document's `ownerId` must equal `request.auth.uid`.
2. **Email Verification**: All reads and writes require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Referential Integrity**:
   - A deck at `/users/{userId}/folders/{folderId}/decks/{deckId}` must have `folderId == folderId` and its parent folder must exist on create (`exists(...)`).
   - A flashcard at `/users/{userId}/folders/{folderId}/decks/{deckId}/cards/{cardId}` must have `folderId == folderId`, `deckId == deckId`, and its parent deck must exist on create (`exists(...)`).
4. **Immutable Ownership & Provenance**: On update, `ownerId`, `folderId` (on decks/cards), `deckId` (on cards), and `createdAt` cannot change.
5. **Server Timestamps**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
6. **Strict Schema & Bounds**: Every document enforces `hasAll` and `hasOnly` on create, `affectedKeys().hasOnly(...)` on update, exact field types, and `size()` bounds matching `firebase-blueprint.json`:
   - `ownerId`, `folderId`, `deckId`, path IDs: `^[a-zA-Z0-9_\-]+$`, length `1..128`
   - `name`: string, length `1..80`
   - `description`: string, length `0..200`
   - `iconType`: string, enum `['material', 'emoji', 'ascii']`
   - `iconValue`: string, length `1..40` (matches `^[a-z0-9_]+$` when `iconType == 'material'`)
   - `question`: string, length `0..5000` (`>= 1` when `cardType != 'series'`)
   - `answer`: string, length `0..10000` (`>= 1` when `cardType != 'series'`, `cardType != 'fillin'`, and `cardType != 'multi'`)
   - `cardType`: optional string in `['standard', 'yesno', 'series', 'fillin', 'multi']`
   - `seriesItems`: list of `2..50` non-empty strings (max `200` chars each) when `cardType == 'series'`; empty list otherwise
   - `questionSmiles`, `answerSmiles`: optional string, length `0..1000`
7. **Default Deny**: Catch-all rule denies all other paths.
8. **Scoped Collection Group List**: `collectionGroup('cards')` list queries require `isVerified()` and `existing().ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Malicious Payloads (All Must Fail with `PERMISSION_DENIED`)

1. **Unauthenticated folder read**: `GET /users/alice/folders/f1` with `auth: null`.
2. **Cross-user folder list**: Bob (`uid: "bob"`) runs `LIST /users/alice/folders`.
3. **Unverified email write**: Alice (`uid: "alice", email_verified: false`) creates `/users/alice/folders/f1`.
4. **Owner spoofing on create**: Alice creates `/users/alice/folders/f1` with `{ ownerId: "bob", ... }`.
5. **Shadow/ghost field on create**: Alice creates `/users/alice/folders/f1` with extra key `{ isAdmin: true }`.
6. **ID poisoning**: Alice creates `/users/alice/folders/bad$id!with*spaces` or a 200-char ID.
7. **Oversized string poisoning**: Alice creates a folder with `name` of 81 chars or `description` of 201 chars.
8. **Client-forged timestamp**: Alice creates a folder with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
9. **Immutable field mutation on update**: Alice updates folder `f1` attempting to change `ownerId` or `createdAt`.
10. **Shadow field on update**: Alice updates card `c1` with `{ question: "Updated?", injected: "evil" }`.
11. **Orphaned deck create**: Alice creates `/users/alice/folders/missing/decks/d1` where `folders/missing` does not exist.
12. **Cross-user deck/card write or collectionGroup scrape**: Bob tries to `UPDATE` or `DELETE` `/users/alice/folders/f1/decks/d1/cards/c1` or run a `collectionGroup('cards')` query without `where('ownerId', '==', 'bob')`.

## 3. Master Relationship Map

- Master root per user: `/users/{userId}` (derived from Firebase Auth UID).
- Folders: `/users/{userId}/folders/{folderId}` (owned by `userId` / `ownerId`).
- Decks: `/users/{userId}/folders/{folderId}/decks/{deckId}` (parent folder checked with `exists()` on create, owned by `userId` / `ownerId`).
- Cards: `/users/{userId}/folders/{folderId}/decks/{deckId}/cards/{cardId}` (parent deck checked with `exists()` on create, owned by `userId` / `ownerId`, also readable via `collectionGroup('cards')` scoped by `ownerId == request.auth.uid`).
