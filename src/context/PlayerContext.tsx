import React, { useState, createContext, useContext, useRef, useEffect, useCallback } from 'react';
import { PlaybackSpeed, PlayerStatus, SleepTimerMode, YouTubeVideo } from '@/types';
import { useYouTubePlayer } from '@/hooks/useYouTubePlayer';
import { storage } from '@/utils/storage';
import { youtubeApi } from '@/utils/youtube';
import {
  extractPrimaryArtistName,
  getTasteProfile,
  isTrackHidden,
  recordTrackSignal,
} from '@/utils/personalization';
import { recordListeningProgress } from '@/utils/wrappedStats';
import { unlockMediaAudioSession } from '@/utils/mediaSessionAnchor';
import { isAndroidNativeWrapper } from '@/utils/androidBridge';

const PLAYER_PERSISTENCE_KEY = 'player-state-v1';
const RADIO_PREF_KEY = 'player.radioAutoplay';

interface PersistedPlayerState {
  currentVideo: YouTubeVideo | null;
  queue: YouTubeVideo[];
  currentIndex: number;
  currentTime: number;
  repeat: 'off' | 'one' | 'all';
  shuffle: boolean;
  isMuted: boolean;
}

interface PlayerContextType {
  currentVideo: YouTubeVideo | null;
  queue: YouTubeVideo[];
  currentIndex: number;
  apiReady: boolean;
  isReady: boolean;
  playerStatus: PlayerStatus;
  playerErrorCode: number | null;
  playerNotice: string | null;
  isPlaying: boolean;
  wantsPlayback: boolean;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeat: 'off' | 'one' | 'all';
  playbackRate: PlaybackSpeed;
  sleepTimerMode: SleepTimerMode;
  sleepRemainingSeconds: number | null;
  radioAutoplay: boolean;
  radioLoading: boolean;
  isQueueOpen: boolean;
  playVideo: (video: YouTubeVideo, queue?: YouTubeVideo[]) => void;
  playFromQueue: (index: number) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  clearUpcomingQueue: () => void;
  startRadioFromTrack: (video: YouTubeVideo) => Promise<void>;
  playPause: () => void;
  playDirect: () => void;
  pauseDirect: () => void;
  next: () => void;
  previous: () => void;
  seekTo: (time: number) => void;
  toggleMute: () => void;
  isMuted: boolean;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  cyclePlayMode: () => void;
  setPlaybackRate: (rate: PlaybackSpeed) => void;
  setSleepTimerMode: (mode: SleepTimerMode) => void;
  toggleRadioAutoplay: () => void;
  addToQueue: (video: YouTubeVideo) => void;
  addToQueueNext: (video: YouTubeVideo) => void;
  initPlayer: (elementId: string) => void;
  openQueue: () => void;
  closeQueue: () => void;
  toggleQueue: () => void;
}

const PlayerContext = createContext<PlayerContextType | undefined>(undefined);

