import { Suspense, lazy, useEffect, useRef } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { PlayerProvider, usePlayer } from '@/context/PlayerContext';
import { LayoutProvider, useLayout } from '@/context/LayoutContext';
import { AuthSyncProvider } from '@/context/AuthSyncContext';
import { Navigation } from '@/components/Navigation';
import { NetworkBanner } from '@/components/NetworkBanner';
import { MiniPlayer } from '@/components/MiniPlayer';
import { QueueDrawer } from '@/components/QueueDrawer';
import { PlayerToast } from '@/components/PlayerToast';
import { AppNoticeToast } from '@/components/AppNoticeToast';
import { PWAInstallPrompt } from '@/components/PWAInstallPrompt';
import { PWAUpdatePrompt } from '@/components/PWAUpdatePrompt';
import { SeoManager } from '@/components/SeoManager';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { HomePage } from '@/pages/HomePage';
import { useFavorites } from '@/hooks/useStorage';
import { useCoverPalette } from '@/hooks/useCoverPalette';
import { VideoGridSkeleton } from '@/components/common';
import {
  createSilentMediaSessionAudio,
  setWebAudioKeepaliveActive,
  unlockMediaAudioSession,
} from '@/utils/mediaSessionAnchor';
import {
  isAndroidNativeWrapper,
  registerAndroidNativeMediaHandlers,
  syncAndroidNativeMedia,
} from '@/utils/androidBridge';

const FavoritesPage = lazy(() =>
  import('@/pages/FavoritesPage').then((m) => ({ default: m.FavoritesPage }))
);
const PlaylistsPage = lazy(() =>
  import('@/pages/PlaylistsPage').then((m) => ({ default: m.PlaylistsPage }))
);
const PlaylistDetailPage = lazy(() =>
  import('@/pages/PlaylistDetailPage').then((m) => ({ default: m.PlaylistDetailPage }))
);
const MyMusicPage = lazy(() =>
  import('@/pages/MyMusicPage').then((m) => ({ default: m.MyMusicPage }))
);
const NowPlayingPage = lazy(() =>
  import('@/pages/NowPlayingPage').then((m) => ({ default: m.NowPlayingPage }))
);
const CategoriesPage = lazy(() =>
  import('@/pages/CategoriesPage').then((m) => ({ default: m.CategoriesPage }))
);
const DownloadsPage = lazy(() =>
  import('@/pages/DownloadsPage').then((m) => ({ default: m.DownloadsPage }))
);
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function RouteFallback() {
  return (
    <div className="app-page px-4 sm:px-6 pt-6">
      <div className="max-w-7xl mx-auto">
        <VideoGridSkeleton count={8} />
      </div>
    </div>
  );
}

