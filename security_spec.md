# Memo Studio Security Specification

## 1. Data Invariants
1. Every `/users/{userId}` document stores private user PII (`email`) and may only be read, created, updated, or deleted by `request.auth.uid == userId` with a verified email (`request.auth.token.email_verified == true`) for writes/deletes.
2. Every memo under `/users/{userId}/memos/{memoId}` must have `ownerId == request.auth.uid == userId`, a valid parent `/users/{userId}` document (`exists()`), and server timestamps (`createdAt == request.time`, `updatedAt == request.time`).
3. Every attachment under `/users/{userId}/memos/{memoId}/attachments/{attachmentId}` (type `link`, `image`, `file`, or `audio`) must have `ownerId == request.auth.uid == userId`, `memoId == memoId`, and a valid parent memo document (`exists()`).
4. Immutable ownership & audit fields (`uid`, `ownerId`, `id`, `memoId`, `createdAt`) cannot be modified on update.
5. All IDs (`userId`, `memoId`, `attachmentId`) must match `^[a-zA-Z0-9_\-]+$` and stay `<= 128` characters.

## 2. The "Dirty Dozen" Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read of `/users/userA/memos/memo-1`.
2. Cross-user read of `/users/userA` by `userB`.
3. Cross-user list query on `/users/userA/memos` by `userB`.
4. Unverified email write (`email_verified: false`) creating `/users/userA`.
5. Identity spoofing: `userB` creating `/users/userA/memos/memo-1` with `ownerId: "userA"`.
6. Ghost/shadow field injection: creating a memo with extra `isAdmin: true`.
7. Update-gap immutable swap: updating a memo to change `ownerId` or `createdAt`.
8. Type/size poisoning: creating a memo with `body` exceeding 20,000 characters or `title` empty.
9. Path ID poisoning: creating `/users/userA/memos/../../../etc` or >128-char ID.
10. Client timestamp forgery: creating a memo with `createdAt` set to a past timestamp instead of `request.time`.
11. Unbounded collections array: updating `/users/userA` with 35 collection strings (>30).
12. Orphaned attachment write: creating `/users/userA/memos/nonexistent/attachments/att-1` when the parent memo does not exist.
13. Cross-user or unverified delete of `/users/userA` by `userB` or unverified `userA`.