// eslint-disable-next-line react-refresh/only-export-components
export const usePlayer = () => {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error('usePlayer must be used within PlayerProvider');
  }
  return context;
};

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentVideo, setCurrentVideo] = useState<YouTubeVideo | null>(null);
  const [queue, setQueue] = useState<YouTubeVideo[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<'off' | 'one' | 'all'>('off');
  const [shuffledQueue, setShuffledQueue] = useState<YouTubeVideo[]>([]);
  const [playerNotice, setPlayerNotice] = useState<string | null>(null);
  const [sleepTimerMode, setSleepTimerModeState] = useState<SleepTimerMode>('off');
  const [sleepRemainingSeconds, setSleepRemainingSeconds] = useState<number | null>(null);
  const [radioAutoplay, setRadioAutoplay] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(RADIO_PREF_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [radioLoading, setRadioLoading] = useState(false);
  const [isQueueOpen, setIsQueueOpen] = useState(false);

  const pendingResumeRef = useRef<{ video: YouTubeVideo; seekTime: number } | null>(null);
  const hasRestoredStateRef = useRef(false);
  const trackStartTsRef = useRef<number>(0);
  const unrecordedSecondsRef = useRef<number>(0);
  const activeVideoRef = useRef<YouTubeVideo | null>(null);
  const radioRequestLockRef = useRef<boolean>(false);
  const lastPersistTsRef = useRef<number>(0);
  const currentTimeRef = useRef<number>(0);
  const fallbackTriedIdsRef = useRef<Set<string>>(new Set());
  const recoveringErrorRef = useRef<boolean>(false);

  useEffect(() => {
    activeVideoRef.current = currentVideo;
  }, [currentVideo]);

  const flushListeningAccumulator = useCallback((videoOverride?: YouTubeVideo | null) => {
    const target = videoOverride || activeVideoRef.current;
    if (!target || unrecordedSecondsRef.current <= 0) return;
    recordListeningProgress(target, unrecordedSecondsRef.current);
    unrecordedSecondsRef.current = 0;
  }, []);

  const commitTransitionSignals = useCallback(
    (outgoing: YouTubeVideo | null, trackDuration: number, completedNaturally: boolean) => {
      if (!outgoing) return;
      flushListeningAccumulator(outgoing);
      const listenedSec = trackStartTsRef.current
        ? (Date.now() - trackStartTsRef.current) / 1000
        : 0;

      if (completedNaturally || listenedSec >= 90 || (trackDuration > 0 && listenedSec >= trackDuration * 0.6)) {
        recordTrackSignal(outgoing, 'complete');
      } else if (listenedSec > 2 && listenedSec < 18 && trackDuration > 45) {
        recordTrackSignal(outgoing, 'skip');
      }
    },
    [flushListeningAccumulator]
  );

  const nextActionRef = useRef<() => void>(() => {});
  const sleepModeRef = useRef<SleepTimerMode>('off');
  useEffect(() => {
    sleepModeRef.current = sleepTimerMode;
  }, [sleepTimerMode]);

  const {
    isPlaying,
    wantsPlayback,
    status,
    errorCode,
    currentTime,
    duration,
    apiReady,
    isReady,
    playbackRate,
    ensureApiLoaded,
    initializePlayer,
    play,
    pause,
    togglePlayPause,
    loadVideo,
    seekTo: playerSeekTo,
    setPlaybackRate,
    toggleMute: playerToggleMute,
    setPlaybackIntent,
  } = useYouTubePlayer({
    onMuteSync: (muted) => {
      setIsMuted(muted);
    },
    onVideoEnd: () => {
      commitTransitionSignals(activeVideoRef.current, duration, true);

      if (sleepModeRef.current === 'end_of_track') {
        setPlaybackIntent(false);
        setSleepTimerModeState('off');
        setSleepRemainingSeconds(null);
        setPlayerNotice('Sleep timer ended playback.');
        return;
      }

      if (repeat === 'one' && activeVideoRef.current) {
        trackStartTsRef.current = Date.now();
        recordListeningProgress(activeVideoRef.current, 0, { isTrackStart: true });
        loadVideo(activeVideoRef.current, true);
        return;
      }

      nextActionRef.current();
    },
    onError: (receivedErrorCode) => {
      const failed = activeVideoRef.current;
      const isEmbedOrStreamError =
        receivedErrorCode === 101 ||
        receivedErrorCode === 150 ||
        receivedErrorCode === 2 ||
        receivedErrorCode === 5;

      if (
        failed &&
        isEmbedOrStreamError &&
        !recoveringErrorRef.current &&
        !fallbackTriedIdsRef.current.has(failed.id)
      ) {
        fallbackTriedIdsRef.current.add(failed.id);
        recoveringErrorRef.current = true;
        void (async () => {
          try {
            const artist = extractPrimaryArtistName(failed.channelTitle);
            const candidates = await youtubeApi
              .searchMusicVideos(`${failed.title} ${artist} official audio`, 6)
              .catch(() => []);
            const alt = candidates.find(
              (item) => item.id !== failed.id && !fallbackTriedIdsRef.current.has(item.id)
            );
            if (alt) {
              const replacement: YouTubeVideo = {
                ...alt,
                title: failed.title,
                channelTitle: failed.channelTitle,
              };
              setCurrentVideo(replacement);
              setQueue((prev) => prev.map((v) => (v.id === failed.id ? replacement : v)));
              loadVideo(replacement, true);
              setPlayerNotice('Switched to alternate embeddable audio source.');
              return;
            }
          } finally {
            recoveringErrorRef.current = false;
          }

          if (queue.length > 1 || radioAutoplay) {
            setPlayerNotice(`Track unavailable (${receivedErrorCode}). Skipping to next.`);
            nextActionRef.current();
          } else {
            setPlaybackIntent(false);
            setPlayerNotice(`Track unavailable (${receivedErrorCode}).`);
          }
        })();
        return;
      }

      if (queue.length > 1 || radioAutoplay) {
        setPlayerNotice(`Track unavailable (${receivedErrorCode}). Skipping to next.`);
        nextActionRef.current();
        return;
      }

      setPlaybackIntent(false);
      setPlayerNotice(`Track unavailable (${receivedErrorCode}).`);
    },
  });

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  // Silent listening ledger accumulator
  useEffect(() => {
    if (!isPlaying || !currentVideo) return;

    const timer = window.setInterval(() => {
      unrecordedSecondsRef.current += 1;
      if (unrecordedSecondsRef.current >= 25) {
        flushListeningAccumulator(currentVideo);
      }
    }, 1000);

    return () => {
      window.clearInterval(timer);
      flushListeningAccumulator(currentVideo);
    };
  }, [isPlaying, currentVideo, flushListeningAccumulator]);

  useEffect(() => {
    const onBeforeUnload = () => flushListeningAccumulator();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [flushListeningAccumulator]);

  // Sleep timer countdown loop
  useEffect(() => {
    if (sleepRemainingSeconds === null) return;
    if (sleepRemainingSeconds <= 0) {
      pause();
      setSleepTimerModeState('off');
      setSleepRemainingSeconds(null);
      setPlayerNotice('Sleep timer paused playback.');
      return;
    }

    const interval = window.setInterval(() => {
      setSleepRemainingSeconds((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);

    return () => window.clearInterval(interval);
  }, [sleepRemainingSeconds, pause]);

  const setSleepTimerMode = useCallback((mode: SleepTimerMode) => {
    setSleepTimerModeState(mode);
    if (mode === 'off' || mode === 'end_of_track') {
      setSleepRemainingSeconds(null);
    } else {
      const minutes = parseInt(mode, 10);
      setSleepRemainingSeconds(minutes * 60);
    }
    if (mode === 'off') {
      setPlayerNotice('Sleep timer turned off.');
    } else if (mode === 'end_of_track') {
      setPlayerNotice('Playback will pause after this track.');
    } else {
      setPlayerNotice(`Sleep timer set for ${mode} minutes.`);
    }
  }, []);

  useEffect(() => {
    if (!playerNotice) return;
    const timeout = window.setTimeout(() => {
      setPlayerNotice(null);
    }, 3500);
    return () => window.clearTimeout(timeout);
  }, [playerNotice]);

  useEffect(() => {
    if (status === 'playing' && playerNotice && !playerNotice.toLowerCase().includes('sleep')) {
      setPlayerNotice(null);
    }
  }, [status, playerNotice]);

  // Restore saved session cleanly on mount
  useEffect(() => {
    if (hasRestoredStateRef.current) return;

    try {
      const raw = localStorage.getItem(PLAYER_PERSISTENCE_KEY);
      if (!raw) {
        hasRestoredStateRef.current = true;
        return;
      }

      const persisted = JSON.parse(raw) as PersistedPlayerState;
      setQueue(Array.isArray(persisted.queue) ? persisted.queue : []);
      setCurrentIndex(typeof persisted.currentIndex === 'number' ? persisted.currentIndex : 0);
      setCurrentVideo(persisted.currentVideo || null);
      setRepeat(persisted.repeat || 'off');
      setShuffle(!!persisted.shuffle);
      setIsMuted(!!persisted.isMuted);

      if (persisted.currentVideo) {
        pendingResumeRef.current = {
          video: persisted.currentVideo,
          seekTime: typeof persisted.currentTime === 'number' ? persisted.currentTime : 0,
        };
        ensureApiLoaded();
      }
    } catch (error) {
      console.error('Failed to restore player state:', error);
    } finally {
      hasRestoredStateRef.current = true;
    }
  }, [ensureApiLoaded]);

  // Cue restored track ONCE when player becomes ready (never overwrites user-started playback)
  useEffect(() => {
    if (!apiReady || !isReady || !pendingResumeRef.current) return;
    const pending = pendingResumeRef.current;
    pendingResumeRef.current = null;
    loadVideo(pending.video, false, pending.seekTime > 1 ? pending.seekTime : undefined);
  }, [apiReady, isReady, loadVideo]);

  const persistSnapshot = useCallback(
    (force = false) => {
      if (!hasRestoredStateRef.current) return;
      const now = Date.now();
      if (!force && now - lastPersistTsRef.current < 4500) return;
      lastPersistTsRef.current = now;

      const persisted: PersistedPlayerState = {
        currentVideo,
        queue,
        currentIndex,
        currentTime: currentTimeRef.current,
        repeat,
        shuffle,
        isMuted,
      };

      try {
        localStorage.setItem(PLAYER_PERSISTENCE_KEY, JSON.stringify(persisted));
      } catch {
        // ignore quota errors
      }
    },
    [currentVideo, queue, currentIndex, repeat, shuffle, isMuted]
  );

  // Persist immediately when structure or play/pause changes
  useEffect(() => {
    persistSnapshot(true);
  }, [currentVideo, queue, currentIndex, repeat, shuffle, isMuted, isPlaying, persistSnapshot]);

  // Throttled progress persistence while playing
  useEffect(() => {
    if (!isPlaying) return;
    persistSnapshot(false);
  }, [currentTime, isPlaying, persistSnapshot]);

  useEffect(() => {
    const onUnload = () => persistSnapshot(true);
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [persistSnapshot]);

  useEffect(() => {
    const handleReconnect = () => {
      if (!currentVideo || !apiReady || !isReady) return;
      if (status === 'error') {
        loadVideo(currentVideo, true);
      }
    };

    window.addEventListener('online', handleReconnect);
    return () => window.removeEventListener('online', handleReconnect);
  }, [currentVideo, apiReady, isReady, status, loadVideo]);

  const initPlayer = useCallback(
    (elementId: string) => {
      initializePlayer(elementId);
    },
    [initializePlayer]
  );

  const activateTrack = useCallback(
    (video: YouTubeVideo, skippedFromPrevious = false) => {
      // Cancel any pending restored-cue so it can never override explicit track start
      pendingResumeRef.current = null;
      unlockMediaAudioSession(true);

      if (skippedFromPrevious && activeVideoRef.current && activeVideoRef.current.id !== video.id) {
        commitTransitionSignals(activeVideoRef.current, duration, false);
      } else {
        flushListeningAccumulator();
      }

      trackStartTsRef.current = Date.now();
      unrecordedSecondsRef.current = 0;
      setCurrentVideo(video);
      loadVideo(video, true);

      recordTrackSignal(video, 'play');
      recordListeningProgress(video, 0, { isTrackStart: true });
      storage.addToRecentlyPlayed(video).catch(console.error);
    },
    [duration, loadVideo, commitTransitionSignals, flushListeningAccumulator]
  );

  const playVideo = useCallback(
    (video: YouTubeVideo, newQueue?: YouTubeVideo[]) => {
      if (newQueue) {
        setQueue(newQueue);
        const index = newQueue.findIndex((v) => v.id === video.id);
        setCurrentIndex(index >= 0 ? index : 0);

        if (shuffle) {
          const rest = newQueue.filter((v) => v.id !== video.id).sort(() => Math.random() - 0.5);
          setShuffledQueue([video, ...rest]);
        }
      } else if (queue.length === 0) {
        setQueue([video]);
        setCurrentIndex(0);
      }

      activateTrack(video, true);
    },
    [activateTrack, queue.length, shuffle]
  );

  const fetchRadioExtensions = useCallback(
    async (seedVideo: YouTubeVideo, existingQueue: YouTubeVideo[]): Promise<YouTubeVideo[]> => {
      if (radioRequestLockRef.current) return [];
      radioRequestLockRef.current = true;
      setRadioLoading(true);
      try {
        const profile = getTasteProfile();
        const existingIds = new Set(existingQueue.map((item) => item.id));
        existingIds.add(seedVideo.id);

        let candidates = await youtubeApi.getRelatedVideos(seedVideo.id, 10).catch(() => []);
        if (candidates.length < 4) {
          const artist = extractPrimaryArtistName(seedVideo.channelTitle);
          const fallback = await youtubeApi
            .searchMusicVideos(`${artist} songs official audio`, 8)
            .catch(() => []);
          candidates = [...candidates, ...fallback];
        }

        return candidates
          .filter((item) => !existingIds.has(item.id) && !isTrackHidden(item, profile))
          .slice(0, 8);
      } finally {
        radioRequestLockRef.current = false;
        setRadioLoading(false);
      }
    },
    []
  );

  const startRadioFromTrack = useCallback(
    async (video: YouTubeVideo) => {
      const additions = await fetchRadioExtensions(video, [video]);
      const nextQueue = [video, ...additions];
      setQueue(nextQueue);
      setCurrentIndex(0);
      if (shuffle) {
        setShuffledQueue([video, ...additions.sort(() => Math.random() - 0.5)]);
      }
      activateTrack(video, true);
      if (additions.length > 0) {
        setPlayerNotice(`Radio started with ${additions.length} similar tracks.`);
      }
    },
    [activateTrack, fetchRadioExtensions, shuffle]
  );

  const next = useCallback(() => {
    const activeQueue = shuffle && shuffledQueue.length > 0 ? shuffledQueue : queue;
    if (activeQueue.length === 0) return;

    const atEnd = currentIndex + 1 >= activeQueue.length;
    if (!atEnd) {
      const nextIdx = currentIndex + 1;
      setCurrentIndex(nextIdx);
      activateTrack(activeQueue[nextIdx], true);
      return;
    }

    if (repeat === 'all') {
      setCurrentIndex(0);
      activateTrack(activeQueue[0], true);
      return;
    }

    if (radioAutoplay && currentVideo) {
      void (async () => {
        const additions = await fetchRadioExtensions(currentVideo, queue);
        if (additions.length > 0) {
          const updated = [...queue, ...additions];
          setQueue(updated);
          if (shuffle) {
            setShuffledQueue((prev) => [...prev, ...additions]);
          }
          const nextIdx = queue.length;
          setCurrentIndex(nextIdx);
          activateTrack(additions[0], false);
          setPlayerNotice(`Radio queued ${additions.length} similar tracks`);
        } else {
          setPlaybackIntent(false);
        }
      })();
      return;
    }

    setPlaybackIntent(false);
  }, [
    shuffle,
    shuffledQueue,
    queue,
    currentIndex,
    repeat,
    radioAutoplay,
    currentVideo,
    activateTrack,
    fetchRadioExtensions,
    setPlaybackIntent,
  ]);

  useEffect(() => {
    nextActionRef.current = next;
  }, [next]);

  const previous = useCallback(() => {
    if (currentTime > 4) {
      playerSeekTo(0);
      return;
    }
    const activeQueue = shuffle && shuffledQueue.length > 0 ? shuffledQueue : queue;
    if (activeQueue.length === 0) return;

    const prevIndex = currentIndex === 0 ? activeQueue.length - 1 : currentIndex - 1;
    setCurrentIndex(prevIndex);
    activateTrack(activeQueue[prevIndex], true);
  }, [currentTime, playerSeekTo, shuffle, shuffledQueue, queue, currentIndex, activateTrack]);

  const playFromQueue = useCallback(
    (index: number) => {
      const activeQueue = shuffle && shuffledQueue.length > 0 ? shuffledQueue : queue;
      if (index < 0 || index >= activeQueue.length) return;
      setCurrentIndex(index);
      activateTrack(activeQueue[index], true);
    },
    [shuffle, shuffledQueue, queue, activateTrack]
  );

  const removeFromQueue = useCallback(
    (index: number) => {
      setQueue((prev) => {
        if (index < 0 || index >= prev.length) return prev;
        const nextQueue = prev.filter((_, idx) => idx !== index);
        if (index < currentIndex) {
          setCurrentIndex((ci) => Math.max(0, ci - 1));
        } else if (index === currentIndex && nextQueue.length > 0) {
          const clamped = Math.min(index, nextQueue.length - 1);
          setCurrentIndex(clamped);
          activateTrack(nextQueue[clamped], false);
        }
        return nextQueue;
      });
    },
    [currentIndex, activateTrack]
  );

  const moveQueueItem = useCallback(
    (fromIndex: number, toIndex: number) => {
      setQueue((prev) => {
        if (
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= prev.length ||
          toIndex >= prev.length ||
          fromIndex === toIndex
        ) {
          return prev;
        }
        const nextQueue = [...prev];
        const [moved] = nextQueue.splice(fromIndex, 1);
        nextQueue.splice(toIndex, 0, moved);

        if (currentVideo) {
          const updatedCurrentIndex = nextQueue.findIndex((item) => item.id === currentVideo.id);
          if (updatedCurrentIndex >= 0) {
            setCurrentIndex(updatedCurrentIndex);
          }
        }
        return nextQueue;
      });
    },
    [currentVideo]
  );

  const clearUpcomingQueue = useCallback(() => {
    if (!currentVideo) {
      setQueue([]);
      setCurrentIndex(0);
      return;
    }
    setQueue([currentVideo]);
    setShuffledQueue([currentVideo]);
    setCurrentIndex(0);
    setPlayerNotice('Cleared upcoming tracks.');
  }, [currentVideo]);

  const playPause = useCallback(() => {
    const resumeOffset = pendingResumeRef.current?.seekTime;
    pendingResumeRef.current = null;
    if (!isPlaying && !isAndroidNativeWrapper()) {
      unlockMediaAudioSession(true);
    }
    togglePlayPause(currentVideo?.id, resumeOffset && resumeOffset > 1 ? resumeOffset : undefined);
  }, [isPlaying, togglePlayPause, currentVideo?.id]);

  const playDirect = useCallback(() => {
    const resumeOffset = pendingResumeRef.current?.seekTime;
    pendingResumeRef.current = null;
    if (!isAndroidNativeWrapper()) {
      unlockMediaAudioSession(true);
    }
    play(currentVideo?.id, resumeOffset && resumeOffset > 1 ? resumeOffset : undefined);
  }, [play, currentVideo?.id]);

  const pauseDirect = useCallback(() => {
    pause();
  }, [pause]);

  const seekTo = useCallback(
    (time: number) => {
      playerSeekTo(time);
    },
    [playerSeekTo]
  );

  const toggleMute = useCallback(() => {
    playerToggleMute();
    setIsMuted((prev) => !prev);
  }, [playerToggleMute]);

  const addToQueue = useCallback((video: YouTubeVideo) => {
    setQueue((prev) => (prev.some((v) => v.id === video.id) ? prev : [...prev, video]));
    setPlayerNotice(`Added "${video.title.slice(0, 28)}" to queue.`);
  }, []);

  const addToQueueNext = useCallback(
    (video: YouTubeVideo) => {
      setQueue((prev) => {
        const withoutVideo = prev.filter((item) => item.id !== video.id);

        if (withoutVideo.length === 0) {
          if (currentVideo) {
            setCurrentIndex(0);
            return [currentVideo, video];
          }
          setCurrentIndex(0);
          return [video];
        }

        const hasCurrentInQueue = currentVideo
          ? withoutVideo.findIndex((item) => item.id === currentVideo.id)
          : -1;
        const insertAt =
          hasCurrentInQueue >= 0 ? hasCurrentInQueue + 1 : Math.min(currentIndex + 1, withoutVideo.length);

        const nextQueue = [...withoutVideo];
        nextQueue.splice(insertAt, 0, video);
        return nextQueue;
      });
      setPlayerNotice(`Playing "${video.title.slice(0, 28)}" next.`);
    },
    [currentVideo, currentIndex]
  );

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => {
      const nextVal = !prev;
      if (nextVal && queue.length > 0) {
        const rest = queue.filter((v) => v.id !== currentVideo?.id).sort(() => Math.random() - 0.5);
        setShuffledQueue(currentVideo ? [currentVideo, ...rest] : rest);
        setCurrentIndex(0);
      } else if (!nextVal && currentVideo) {
        const idx = queue.findIndex((v) => v.id === currentVideo.id);
        setCurrentIndex(idx >= 0 ? idx : 0);
      }
      return nextVal;
    });
  }, [queue, currentVideo]);

  const toggleRepeat = useCallback(() => {
    setRepeat((prev) => {
      if (prev === 'off') return 'all';
      if (prev === 'all') return 'one';
      return 'off';
    });
  }, []);

  const cyclePlayMode = useCallback(() => {
    if (!shuffle && repeat === 'off') {
      // Order -> Shuffle
      if (queue.length > 0) {
        const rest = queue.filter((v) => v.id !== currentVideo?.id).sort(() => Math.random() - 0.5);
        setShuffledQueue(currentVideo ? [currentVideo, ...rest] : rest);
        setCurrentIndex(0);
      }
      setShuffle(true);
      setRepeat('off');
      setPlayerNotice('Shuffle enabled');
      return;
    }

    if (shuffle) {
      // Shuffle -> Repeat All
      if (currentVideo) {
        const idx = queue.findIndex((v) => v.id === currentVideo.id);
        setCurrentIndex(idx >= 0 ? idx : 0);
      }
      setShuffle(false);
      setRepeat('all');
      setPlayerNotice('Repeat All');
      return;
    }

    if (repeat === 'all') {
      // Repeat All -> Repeat 1
      setShuffle(false);
      setRepeat('one');
      setPlayerNotice('Repeat One');
      return;
    }

    // Repeat 1 -> Normal Order
    setShuffle(false);
    setRepeat('off');
    setPlayerNotice('Normal playback');
  }, [shuffle, repeat, queue, currentVideo]);

  const toggleRadioAutoplay = useCallback(() => {
    setRadioAutoplay((prev) => {
      const nextVal = !prev;
      try {
        localStorage.setItem(RADIO_PREF_KEY, nextVal ? 'true' : 'false');
        localStorage.setItem('7k-prefs-updated-at', String(Date.now()));
      } catch {
        // ignore
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('7k-sync-dirty'));
      }
      setPlayerNotice(nextVal ? 'Radio Autoplay enabled.' : 'Radio Autoplay paused.');
      return nextVal;
    });
  }, []);

  useEffect(() => {
    const onSettingsSync = () => {
      try {
        const saved = localStorage.getItem(RADIO_PREF_KEY);
        setRadioAutoplay(saved === null ? true : saved === 'true');
      } catch {
        // ignore
      }
    };
    window.addEventListener('7k-settings-updated', onSettingsSync);
    return () => window.removeEventListener('7k-settings-updated', onSettingsSync);
  }, []);

  const value: PlayerContextType = {
    currentVideo,
    queue: shuffle && shuffledQueue.length > 0 ? shuffledQueue : queue,
    currentIndex,
    apiReady,
    isReady,
    playerStatus: status,
    playerErrorCode: errorCode,
    playerNotice,
    isPlaying,
    wantsPlayback,
    currentTime,
    duration,
    shuffle,
    repeat,
    playbackRate,
    sleepTimerMode,
    sleepRemainingSeconds,
    radioAutoplay,
    radioLoading,
    isQueueOpen,
    playVideo,
    playFromQueue,
    removeFromQueue,
    moveQueueItem,
    clearUpcomingQueue,
    startRadioFromTrack,
    playPause,
    playDirect,
    pauseDirect,
    next,
    previous,
    seekTo,
    toggleMute,
    isMuted,
    toggleShuffle,
    toggleRepeat,
    cyclePlayMode,
    setPlaybackRate,
    setSleepTimerMode,
    toggleRadioAutoplay,
    addToQueue,
    addToQueueNext,
    initPlayer,
    openQueue: () => setIsQueueOpen(true),
    closeQueue: () => setIsQueueOpen(false),
    toggleQueue: () => setIsQueueOpen((prev) => !prev),
  };

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
};
