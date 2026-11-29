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
import { VideoGridSkeleton } from '@/components/common';

const SearchPage = lazy(() =>
  import('@/pages/SearchPage').then((m) => ({ default: m.SearchPage }))
);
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
  const hasInitialized = useRef(false);

  const isNowPlayingPage = location.pathname === '/now-playing';

  useEffect(() => {
    if (hasInitialized.current || !apiReady) return;

    const playerContainer = document.getElementById('youtube-player');
    if (playerContainer) {
      initPlayer('youtube-player');
      hasInitialized.current = true;
    }
  }, [apiReady, initPlayer]);

  // Keep #youtube-player permanently mounted in document.body so moving to/from
  // /now-playing NEVER reparents or reloads the live YouTube iframe.
  useEffect(() => {
    const playerContainer = document.getElementById('youtube-player');
    if (!playerContainer) return;

    const hideOffscreen = () => {
      playerContainer.style.position = 'fixed';
      playerContainer.style.top = '0px';
      playerContainer.style.left = '0px';
      playerContainer.style.transform = 'translate3d(-10000px, -10000px, 0)';
      playerContainer.style.width = '320px';
      playerContainer.style.height = '180px';
      playerContainer.style.borderRadius = '0px';
      playerContainer.style.overflow = 'hidden';
      playerContainer.style.opacity = '0';
      playerContainer.style.pointerEvents = 'none';
      playerContainer.style.zIndex = '-1';
    };

    if (!isNowPlayingPage || !currentVideo) {
      hideOffscreen();
      return;
    }

    let rafId: number | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let observedHost: HTMLElement | null = null;

    const syncGeometry = () => {
      const host = document.getElementById('youtube-player-host');
      if (!host) {
        hideOffscreen();
        return;
      }

      if (host !== observedHost && 'ResizeObserver' in window) {
        resizeObserver?.disconnect();
        resizeObserver = new ResizeObserver(syncGeometry);
        resizeObserver.observe(host);
        observedHost = host;
      }

      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        hideOffscreen();
        return;
      }

      const radius = window.innerWidth >= 640 ? '24px' : '16px';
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

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener('scroll', syncGeometry);
      window.removeEventListener('resize', syncGeometry);
    };
  }, [isNowPlayingPage, currentVideo, navMode]);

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

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;

    const mediaSession = navigator.mediaSession;

    if (!currentVideo) {
      mediaSession.metadata = null;
      return;
    }

    mediaSession.metadata = new MediaMetadata({
      title: currentVideo.title,
      artist: currentVideo.channelTitle,
      album: '7K Music',
      artwork: [
        { src: currentVideo.thumbnails.default, sizes: '120x90', type: 'image/jpeg' },
        { src: currentVideo.thumbnails.medium, sizes: '320x180', type: 'image/jpeg' },
        { src: currentVideo.thumbnails.high, sizes: '480x360', type: 'image/jpeg' },
      ],
    });

    mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

    if ('setPositionState' in mediaSession && duration > 0) {
      try {
        mediaSession.setPositionState({
          duration,
          playbackRate,
          position: Math.min(currentTime, duration),
        });
      } catch {
        // Ignore unsupported position state updates
      }
    }

    try {
      mediaSession.setActionHandler('play', playDirect);
      mediaSession.setActionHandler('pause', pauseDirect);
      mediaSession.setActionHandler('previoustrack', previous);
      mediaSession.setActionHandler('nexttrack', next);
      mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          seekTo(details.seekTime);
        }
      });
    } catch {
      // Ignore unsupported media session handlers
    }
  }, [
    currentVideo,
    isPlaying,
    currentTime,
    duration,
    playbackRate,
    playDirect,
    pauseDirect,
    previous,
    next,
    seekTo,
  ]);

  const shellOffsetClass =
    navMode === 'sidebar'
      ? 'min-w-0 w-full overflow-x-hidden pl-16 md:pl-56'
      : 'min-w-0 w-full overflow-x-hidden md:pt-16';

  return (
    <div className={shellOffsetClass}>
      <SeoManager />

      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/search" element={<SearchPage />} />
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
      playerDiv.style.transform = 'translate3d(-10000px, -10000px, 0)';
      playerDiv.style.width = '320px';
      playerDiv.style.height = '180px';
      playerDiv.style.overflow = 'hidden';
      playerDiv.style.opacity = '0';
      playerDiv.style.pointerEvents = 'none';
      playerDiv.style.zIndex = '-1';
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
              <div className="relative min-h-screen w-full overflow-x-hidden">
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
