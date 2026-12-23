# NOVA AI — Firestore Security Specification

## 1. Data Invariants
1. A user profile at `/users/{userId}` can only be read by its owner (`request.auth.uid == userId`) or a verified admin (`isAdmin()`).
2. Self-assigned admin escalation is impossible: a non-admin creating `/users/{userId}` must have `role == 'user'`, and updating `/users/{userId}` cannot alter `role` or `uid` or `createdAt`.
3. Every conversation (`/users/{userId}/conversations/{conversationId}`) requires `ownerId == userId` and `userId == request.auth.uid` (or `isAdmin()`).
4. Every message inside a conversation validates the parent conversation exists and belongs to `request.auth.uid` via `get()`.
5. Image history records contain only compact metadata (no multi-MB base64 images) and are strictly scoped to `ownerId == userId`.
6. Every document ID path variable is guarded by `isValidId()` (`^[a-zA-Z0-9_\-]+$`, length `<= 128`).
7. All timestamps (`createdAt`, `updatedAt`) are strictly validated against `request.time`.
8. Unverified email tokens cannot claim admin status (`request.auth.token.email_verified == true` is mandatory).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-user profile read**: User B attempts `get /users/userA`. Expected: `PERMISSION_DENIED`.
2. **Self-assigned admin role on create**: User A creates `/users/userA` with `{ role: "admin" }`. Expected: `PERMISSION_DENIED`.
3. **Role elevation on update**: User A updates `/users/userA` with `{ role: "admin" }`. Expected: `PERMISSION_DENIED`.
4. **Shadow ghost field**: User A creates `/users/userA/conversations/c1` with extra key `{ isPinnedByAdmin: true }`. Expected: `PERMISSION_DENIED`.
5. **Owner spoofing**: User A creates `/users/userA/conversations/c1` with `{ ownerId: "userB" }`. Expected: `PERMISSION_DENIED`.
6. **Blanket list scraping**: User B attempts `list /users/userA/conversations`. Expected: `PERMISSION_DENIED`.
7. **Unverified admin email spoof**: Attacker with `email: "adam776432@gmail.com"` and `email_verified: false` attempts to write `/appConfig/public`. Expected: `PERMISSION_DENIED`.
8. **ID poisoning**: User A creates `/users/userA/conversations/<1500-char-id>`. Expected: `PERMISSION_DENIED`.
9. **Oversized prompt DoS**: User A creates `/users/userA/imageHistory/i1` with a 50,000-char `prompt`. Expected: `PERMISSION_DENIED`.
10. **Forged timestamp**: User A creates `/users/userA/conversations/c1` with `createdAt: Timestamp(2020-01-01)`. Expected: `PERMISSION_DENIED`.
11. **Orphaned message**: User A creates `/users/userA/conversations/nonexistent/messages/m1`. Expected: `PERMISSION_DENIED`.
12. **Immutable owner mutation**: User A updates `/users/userA/conversations/c1` changing `ownerId`. Expected: `PERMISSION_DENIED`.
