import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleProvider, readCloudProfileOnce, writeCloudProfileCompact } from '@/lib/firebase';
import { getTasteProfile, mergeTasteProfiles } from '@/utils/personalization';
import {
  getListeningBuckets,
  getViewedWrappedPeriods,
  mergeWrappedBuckets,
} from '@/utils/wrappedStats';
import { storage } from '@/utils/storage';
import { emitAppNotice } from '@/utils/appNotice';

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error';

interface AuthSyncContextType {
  user: User | null;
  authReady: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  syncNow: () => Promise<void>;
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

      await writeCloudProfileCompact(
        targetUser.uid,
        {
          tasteProfile,
          favorites,
          playlists,
          wrappedPeriods,
          viewedWrappedPeriods,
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
          // First login on this account: seed compact doc if local has taste or library items
          const [favorites, playlists] = await Promise.all([
            storage.getFavorites(),
            storage.getPlaylists(),
          ]);
          const taste = getTasteProfile();
          if (taste.hasCompletedOnboarding || favorites.length > 0 || playlists.length > 0) {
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

        // 3. Merge Favorites union (preserving existing without overwrite)
        const localFavs = await storage.getFavorites();
        const localFavIds = new Set(localFavs.map((v) => v.id));
        for (const fav of cloud.favorites || []) {
          if (fav?.id && !localFavIds.has(fav.id)) {
            await storage.addToFavorites(fav).catch(() => {});
          }
        }

        // 4. Merge Playlists union by ID
        const localPlaylists = await storage.getPlaylists();
        const localPlIds = new Set(localPlaylists.map((p) => p.id));
        for (const pl of cloud.playlists || []) {
          if (pl?.id && !localPlIds.has(pl.id)) {
            await storage.updatePlaylist(pl).catch(() => {});
          }
        }

        window.dispatchEvent(new CustomEvent('7k-library-synced'));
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
      emitAppNotice('Signed in with Google. Syncing taste profile…');
    } catch (error) {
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
    emitAppNotice('Profile synced to your Google account.');
  }, [user, flushUpload]);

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
      }}
    >
      {children}
    </AuthSyncContext.Provider>
  );
};
