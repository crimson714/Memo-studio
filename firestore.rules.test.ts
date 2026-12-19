// Security Rule Verification Scenarios for Memo Studio
// Validates the 12 Dirty Dozen payloads against firestore.rules.

export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated read', path: '/users/userA/memos/memo-1', auth: null, op: 'get', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-user PII read', path: '/users/userA', auth: { uid: 'userB', email_verified: true }, op: 'get', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-user list query', path: '/users/userA/memos', auth: { uid: 'userB', email_verified: true }, op: 'list', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email write', path: '/users/userA', auth: { uid: 'userA', email_verified: false }, op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Owner spoofing on create', path: '/users/userB/memos/m1', auth: { uid: 'userB', email_verified: true }, op: 'create', payload: { ownerId: 'userA' }, expected: 'PERMISSION_DENIED' },
  { name: 'Shadow field injection', path: '/users/userA/memos/m1', auth: { uid: 'userA', email_verified: true }, op: 'create', payload: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: 'Immutable ownerId mutation', path: '/users/userA/memos/m1', auth: { uid: 'userA', email_verified: true }, op: 'update', payload: { ownerId: 'userB' }, expected: 'PERMISSION_DENIED' },
  { name: 'Body size poisoning (>20000)', path: '/users/userA/memos/m1', auth: { uid: 'userA', email_verified: true }, op: 'create', payload: { bodyLength: 25000 }, expected: 'PERMISSION_DENIED' },
  { name: 'Path ID poisoning', path: '/users/userA/memos/invalid.id!', auth: { uid: 'userA', email_verified: true }, op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Timestamp forgery', path: '/users/userA/memos/m1', auth: { uid: 'userA', email_verified: true }, op: 'create', payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: 'Unbounded collections (>30)', path: '/users/userA', auth: { uid: 'userA', email_verified: true }, op: 'update', payload: { collectionsCount: 35 }, expected: 'PERMISSION_DENIED' },
  { name: 'Orphaned attachment write', path: '/users/userA/memos/missing/attachments/a1', auth: { uid: 'userA', email_verified: true }, op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-user workspace delete', path: '/users/userA', auth: { uid: 'userB', email_verified: true }, op: 'delete', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified workspace delete', path: '/users/userA', auth: { uid: 'userA', email_verified: false }, op: 'delete', expected: 'PERMISSION_DENIED' },
];