function PlayerWrapper() {
  const location = useLocation();
  const { navMode } = useLayout();
  const {
    currentVideo,
    queue,
    apiReady,
    playerStatus,
    playerErrorCode,
    playerNotice,
    isPlaying,
    wantsPlayback,
    currentTime,
    duration,
    playbackRate,
    sleepTimerMode,
    sleepRemainingSeconds,
    playPause,
    playDirect,
    pauseDirect,
    next,
    previous,
    seekTo,
    toggleMute,
    isMuted,
    openQueue,
    initPlayer,
  } = usePlayer();

  const { isFavorite, addFavorite, removeFavorite } = useFavorites();
  const activePalette = useCoverPalette(currentVideo);
  const hasInitialized = useRef(false);
  const silentAudioRef = useRef<HTMLAudioElement | null>(null);
  const liveTimeRef = useRef(0);
  const liveDurationRef = useRef(0);
  const lastPosSyncTsRef = useRef(0);
  const lastNativeSyncRef = useRef<{
    videoId: string | null;
    active: boolean;
    duration: number;
    ts: number;
  }>({
    videoId: null,
    active: false,
    duration: 0,
    ts: 0,
  });

  liveTimeRef.current = currentTime;
  liveDurationRef.current = duration;

  const isNowPlayingPage = location.pathname === '/now-playing';

  // Sync dynamic album-cover CSS custom properties globally (nav bar, dock, buttons, backdrop)
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--theme-primary', activePalette.primary);
    root.style.setProperty('--theme-secondary', activePalette.secondary);
    root.style.setProperty('--theme-primary-rgb', activePalette.primaryRgb);
    root.style.setProperty('--theme-secondary-rgb', activePalette.secondaryRgb);
    root.style.setProperty('--theme-on-primary', activePalette.onPrimary);
    root.style.setProperty('--theme-canvas-top', activePalette.canvasTop);
    root.style.setProperty('--theme-canvas-mid', activePalette.canvasMid);
    root.style.setProperty('--theme-canvas-bottom', activePalette.canvasBottom);
    root.style.setProperty('--theme-deck-tint', activePalette.deckTint);
    root.style.setProperty('--theme-surface', activePalette.surfaceTint);
    root.style.setProperty('--theme-border', activePalette.borderTint);
    root.style.setProperty('--theme-glow', activePalette.glow);
    root.style.setProperty('--theme-accent-hex', activePalette.accentHex);

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', currentVideo ? activePalette.canvasTop : '#060913');
    }
  }, [activePalette, currentVideo]);

  useEffect(() => {
    if (hasInitialized.current || !apiReady) return;

    const playerContainer = document.getElementById('youtube-player');
    if (playerContainer) {
      initPlayer('youtube-player');
      hasInitialized.current = true;
    }
  }, [apiReady, initPlayer]);

  // Keep silent audio + WebAudio anchor synced with playback intent so Chrome / Android / iOS
  // preserve OS notification, lock-screen controls, and background timers seamlessly.
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const wantsPlaybackRef = useRef(wantsPlayback);
  wantsPlaybackRef.current = wantsPlayback;

  useEffect(() => {
    // Inside the native Android APK wrapper, MediaPlaybackService already owns ForegroundService,
    // WakeLock, and Notification. Running extra WebView silent <audio> competes with YouTube audio focus.
    if (isAndroidNativeWrapper()) {
      setWebAudioKeepaliveActive(false);
      return;
    }

    const audio = createSilentMediaSessionAudio();
    silentAudioRef.current = audio;

    const unlock = () => {
      unlockMediaAudioSession(isPlayingRef.current || wantsPlaybackRef.current);
    };

    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true });

    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      setWebAudioKeepaliveActive(false);
      if (audio) {
        audio.pause();
      }
      silentAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (isAndroidNativeWrapper()) return;
    const audio = silentAudioRef.current;
    const active = Boolean((wantsPlayback || isPlaying) && currentVideo);
    setWebAudioKeepaliveActive(active);
    if (!audio) return;

    if (active) {
      void audio.play().catch(() => {
        // Browser may require active gesture on restored sessions; harmless to ignore
      });
    } else {
      audio.pause();
    }
  }, [wantsPlayback, isPlaying, currentVideo]);

  // Keep #youtube-player permanently mounted in document.body so moving to/from
  // /now-playing NEVER reparents or reloads the live YouTube iframe.
  useEffect(() => {
    const playerContainer = document.getElementById('youtube-player');
    if (!playerContainer) return;

    // Stay inside viewport behind opaque AmbientBackdrop (-z-10) so Chrome mobile does not
    // throttle or suspend an off-screen / zero-opacity cross-origin media iframe.
    const hideBehindBackdrop = () => {
      playerContainer.classList.remove('yt-disc-mode');
      playerContainer.style.setProperty('--disc-play-state', 'paused');
      playerContainer.style.position = 'fixed';
      playerContainer.style.top = '0px';
      playerContainer.style.left = '0px';
      playerContainer.style.transform = 'translate3d(0px, 0px, 0)';
      playerContainer.style.width = '240px';
      playerContainer.style.height = '135px';
      playerContainer.style.borderRadius = '0px';
      playerContainer.style.overflow = 'hidden';
      playerContainer.style.opacity = '0.01';
      playerContainer.style.pointerEvents = 'none';
      playerContainer.style.zIndex = '-20';
    };

    if (!isNowPlayingPage || !currentVideo) {
      hideBehindBackdrop();
      return;
    }

    let rafId: number | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let mutationObserver: MutationObserver | null = null;
    let observedHost: HTMLElement | null = null;

    const syncGeometry = () => {
      const host = document.getElementById('youtube-player-host');
      if (!host) {
        hideBehindBackdrop();
        return;
      }

      if (host !== observedHost) {
        resizeObserver?.disconnect();
        mutationObserver?.disconnect();

        if ('ResizeObserver' in window) {
          resizeObserver = new ResizeObserver(syncGeometry);
          resizeObserver.observe(host);
        }
        if ('MutationObserver' in window) {
          mutationObserver = new MutationObserver(syncGeometry);
          mutationObserver.observe(host, {
            attributes: true,
            attributeFilter: ['data-disc', 'class'],
          });
        }
        observedHost = host;
      }

      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        hideBehindBackdrop();
        return;
      }

      const isDiscMode = host.dataset.disc === 'true';
      const radius = isDiscMode ? '9999px' : window.innerWidth >= 640 ? '24px' : '16px';

      if (isDiscMode) {
        playerContainer.classList.add('yt-disc-mode');
      } else {
        playerContainer.classList.remove('yt-disc-mode');
      }
      playerContainer.style.setProperty('--disc-play-state', isPlaying ? 'running' : 'paused');

      playerContainer.style.position = 'fixed';
      playerContainer.style.top = '0px';
      playerContainer.style.left = '0px';
      playerContainer.style.transform = `translate3d(${Math.round(rect.left)}px, ${Math.round(rect.top)}px, 0)`;
      playerContainer.style.width = `${Math.round(rect.width)}px`;
      playerContainer.style.height = `${Math.round(rect.height)}px`;
      playerContainer.style.borderRadius = radius;
      playerContainer.style.overflow = 'hidden';
      playerContainer.style.opacity = '1';
      playerContainer.style.pointerEvents = 'auto';
      playerContainer.style.zIndex = '20';
    };

    syncGeometry();
    let frames = 0;
    const settleLoop = () => {
      syncGeometry();
      frames += 1;
      if (frames < 24) {
        rafId = window.requestAnimationFrame(settleLoop);
      }
    };
    rafId = window.requestAnimationFrame(settleLoop);

    window.addEventListener('scroll', syncGeometry, { passive: true });
    window.addEventListener('resize', syncGeometry, { passive: true });

    let rootObserver: MutationObserver | null = null;
    const rootEl = document.getElementById('root');
    if (rootEl && 'MutationObserver' in window) {
      rootObserver = new MutationObserver(() => {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(syncGeometry);
      });
      rootObserver.observe(rootEl, { childList: true, subtree: true });
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      rootObserver?.disconnect();
      window.removeEventListener('scroll', syncGeometry);
      window.removeEventListener('resize', syncGeometry);
    };
  }, [isNowPlayingPage, currentVideo, navMode, isPlaying]);

  // Global keyboard shortcuts (Space play/pause, Arrows seek/skip, M mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!currentVideo) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        playPause();
      } else if (e.key === 'm' || e.key === 'M') {
        toggleMute();
      } else if (e.key === 'ArrowRight' && e.shiftKey) {
        next();
      } else if (e.key === 'ArrowLeft' && e.shiftKey) {
        previous();
      } else if (e.key === 'ArrowRight') {
        seekTo(Math.min(duration || currentTime + 10, currentTime + 10));
      } else if (e.key === 'ArrowLeft') {
        seekTo(Math.max(0, currentTime - 10));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentVideo, currentTime, duration, playPause, toggleMute, next, previous, seekTo]);

  const handleToggleFavorite = async () => {
    if (!currentVideo) return;
    if (isFavorite(currentVideo.id)) {
      await removeFavorite(currentVideo.id);
    } else {
      await addFavorite(currentVideo);
    }
  };

  // Register MediaSession metadata & action handlers without recreating on every time tick
  useEffect(() => {
    if (isAndroidNativeWrapper() || !('mediaSession' in navigator)) return;
    const mediaSession = navigator.mediaSession;

    if (!currentVideo) {
      mediaSession.metadata = null;
      mediaSession.playbackState = 'none';
      return;
    }

    const origin = window.location.origin;
    const proxyArtwork = `${origin}/api/youtube?action=cover&id=${encodeURIComponent(currentVideo.id)}`;

    mediaSession.metadata = new MediaMetadata({
      title: currentVideo.title,
      artist: currentVideo.channelTitle,
      album: '7K Music',
      artwork: [
        { src: proxyArtwork, sizes: '320x180', type: 'image/jpeg' },
        { src: currentVideo.thumbnails.medium, sizes: '320x180', type: 'image/jpeg' },
        { src: currentVideo.thumbnails.high, sizes: '480x360', type: 'image/jpeg' },
        { src: `${origin}/pwa-512x512.png`, sizes: '512x512', type: 'image/png' },
      ],
    });

    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ['play', () => playDirect()],
      ['pause', () => pauseDirect()],
      ['stop', () => pauseDirect()],
      ['previoustrack', () => previous()],
      ['nexttrack', () => next()],
      [
        'seekbackward',
        (details) => {
          const skip = details.seekOffset ?? 10;
          seekTo(Math.max(0, liveTimeRef.current - skip));
        },
      ],
      [
        'seekforward',
        (details) => {
          const skip = details.seekOffset ?? 10;
          const cap = liveDurationRef.current || liveTimeRef.current + skip;
          seekTo(Math.min(cap, liveTimeRef.current + skip));
        },
      ],
      [
        'seekto',
        (details) => {
          if (typeof details.seekTime === 'number') {
            seekTo(details.seekTime);
          }
        },
      ],
    ];

    for (const [action, handler] of handlers) {
      try {
        mediaSession.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported action in current browser
      }
    }
  }, [currentVideo, playDirect, pauseDirect, previous, next, seekTo]);

  // Sync MediaSession playbackState & throttled positionState smoothly
  useEffect(() => {
    if (isAndroidNativeWrapper() || !('mediaSession' in navigator) || !currentVideo) return;
    const mediaSession = navigator.mediaSession;
    mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

    const now = Date.now();
    if ('setPositionState' in mediaSession && duration > 0 && now - lastPosSyncTsRef.current >= 1500) {
      lastPosSyncTsRef.current = now;
      try {
        mediaSession.setPositionState({
          duration,
          playbackRate,
          position: Math.max(0, Math.min(currentTime, duration)),
        });
      } catch {
        // Ignore unsupported position state updates
      }
    }
  }, [currentVideo, isPlaying, currentTime, duration, playbackRate]);

  // Register native Android APK wrapper media notification & Bluetooth button callbacks
  useEffect(() => {
    return registerAndroidNativeMediaHandlers({
      onPlay: playDirect,
      onPause: pauseDirect,
      onToggle: playPause,
      onNext: next,
      onPrevious: previous,
      onSeekTo: seekTo,
    });
  }, [playDirect, pauseDirect, playPause, next, previous, seekTo]);

  // Sync native Android ForegroundService (AudioFocusRequest + WakeLock + MediaSessionCompat)
  // on track, play-state, duration changes, or every ~5s to avoid spamming startForegroundService.
  useEffect(() => {
    const active = Boolean((wantsPlayback || isPlaying) && currentVideo);
    const nextVideoId = currentVideo?.id ?? null;
    const prev = lastNativeSyncRef.current;
    const now = Date.now();
    const stateChanged =
      prev.videoId !== nextVideoId ||
      prev.active !== active ||
      Math.abs(prev.duration - duration) >= 1;

    if (!stateChanged && now - prev.ts < 5000) {
      return;
    }

    lastNativeSyncRef.current = {
      videoId: nextVideoId,
      active,
      duration,
      ts: now,
    };

    syncAndroidNativeMedia({
      video: currentVideo,
      isPlaying: active,
      duration,
      currentTime,
    });
  }, [currentVideo, isPlaying, wantsPlayback, duration, currentTime]);

  const shellOffsetClass =
    navMode === 'sidebar'
      ? isNowPlayingPage
        ? 'min-w-0 w-full overflow-x-clip md:pl-56'
        : 'min-w-0 w-full overflow-x-clip pl-16 md:pl-56'
      : 'min-w-0 w-full overflow-x-clip md:pt-16';

  return (
    <div className={shellOffsetClass}>
      <SeoManager />

      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/search" element={<HomePage />} />
          <Route path="/favorites" element={<FavoritesPage />} />
          <Route path="/playlists" element={<PlaylistsPage />} />
          <Route path="/playlists/:playlistId" element={<PlaylistDetailPage />} />
          <Route path="/my-music" element={<MyMusicPage />} />
          <Route path="/now-playing" element={<NowPlayingPage />} />
          <Route path="/categories" element={<CategoriesPage />} />
          <Route path="/downloads" element={<DownloadsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </Suspense>

      <PWAInstallPrompt />
      <PWAUpdatePrompt />
      <PlayerToast message={playerNotice} />
      <AppNoticeToast />
      <QueueDrawer />

      {currentVideo && !isNowPlayingPage && (
        <MiniPlayer
          video={currentVideo}
          isPlaying={isPlaying}
          isFavorite={isFavorite(currentVideo.id)}
          currentTime={currentTime}
          duration={duration}
          onPlayPause={playPause}
          onNext={next}
          onPrevious={previous}
          onSeek={seekTo}
          onToggleFavorite={handleToggleFavorite}
          onToggleMute={toggleMute}
          onOpenQueue={openQueue}
          queueCount={queue.length}
          sleepTimerMode={sleepTimerMode}
          sleepRemainingSeconds={sleepRemainingSeconds}
          isMuted={isMuted}
          playerStatus={playerStatus}
          playerErrorCode={playerErrorCode}
        />
      )}
    </div>
  );
}

