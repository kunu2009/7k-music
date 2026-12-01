/**
 * Phase 0 Dirty Dozen Security Test Matrix for /users/{userId}
 * Mirrors the exact invariants and volumetric caps enforced by firestore.rules
 * and firebase-blueprint.json.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  targetPath: string;
  authUid: string | null;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

const VALID_BASE_DOC: Record<string, unknown> = {
  uid: 'user_alice',
  hasCompletedOnboarding: true,
  selectedGenres: ['Pop', 'Indie'],
  seedArtists: [{ id: 'a1', name: 'Daft Punk' }],
  seedSongs: [{ id: 's1', title: 'Instant Crush', artist: 'Daft Punk' }],
  artistWeights: { 'Daft Punk': 10 },
  genreWeights: { Electronic: 8 },
  notInterestedIds: [],
  notInterestedChannels: [],
  favorites: [],
  playlists: [],
  wrappedPeriods: {},
  viewedWrappedPeriods: [],
  topTracks: [],
  preferences: {},
  clientUpdatedMs: 1700000000000,
  createdAt: '__SERVER_TIME__',
  updatedAt: '__SERVER_TIME__',
};

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated get on user profile',
    operation: 'get',
    targetPath: '/users/user_alice',
    authUid: null,
    emailVerified: false,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Blanket collection list scraping',
    operation: 'list',
    targetPath: '/users',
    authUid: 'user_alice',
    emailVerified: true,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-user profile read',
    operation: 'get',
    targetPath: '/users/user_alice',
    authUid: 'user_bob',
    emailVerified: true,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-user profile overwrite/create',
    operation: 'create',
    targetPath: '/users/user_alice',
    authUid: 'user_bob',
    emailVerified: true,
    payload: { ...VALID_BASE_DOC, uid: 'user_bob' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unverified email write attempt',
    operation: 'create',
    targetPath: '/users/user_alice',
    authUid: 'user_alice',
    emailVerified: false,
    payload: { ...VALID_BASE_DOC },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'UID body spoofing on create',
    operation: 'create',
    targetPath: '/users/user_bob',
    authUid: 'user_bob',
    emailVerified: true,
    payload: { ...VALID_BASE_DOC, uid: 'user_alice' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Shadow admin/PII ghost field injection',
    operation: 'create',
    targetPath: '/users/user_alice',
    authUid: 'user_alice',
    emailVerified: true,
    payload: { ...VALID_BASE_DOC, role: 'admin', email: 'leak@example.com' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Path variable poisoning beyond ID limits',
    operation: 'get',
    targetPath: `/users/${'a'.repeat(140)}$bad`,
    authUid: `${'a'.repeat(140)}$bad`,
    emailVerified: true,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client timestamp spoofing on create',
    operation: 'create',
    targetPath: '/users/user_alice',
    authUid: 'user_alice',
    emailVerified: true,
    payload: { ...VALID_BASE_DOC, createdAt: '2020-01-01T00:00:00.000Z' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable createdAt tampering on update',
    operation: 'update',
    targetPath: '/users/user_alice',
    authUid: 'user_alice',
    emailVerified: true,
    payload: { ...VALID_BASE_DOC, createdAt: '__DIFFERENT_TIME__' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized genre array resource exhaustion',
    operation: 'update',
    targetPath: '/users/user_alice',
    authUid: 'user_alice',
    emailVerified: true,
    payload: {
      ...VALID_BASE_DOC,
      selectedGenres: Array.from({ length: 35 }, (_, idx) => `Genre-${idx}`),
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Type poisoning on whitelisted update field',
    operation: 'update',
    targetPath: '/users/user_alice',
    authUid: 'user_alice',
    emailVerified: true,
    payload: {
      ...VALID_BASE_DOC,
      clientUpdatedMs: 'not-a-number',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
];

export const CLIENT_CAP_LIMITS = {
  MAX_GENRES: 30,
  MAX_SEED_ARTISTS: 40,
  MAX_SEED_SONGS: 50,
  MAX_ARTIST_WEIGHTS: 60,
  MAX_GENRE_WEIGHTS: 30,
  MAX_NOT_INTERESTED_IDS: 100,
  MAX_NOT_INTERESTED_CHANNELS: 60,
  MAX_FAVORITES: 150,
  MAX_PLAYLISTS: 30,
  MAX_VIEWED_WRAPPED: 36,
  MAX_TOP_TRACKS: 40,
  MAX_PREFERENCES_KEYS: 10,
} as const;
