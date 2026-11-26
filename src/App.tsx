import { Suspense, lazy, useEffect, useRef } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { PlayerProvider, usePlayer } from '@/context/PlayerContext';
import { LayoutProvider, useLayout } from '@/context/LayoutContext';
import { Navigation } from '@/components/Navigation';
import { NetworkBanner } from '@/components/NetworkBanner';
import { MiniPlayer } from '@/components/MiniPlayer';
import { PlayerToast } from '@/components/PlayerToast';
import { AppNoticeToast } from '@/components/AppNoticeToast';
import { PWAInstallPrompt } from '@/components/PWAInstallPrompt';
import { PWAUpdatePrompt } from '@/components/PWAUpdatePrompt';
import { SeoManager } from '@/components/SeoManager';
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
    apiReady,
    playerStatus,
    playerErrorCode,
    playerNotice,
    isPlaying,
    currentTime,
    duration,
    playPause,
    next,
    previous,
    seekTo,
    toggleMute,
    isMuted,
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

  useEffect(() => {
    const playerContainer = document.getElementById('youtube-player');
    if (!playerContainer) return;

    const playerHost = document.getElementById('youtube-player-host');

    if (isNowPlayingPage && currentVideo && playerHost) {
      if (playerContainer.parentElement !== playerHost) {
        playerHost.appendChild(playerContainer);
      }

      playerContainer.style.position = 'absolute';
      playerContainer.style.top = '0';
      playerContainer.style.left = '0';
      playerContainer.style.transform = 'none';
      playerContainer.style.width = '100%';
      playerContainer.style.height = '100%';
      playerContainer.style.opacity = '1';
      playerContainer.style.pointerEvents = 'auto';
      playerContainer.style.zIndex = '1';
      return;
    }

    if (playerContainer.parentElement !== document.body) {
      document.body.appendChild(playerContainer);
    }

    playerContainer.style.position = 'fixed';
    playerContainer.style.top = '-10000px';
    playerContainer.style.left = '-10000px';
    playerContainer.style.transform = 'none';
    playerContainer.style.width = '320px';
    playerContainer.style.height = '180px';
    playerContainer.style.opacity = '0';
    playerContainer.style.pointerEvents = 'none';
    playerContainer.style.zIndex = '-1';
  }, [isNowPlayingPage, currentVideo]);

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
          playbackRate: 1,
          position: Math.min(currentTime, duration),
        });
      } catch {
        // Ignore unsupported position state updates
      }
    }

    try {
      mediaSession.setActionHandler('play', () => {
        if (!isPlaying) playPause();
      });
      mediaSession.setActionHandler('pause', () => {
        if (isPlaying) playPause();
      });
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
  }, [currentVideo, isPlaying, currentTime, duration, playPause, previous, next, seekTo]);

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
      playerDiv.style.top = '-10000px';
      playerDiv.style.left = '-10000px';
      playerDiv.style.transform = 'none';
      playerDiv.style.width = '320px';
      playerDiv.style.height = '180px';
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
    <Router>
      <LayoutProvider>
        <PlayerProvider>
          <div className="min-h-screen w-full overflow-x-hidden">
            <Navigation />
            <NetworkBanner />
            <PlayerWrapper />
          </div>
        </PlayerProvider>
      </LayoutProvider>
    </Router>
  );
}

export default App;
