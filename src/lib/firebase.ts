import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  PeriodListeningBucket,
  Playlist,
  TasteProfile,
  TopTrackEntry,
  UserPreferencesSnapshot,
  YouTubeVideo,
} from '@/types';

const app = initializeApp(firebaseConfig);

function createFirestoreClient() {
  if (typeof window !== 'undefined') {
    try {
      return initializeFirestore(
        app,
        { experimentalForceLongPolling: true },
        firebaseConfig.firestoreDatabaseId
      );
    } catch {
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }
  return getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

export const db = createFirestoreClient();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export interface CloudUserProfileDoc {
  uid: string;
  hasCompletedOnboarding: boolean;
  selectedGenres: string[];
  seedArtists: TasteProfile['seedArtists'];
  seedSongs: TasteProfile['seedSongs'];
  artistWeights: Record<string, number>;
  genreWeights: Record<string, number>;
  notInterestedIds: string[];
  notInterestedChannels: string[];
  favorites: YouTubeVideo[];
  playlists: Playlist[];
  wrappedPeriods: Record<string, PeriodListeningBucket>;
  viewedWrappedPeriods: string[];
  topTracks?: TopTrackEntry[];
  preferences?: UserPreferencesSnapshot;
  clientUpdatedMs: number;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

function compactVideoForCloud(video: YouTubeVideo): YouTubeVideo {
  return {
    id: video.id,
    title: video.title.slice(0, 140),
    channelTitle: video.channelTitle.slice(0, 100),
    thumbnails: {
      default: video.thumbnails.default || '',
      medium: video.thumbnails.medium || '',
      high: video.thumbnails.high || '',
    },
    publishedAt: video.publishedAt || '',
    duration: video.duration || 'PT0S',
  };
}

export interface CompactSyncInput {
  tasteProfile: TasteProfile;
  favorites: YouTubeVideo[];
  playlists: Playlist[];
  wrappedPeriods: Record<string, PeriodListeningBucket>;
  viewedWrappedPeriods: string[];
  topTracks: TopTrackEntry[];
  preferences: UserPreferencesSnapshot;
  clientUpdatedMs: number;
}

function sanitizeMutableFields(data: CompactSyncInput) {
  const { tasteProfile } = data;

  const topArtistWeights = Object.fromEntries(
    Object.entries(tasteProfile.artistWeights || {})
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
      .slice(0, 60)
  );
  const topGenreWeights = Object.fromEntries(
    Object.entries(tasteProfile.genreWeights || {})
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
      .slice(0, 30)
  );

  const compactWrappedEntries = Object.entries(data.wrappedPeriods || {})
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-18);

  const cleanTopTracks: TopTrackEntry[] = (data.topTracks || [])
    .filter((entry) => entry?.video?.id)
    .slice(0, 40)
    .map((entry) => ({
      video: compactVideoForCloud(entry.video),
      plays: Math.max(0, Math.round(entry.plays || 0)),
      seconds: Math.max(0, Math.round(entry.seconds || 0)),
      lastPlayedAt: Math.max(0, Math.round(entry.lastPlayedAt || 0)),
    }));

  const rawPrefs = data.preferences || {};
  const cleanPreferences: UserPreferencesSnapshot = {
    navMode: rawPrefs.navMode === 'sidebar' ? 'sidebar' : 'bar',
    stageMode:
      rawPrefs.stageMode === 'vinyl' ||
      rawPrefs.stageMode === 'cd' ||
      rawPrefs.stageMode === 'video' ||
      rawPrefs.stageMode === 'cover'
        ? rawPrefs.stageMode
        : 'cover',
    videoQuality: typeof rawPrefs.videoQuality === 'string' ? rawPrefs.videoQuality.slice(0, 24) : 'auto',
    dataSaver: Boolean(rawPrefs.dataSaver),
    radioAutoplay: rawPrefs.radioAutoplay !== false,
    updatedAt: Math.max(0, Math.round(rawPrefs.updatedAt || Date.now())),
  };

  return {
    hasCompletedOnboarding: !!tasteProfile.hasCompletedOnboarding,
    selectedGenres: (tasteProfile.selectedGenres || []).map((g) => g.slice(0, 100)).slice(0, 30),
    seedArtists: (tasteProfile.seedArtists || []).slice(0, 40).map((a) => ({
      id: a.id,
      name: a.name.slice(0, 120),
      genre: a.genre?.slice(0, 80) || 'Music',
      artwork: a.artwork || '',
    })),
    seedSongs: (tasteProfile.seedSongs || []).slice(0, 50).map((s) => ({
      id: s.id,
      title: s.title.slice(0, 140),
      artist: s.artist.slice(0, 120),
      genre: s.genre?.slice(0, 80) || 'Music',
      artwork: s.artwork || '',
    })),
    artistWeights: topArtistWeights,
    genreWeights: topGenreWeights,
    notInterestedIds: (tasteProfile.notInterestedIds || []).map((v) => v.slice(0, 64)).slice(-100),
    notInterestedChannels: (tasteProfile.notInterestedChannels || []).map((v) => v.slice(0, 120)).slice(-60),
    favorites: (data.favorites || []).slice(0, 150).map(compactVideoForCloud),
    playlists: (data.playlists || []).slice(0, 30).map((pl) => ({
      id: pl.id,
      name: pl.name.slice(0, 100),
      videos: (pl.videos || []).slice(0, 80).map(compactVideoForCloud),
      order: pl.order ?? 0,
      createdAt: pl.createdAt,
      updatedAt: pl.updatedAt,
    })),
    wrappedPeriods: Object.fromEntries(compactWrappedEntries),
    viewedWrappedPeriods: (data.viewedWrappedPeriods || []).map((v) => v.slice(0, 32)).slice(-36),
    topTracks: cleanTopTracks,
    preferences: cleanPreferences,
    clientUpdatedMs: Math.max(0, Math.round(data.clientUpdatedMs)),
    updatedAt: serverTimestamp(),
  };
}

export async function readCloudProfileOnce(uid: string): Promise<CloudUserProfileDoc | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as CloudUserProfileDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function writeCloudProfileCompact(
  uid: string,
  data: CompactSyncInput,
  docExists: boolean
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const mutableFields = sanitizeMutableFields(data);
    if (docExists) {
      await updateDoc(doc(db, 'users', uid), mutableFields);
    } else {
      const createPayload: CloudUserProfileDoc = {
        uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'users', uid), createPayload);
    }
  } catch (error) {
    handleFirestoreError(error, docExists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}
