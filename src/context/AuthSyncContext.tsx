import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import { auth, googleProvider, readCloudProfileOnce, writeCloudProfileCompact } from '@/lib/firebase';
import { getTasteProfile, mergeTasteProfiles } from '@/utils/personalization';
import {
  getListeningBuckets,
  getTopTrackEntries,
  getViewedWrappedPeriods,
  mergeTopTrackEntries,
  mergeWrappedBuckets,
} from '@/utils/wrappedStats';
import { storage } from '@/utils/storage';
import { emitAppNotice } from '@/utils/appNotice';
import { UserPreferencesSnapshot } from '@/types';

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error';

interface AuthSyncContextType {
  user: User | null;
  authReady: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  syncNow: () => Promise<void>;
  pullFromCloud: () => Promise<void>;
}

const AuthSyncContext = createContext<AuthSyncContextType | undefined>(undefined);

// eslint-disable-next-line react-refresh/only-export-components
export function useAuthSync() {
  const ctx = useContext(AuthSyncContext);
  if (!ctx) {
    throw new Error('useAuthSync must be used within AuthSyncProvider');
  }
  return ctx;
}

const SYNC_DEBOUNCE_MS = 14000; // Ultra-low quota: batch edits into a single write after 14s
const PREFS_UPDATED_KEY = '7k-prefs-updated-at';

function collectLocalPreferences(): UserPreferencesSnapshot {
  try {
    const rawNav = localStorage.getItem('7k-nav-mode-v1');
    const rawStage = localStorage.getItem('player.stageHardwareMode');
    const rawQuality = localStorage.getItem('player.videoQuality');
    const rawDataSaver = localStorage.getItem('player.dataSaver');
    const rawRadio = localStorage.getItem('player.radioAutoplay');
    const rawUpdated = localStorage.getItem(PREFS_UPDATED_KEY);

    return {
      navMode: rawNav === 'sidebar' ? 'sidebar' : 'bar',
      stageMode:
        rawStage === 'vinyl' || rawStage === 'cd' || rawStage === 'video' || rawStage === 'cover'
          ? rawStage
          : 'cover',
      videoQuality: rawQuality || 'auto',
      dataSaver: rawDataSaver === 'true',
      radioAutoplay: rawRadio === null ? true : rawRadio === 'true',
      updatedAt: rawUpdated ? parseInt(rawUpdated, 10) || 0 : 0,
    };
  } catch {
    return {
      navMode: 'bar',
      stageMode: 'cover',
      videoQuality: 'auto',
      dataSaver: false,
      radioAutoplay: true,
      updatedAt: 0,
    };
  }
}

function applyCloudPreferencesIfNewer(
  cloudPrefs: UserPreferencesSnapshot | undefined,
  fallbackUpdatedMs: number
) {
  if (!cloudPrefs || typeof cloudPrefs !== 'object') return;
  try {
    const localUpdated = parseInt(localStorage.getItem(PREFS_UPDATED_KEY) || '0', 10) || 0;
    const remoteUpdated =
      typeof cloudPrefs.updatedAt === 'number' && cloudPrefs.updatedAt > 0
        ? cloudPrefs.updatedAt
        : fallbackUpdatedMs || 0;

    if (localUpdated > 0 && remoteUpdated <= localUpdated) {
      return;
    }

    if (cloudPrefs.navMode === 'bar' || cloudPrefs.navMode === 'sidebar') {
      localStorage.setItem('7k-nav-mode-v1', cloudPrefs.navMode);
    }
    if (
      cloudPrefs.stageMode === 'cover' ||
      cloudPrefs.stageMode === 'vinyl' ||
      cloudPrefs.stageMode === 'cd' ||
      cloudPrefs.stageMode === 'video'
    ) {
      localStorage.setItem('player.stageHardwareMode', cloudPrefs.stageMode);
    }
    if (typeof cloudPrefs.videoQuality === 'string' && cloudPrefs.videoQuality) {
      localStorage.setItem('player.videoQuality', cloudPrefs.videoQuality);
    }
    if (typeof cloudPrefs.dataSaver === 'boolean') {
      localStorage.setItem('player.dataSaver', cloudPrefs.dataSaver ? 'true' : 'false');
    }
    if (typeof cloudPrefs.radioAutoplay === 'boolean') {
      localStorage.setItem('player.radioAutoplay', cloudPrefs.radioAutoplay ? 'true' : 'false');
    }
    if (remoteUpdated > 0) {
      localStorage.setItem(PREFS_UPDATED_KEY, String(remoteUpdated));
    }
  } catch {
    // Ignore storage errors
  }
}