function App() {
  useEffect(() => {
    const existingDiv = document.getElementById('youtube-player');
    if (!existingDiv) {
      const playerDiv = document.createElement('div');
      playerDiv.id = 'youtube-player';
      playerDiv.style.position = 'fixed';
      playerDiv.style.top = '0px';
      playerDiv.style.left = '0px';
      playerDiv.style.transform = 'translate3d(0px, 0px, 0)';
      playerDiv.style.width = '240px';
      playerDiv.style.height = '135px';
      playerDiv.style.overflow = 'hidden';
      playerDiv.style.opacity = '0.01';
      playerDiv.style.pointerEvents = 'none';
      playerDiv.style.zIndex = '-20';
      document.body.appendChild(playerDiv);
    }

    return () => {
      const div = document.getElementById('youtube-player');
      if (div && div.parentNode) {
        div.parentNode.removeChild(div);
      }
    };
  }, []);

  return (
    <ErrorBoundary>
      <Router>
        <AuthSyncProvider>
          <LayoutProvider>
            <PlayerProvider>
              <div className="relative min-h-[100dvh] w-full overflow-x-clip">
                <AmbientBackdrop />
                <Navigation />
                <NetworkBanner />
                <PlayerWrapper />
              </div>
            </PlayerProvider>
          </LayoutProvider>
        </AuthSyncProvider>
      </Router>
    </ErrorBoundary>
  );
}

export default App;
