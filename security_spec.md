# 7K Music Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document in `/users/{userId}` can only be read (`get`), created, updated, or deleted by the authenticated owner whose `request.auth.uid == userId` and whose email is verified (`request.auth.token.email_verified == true`).
2. **Zero Blanket Collection Enumeration**: `allow list` on `/users` is permanently disabled (`false`) to prevent user discovery or scraping.
3. **Zero PII Storage**: Email, phone number, address, and role/admin flags are forbidden inside `/users/{userId}` documents; only `uid` and bounded music taste/library state are permitted.
4. **Immutable Identity & Creation Timestamp**: `uid` must equal `request.auth.uid` on create and remain identical to `existing().uid` on update; `createdAt` must equal `request.time` on create and remain unchanged on update.
5. **Strict Server Temporal Integrity**: Both `createdAt` (on create) and `updatedAt` (on create & update) must strictly equal `request.time` (server timestamp).
6. **Bounded Resource Sizing ("Denial of Wallet" Protection)**: Every string, list, and map has explicit size caps aligned with `firebase-blueprint.json`. No arbitrary shadow keys are allowed on create (`keys().hasAll` + `keys().hasOnly`) or update (`affectedKeys().hasOnly`).

---

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read (`get`)**: Request `/users/alice123` with `auth = null` -> `PERMISSION_DENIED`.
2. **Blanket Collection List (`list`)**: Query `/users` even while signed in as a verified user -> `PERMISSION_DENIED`.
3. **Cross-User Read (`get`)**: Signed in as `bob456` requesting `/users/alice123` -> `PERMISSION_DENIED`.
4. **Cross-User Create (`create`)**: Signed in as `bob456` creating `/users/alice123` -> `PERMISSION_DENIED`.
5. **Unverified Email Write**: Signed in with `email_verified: false` attempting `create` or `update` on own doc -> `PERMISSION_DENIED`.
6. **UID Spoofing in Document Body**: Signed in as `bob456` writing `/users/bob456` with `{ uid: "alice123", ... }` -> `PERMISSION_DENIED`.
7. **Shadow / Ghost Field Injection**: Adding unexpected `"isAdmin": true` or `"email": "x@y.com"` during `create` or `update` -> `PERMISSION_DENIED`.
8. **Path ID Poisoning**: Attempting `get`/`create` on `/users/` + 200-char invalid ID containing `$` or `/` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Creating with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: Updating `uid` or `createdAt` on an existing `/users/{userId}` doc -> `PERMISSION_DENIED`.
11. **Oversized Array Exhaustion**: Passing `selectedGenres` of length 31+ or `favorites` of length 151+ -> `PERMISSION_DENIED`.
12. **Type Poisoning on Whitelisted Update Field**: Updating `clientUpdatedMs` to a string `"999"` or `favorites` to a map instead of a list -> `PERMISSION_DENIED`.