export const AuthSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem('7k-last-synced-at');
      return raw ? parseInt(raw, 10) || null : null;
    } catch {
      return null;
    }
  });

  const remoteDocExistsRef = useRef(false);
  const dirtyRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const isFlushingRef = useRef(false);

  const flushUpload = useCallback(async (targetUser: User) => {
    if (isFlushingRef.current) return;
    isFlushingRef.current = true;
    setSyncStatus('syncing');

    try {
      const [favorites, playlists] = await Promise.all([
        storage.getFavorites(),
        storage.getPlaylists(),
      ]);
      const tasteProfile = getTasteProfile();
      const wrappedPeriods = getListeningBuckets();
      const viewedWrappedPeriods = getViewedWrappedPeriods();
      const topTracks = getTopTrackEntries();
      const preferences = collectLocalPreferences();

      await writeCloudProfileCompact(
        targetUser.uid,
        {
          tasteProfile,
          favorites,
          playlists,
          wrappedPeriods,
          viewedWrappedPeriods,
          topTracks,
          preferences,
          clientUpdatedMs: Date.now(),
        },
        remoteDocExistsRef.current
      );

      remoteDocExistsRef.current = true;
      dirtyRef.current = false;
      const now = Date.now();
      setLastSyncedAt(now);
      try {
        localStorage.setItem('7k-last-synced-at', String(now));
      } catch {
        // ignore
      }
      setSyncStatus('synced');
    } catch (error) {
      console.error('Cloud sync write error:', error);
      setSyncStatus('error');
    } finally {
      isFlushingRef.current = false;
    }
  }, []);

  const pullAndMergeOnce = useCallback(
    async (targetUser: User) => {
      setSyncStatus('syncing');
      try {
        const cloud = await readCloudProfileOnce(targetUser.uid);

        if (!cloud) {
          remoteDocExistsRef.current = false;
          // First login on this account: seed compact doc if local has taste, top tracks, or library items
          const [favorites, playlists] = await Promise.all([
            storage.getFavorites(),
            storage.getPlaylists(),
          ]);
          const taste = getTasteProfile();
          const topTracks = getTopTrackEntries();
          if (
            taste.hasCompletedOnboarding ||
            favorites.length > 0 ||
            playlists.length > 0 ||
            topTracks.length > 0
          ) {
            await flushUpload(targetUser);
          } else {
            setSyncStatus('synced');
          }
          return;
        }

        remoteDocExistsRef.current = true;

        // 1. Merge taste profile cleanly
        const localTaste = getTasteProfile();
        mergeTasteProfiles(localTaste, {
          hasCompletedOnboarding: cloud.hasCompletedOnboarding,
          selectedGenres: cloud.selectedGenres,
          seedArtists: cloud.seedArtists,
          seedSongs: cloud.seedSongs,
          artistWeights: cloud.artistWeights,
          genreWeights: cloud.genreWeights,
          notInterestedIds: cloud.notInterestedIds,
          notInterestedChannels: cloud.notInterestedChannels,
          updatedAt: cloud.clientUpdatedMs,
        });

        // 2. Merge Wrapped stats & viewed periods cleanly
        if (cloud.wrappedPeriods) {
          mergeWrappedBuckets(getListeningBuckets(), cloud.wrappedPeriods);
        }
        if (Array.isArray(cloud.viewedWrappedPeriods) && cloud.viewedWrappedPeriods.length > 0) {
          const mergedViewed = [...new Set([...getViewedWrappedPeriods(), ...cloud.viewedWrappedPeriods])].slice(-36);
          localStorage.setItem('7k-viewed-wrapped-v1', JSON.stringify(mergedViewed));
        }

        // 3. Merge Top 10 play rankings across devices
        if (Array.isArray(cloud.topTracks)) {
          mergeTopTrackEntries(getTopTrackEntries(), cloud.topTracks);
        }

        // 4. Apply user preferences if cloud copy is newer
        applyCloudPreferencesIfNewer(cloud.preferences, cloud.clientUpdatedMs);

        // 5. Merge Favorites union (preserving existing without overwrite)
        const localFavs = await storage.getFavorites();
        const localFavIds = new Set(localFavs.map((v) => v.id));
        for (const fav of cloud.favorites || []) {
          if (fav?.id && !localFavIds.has(fav.id)) {
            await storage.addToFavorites(fav).catch(() => {});
          }
        }

        // 6. Merge Playlists by ID, overwriting local only when cloud copy is newer
        const localPlaylists = await storage.getPlaylists();
        const localById = new Map(localPlaylists.map((p) => [p.id, p]));
        for (const pl of cloud.playlists || []) {
          if (!pl?.id) continue;
          const existingLocal = localById.get(pl.id);
          if (!existingLocal) {
            await storage.updatePlaylist(pl).catch(() => {});
          } else {
            const remoteUpdatedMs = Date.parse(pl.updatedAt || '') || 0;
            const localUpdatedMs = Date.parse(existingLocal.updatedAt || '') || 0;
            if (remoteUpdatedMs > localUpdatedMs) {
              await storage.updatePlaylist(pl).catch(() => {});
            }
          }
        }

        window.dispatchEvent(new CustomEvent('7k-library-synced'));
        window.dispatchEvent(new CustomEvent('7k-taste-updated'));
        window.dispatchEvent(new CustomEvent('7k-top-ten-updated'));
        window.dispatchEvent(new CustomEvent('7k-settings-updated'));

        const now = Date.now();
        setLastSyncedAt(now);
        localStorage.setItem('7k-last-synced-at', String(now));
        setSyncStatus('synced');
      } catch (error) {
        console.error('Cloud initial pull failed:', error);
        setSyncStatus('error');
      }
    },
    [flushUpload]
  );

  useEffect(() => {
    void getRedirectResult(auth).catch((error) => {
      console.warn('Redirect sign-in check:', error);
    });

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser) {
        void pullAndMergeOnce(nextUser);
      } else {
        remoteDocExistsRef.current = false;
        setSyncStatus('local');
      }
    });

    return () => unsubscribe();
  }, [pullAndMergeOnce]);

  useEffect(() => {
    const handleDirty = () => {
      if (!user) return;
      dirtyRef.current = true;
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        if (dirtyRef.current && user) {
          void flushUpload(user);
        }
      }, SYNC_DEBOUNCE_MS);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && dirtyRef.current && user) {
        void flushUpload(user);
      }
    };

    window.addEventListener('7k-sync-dirty', handleDirty);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('7k-sync-dirty', handleDirty);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [user, flushUpload]);

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      emitAppNotice('Signed in with Google. Syncing profile, preferences & rankings…');
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code)
          : '';
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectError) {
          console.error('Google redirect Sign-In failed:', redirectError);
        }
      }
      console.error('Google Sign-In failed:', error);
      emitAppNotice('Google Sign-In was cancelled or blocked.');
    }
  }, []);

  const signOutUser = useCallback(async () => {
    if (dirtyRef.current && user) {
      await flushUpload(user);
    }
    await signOut(auth);
    emitAppNotice('Signed out. Local listening mode active.');
  }, [user, flushUpload]);

  const syncNow = useCallback(async () => {
    if (!user) return;
    await flushUpload(user);
    emitAppNotice('Account info, preferences & Top 10 synced to cloud.');
  }, [user, flushUpload]);

  const pullFromCloud = useCallback(async () => {
    if (!user) return;
    await pullAndMergeOnce(user);
    emitAppNotice('Latest cloud snapshot applied.');
  }, [user, pullAndMergeOnce]);

  return (
    <AuthSyncContext.Provider
      value={{
        user,
        authReady,
        syncStatus,
        lastSyncedAt,
        signInWithGoogle,
        signOutUser,
        syncNow,
        pullFromCloud,
      }}
    >
      {children}
    </AuthSyncContext.Provider>
  );
};
