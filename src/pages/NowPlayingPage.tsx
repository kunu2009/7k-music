import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  BellRing,
  Check,
  ChevronDown,
  Disc,
  Disc3,
  FileText,
  Gauge,
  Heart,
  Image as ImageIcon,
  ListMusic,
  Maximize2,
  MonitorPlay,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Radio,
  Repeat,
  Repeat1,
  Share,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { usePlayer } from '@/context/PlayerContext';
import { useFavorites } from '@/hooks/useStorage';
import { triggerHaptic } from '@/utils/feedback';
import { emitAppNotice } from '@/utils/appNotice';
import { LyricsSuggestion, lyricsApi, stripLrcTimestamps } from '@/utils/lyrics';
import { musicBrainzApi } from '@/utils/musicbrainz';
import { PlaybackSpeed, SleepTimerMode } from '@/types';
import { OptimizedArtwork } from '@/components/OptimizedArtwork';
import { LandscapeVinylPlayer } from '@/components/LandscapeVinylPlayer';
import { useCoverPalette } from '@/hooks/useCoverPalette';

type StageMode = 'cover' | 'vinyl' | 'cd' | 'video';

const SPEED_OPTIONS: PlaybackSpeed[] = [0.75, 1, 1.25, 1.5];
const VIEW_MODE_KEY = 'player.stageHardwareMode';
const TRACK_NOTIFY_KEY = 'player.trackNotifications';

const STAGE_STYLE_OPTIONS: Array<{
  mode: StageMode;
  label: string;
  icon: typeof Disc3;
}> = [
  { mode: 'cover', label: 'Cover', icon: ImageIcon },
  { mode: 'vinyl', label: 'Vinyl', icon: Disc3 },
  { mode: 'cd', label: 'CD', icon: Disc },
  { mode: 'video', label: 'Video', icon: MonitorPlay },
];

const SLEEP_OPTIONS: Array<{ mode: SleepTimerMode; label: string }> = [
  { mode: 'off', label: 'Off' },
  { mode: '15', label: '15m' },
  { mode: '30', label: '30m' },
  { mode: '45', label: '45m' },
  { mode: '60', label: '60m' },
  { mode: 'end_of_track', label: 'End' },
];

// Precompute two concentric rings of SL-1200 strobe dots for the turntable platter rim
const STROBE_DOTS = Array.from({ length: 72 }, (_, idx) => {
  const angle = (idx * 5 * Math.PI) / 180;
  const radius = idx % 2 === 0 ? 151 : 145;
  return {
    cx: +(160 + radius * Math.cos(angle)).toFixed(2),
    cy: +(160 + radius * Math.sin(angle)).toFixed(2),
    r: idx % 2 === 0 ? 1.55 : 1.15,
  };
});

export function NowPlayingPage() {
  const navigate = useNavigate();
  const {
    currentVideo,
    playerStatus,
    playerErrorCode,
    isPlaying,
    currentTime,
    duration,
    playPause,
    next,
    previous,
    seekTo,
    toggleMute,
    isMuted,
    queue,
    shuffle,
    repeat,
    playbackRate,
    sleepTimerMode,
    sleepRemainingSeconds,
    radioAutoplay,
    cyclePlayMode,
    setPlaybackRate,
    setSleepTimerMode,
    toggleRadioAutoplay,
    openQueue,
  } = usePlayer();

  const { isFavorite, addFavorite, removeFavorite } = useFavorites();
  const palette = useCoverPalette(currentVideo);

  const [stageMode, setStageMode] = useState<StageMode>(() => {
    try {
      const saved = localStorage.getItem(VIEW_MODE_KEY);
      if (saved === 'cover' || saved === 'cd' || saved === 'video' || saved === 'vinyl') {
        return saved;
      }
      return 'cover';
    } catch {
      return 'cover';
    }
  });
  const [trackAlertsEnabled, setTrackAlertsEnabled] = useState<boolean>(() => {
    try {
      return (
        localStorage.getItem(TRACK_NOTIFY_KEY) === 'true' &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      );
    } catch {
      return false;
    }
  });

  const [coverImgFailed, setCoverImgFailed] = useState(false);
  const [isLetterboxedCover, setIsLetterboxedCover] = useState(false);
  const [isSeeking, setIsSeeking] = useState(false);
  const [previewTime, setPreviewTime] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [showInfoPanel, setShowInfoPanel] = useState(false);
  const [lyrics, setLyrics] = useState<string>('');
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [lyricsSuggestions, setLyricsSuggestions] = useState<LyricsSuggestion[]>([]);
  const [pickingSuggestion, setPickingSuggestion] = useState(false);
  const [metadata, setMetadata] = useState<{
    releaseTitle?: string;
    releaseDate?: string;
    country?: string;
    genres?: string[];
    url?: string;
  } | null>(null);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [landscapeManual, setLandscapeManual] = useState(false);
  const [isAutoLandscape, setIsAutoLandscape] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(orientation: landscape) and (max-height: 580px)').matches;
  });
  const lastNotifiedIdRef = useRef<string | null>(null);
  const stageTouchRef = useRef<{ x: number; y: number } | null>(null);

  const favorite = currentVideo ? isFavorite(currentVideo.id) : false;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(orientation: landscape) and (max-height: 580px)');
    const update = () => setIsAutoLandscape(mq.matches);
    update();
    mq.addEventListener('change', update);
    window.addEventListener('resize', update);
    return () => {
      mq.removeEventListener('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  useEffect(() => {
    setCoverImgFailed(false);
    setIsLetterboxedCover(false);
  }, [currentVideo?.id]);

  useEffect(() => {
    if (!currentVideo) {
      navigate('/');
    }
  }, [currentVideo, navigate]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  useEffect(() => {
    const syncStageFromStorage = () => {
      try {
        const saved = localStorage.getItem(VIEW_MODE_KEY);
        if (saved === 'cover' || saved === 'cd' || saved === 'video' || saved === 'vinyl') {
          setStageMode(saved);
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('7k-settings-updated', syncStageFromStorage);
    return () => window.removeEventListener('7k-settings-updated', syncStageFromStorage);
  }, []);

  useEffect(() => {
    if (!shareFeedback) return;
    const timer = window.setTimeout(() => setShareFeedback(null), 2000);
    return () => window.clearTimeout(timer);
  }, [shareFeedback]);

  // Subtle OS/Browser track-change notification when user enabled Track Alerts
  useEffect(() => {
    if (!currentVideo || !trackAlertsEnabled || !isPlaying) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (lastNotifiedIdRef.current === currentVideo.id) return;

    lastNotifiedIdRef.current = currentVideo.id;
    try {
      const note = new Notification(currentVideo.title, {
        body: `${currentVideo.channelTitle} · Playing in 7K Music`,
        icon: `/api/youtube?action=cover&id=${encodeURIComponent(currentVideo.id)}`,
        badge: '/pwa-192x192.png',
        tag: '7k-music-now-playing',
        silent: true,
      });
      note.onclick = () => {
        window.focus();
        note.close();
      };
    } catch {
      // Ignore mobile browsers requiring ServiceWorkerRegistration.showNotification
    }
  }, [currentVideo, isPlaying, trackAlertsEnabled]);

  // Lazy-fetch Lyrics & Track Facts only when the Info drawer is opened
  useEffect(() => {
    if (!currentVideo || !showInfoPanel) return;
    let mounted = true;

    const loadLyricsAndMetadata = async () => {
      setLyrics('');
      setLyricsSuggestions([]);
      setLyricsLoading(true);
      setMetadata(null);
      setMetadataLoading(true);

      const [lyricsResult, metaResult] = await Promise.allSettled([
        lyricsApi.lookupLyrics(currentVideo.title, currentVideo.channelTitle),
        musicBrainzApi.getMetadata(currentVideo.title, currentVideo.channelTitle),
      ]);

      if (!mounted) return;

      if (lyricsResult.status === 'fulfilled') {
        const cleanLyrics = lyricsResult.value.lyrics
          ? stripLrcTimestamps(lyricsResult.value.lyrics)
          : null;
        setLyrics(cleanLyrics ?? 'Lyrics not found for this track yet.');
        setLyricsSuggestions(lyricsResult.value.suggestions);
      } else {
        setLyrics('Could not load lyrics right now.');
      }
      setLyricsLoading(false);

      if (metaResult.status === 'fulfilled' && metaResult.value) {
        setMetadata({
          releaseTitle: metaResult.value.releaseTitle,
          releaseDate: metaResult.value.releaseDate,
          country: metaResult.value.country,
          genres: metaResult.value.genres,
          url: metaResult.value.url,
        });
      }
      setMetadataLoading(false);
    };

    void loadLyricsAndMetadata();
    return () => {
      mounted = false;
    };
  }, [currentVideo, showInfoPanel]);

  if (!currentVideo) {
    return null;
  }

  const handleSwitchStageMode = (mode: StageMode) => {
    setStageMode(mode);
    try {
      localStorage.setItem(VIEW_MODE_KEY, mode);
      localStorage.setItem('7k-prefs-updated-at', String(Date.now()));
    } catch {
      // ignore
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('7k-sync-dirty'));
    }
  };

  const handleToggleTrackAlerts = async () => {
    if (typeof Notification === 'undefined') return;

    if (trackAlertsEnabled) {
      setTrackAlertsEnabled(false);
      localStorage.setItem(TRACK_NOTIFY_KEY, 'false');
      return;
    }

    if (Notification.permission === 'granted') {
      setTrackAlertsEnabled(true);
      localStorage.setItem(TRACK_NOTIFY_KEY, 'true');
      return;
    }

    if (Notification.permission !== 'denied') {
      const result = await Notification.requestPermission();
      if (result === 'granted') {
        setTrackAlertsEnabled(true);
        localStorage.setItem(TRACK_NOTIFY_KEY, 'true');
      }
    }
  };

  const handleToggleFavorite = async () => {
    if (favorite) {
      await removeFavorite(currentVideo.id);
    } else {
      await addFavorite(currentVideo);
    }
  };

  const handleShareTrack = async () => {
    const shareUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(currentVideo.id)}`;
    const shareTitle = `${currentVideo.title} — ${currentVideo.channelTitle}`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle,
          text: `Listening to ${shareTitle} on 7K Music`,
          url: shareUrl,
        });
        return;
      } catch {
        // User canceled or native share unsupported in WebView; try clipboard fallback
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(`${shareTitle} ${shareUrl}`);
        setShareFeedback('Link copied');
        emitAppNotice('Track link copied to clipboard');
        return;
      } catch {
        // ignore clipboard failure
      }
    }
    setShareFeedback('Ready to share');
    emitAppNotice(shareUrl);
  };

  const handlePickSuggestion = async (suggestion: LyricsSuggestion) => {
    setPickingSuggestion(true);
    try {
      const picked = await lyricsApi.getLyrics(suggestion.trackName, suggestion.artistName);
      setLyrics(
        picked ? stripLrcTimestamps(picked) : 'Lyrics not found for the selected suggestion.'
      );
    } catch {
      setLyrics('Could not load lyrics for the selected suggestion.');
    } finally {
      setPickingSuggestion(false);
    }
  };

  const calculateSeekTime = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pointerX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const percent = rect.width > 0 ? pointerX / rect.width : 0;
    return percent * duration;
  };

  const handleSeekStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const newTime = calculateSeekTime(e);
    setIsSeeking(true);
    setPreviewTime(newTime);
    seekTo(newTime);
  };

  const handleSeekMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isSeeking || duration <= 0) return;
    const newTime = calculateSeekTime(e);
    setPreviewTime(newTime);
    seekTo(newTime);
  };

  const handleSeekEnd = () => {
    setIsSeeking(false);
    setPreviewTime(null);
  };

  const formatTime = (seconds: number) => {
    const safe = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const activeTime = previewTime ?? currentTime;
  const progress = duration > 0 ? Math.min(100, Math.max(0, (activeTime / duration) * 100)) : 0;
  const remainingTime = duration > 0 ? Math.max(0, duration - activeTime) : 0;
  const isLoadingState = playerStatus === 'loading' || playerStatus === 'buffering';

  const withHaptic = (action: () => void, intensity: 'light' | 'medium' = 'light') => () => {
    triggerHaptic(intensity);
    action();
  };

  const sleepStatusLabel =
    sleepTimerMode === 'end_of_track'
      ? 'End of track'
      : sleepRemainingSeconds !== null
        ? `${Math.ceil(sleepRemainingSeconds / 60)}m left`
        : 'Off';

  const contextHeading = favorite
    ? 'Liked Songs'
    : queue.length > 1
      ? 'Playing Queue'
      : 'Now Playing';

  // High-res cover artwork with same-origin fallback for crisp square->round cropping
  const primaryCoverUrl =
    currentVideo.thumbnails.high ||
    currentVideo.thumbnails.medium ||
    `/api/youtube?action=cover&id=${encodeURIComponent(currentVideo.id)}`;
  const discCoverUrl = coverImgFailed
    ? `/api/youtube?action=cover&id=${encodeURIComponent(currentVideo.id)}`
    : primaryCoverUrl;

  const supportsWebNotifications = typeof Notification !== 'undefined';
  const isCoverMode = stageMode === 'cover';
  const playModeActive = shuffle || repeat !== 'off';
  const playModeLabel = shuffle
    ? 'Shuffle'
    : repeat === 'all'
      ? 'Repeat All'
      : repeat === 'one'
        ? 'Repeat 1'
        : 'Order';

  const handleStageTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    stageTouchRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleStageTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = stageTouchRef.current;
    stageTouchRef.current = null;
    const touch = e.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dy) > 78 && Math.abs(dy) > Math.abs(dx) * 1.4 && dy > 0) {
      triggerHaptic('light');
      navigate('/');
      return;
    }
    if (Math.abs(dx) > 68 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      triggerHaptic('light');
      if (dx < 0) next();
      else previous();
    }
  };

  if ((isAutoLandscape || landscapeManual) && stageMode !== 'video') {
    return (
      <LandscapeVinylPlayer
        video={currentVideo}
        palette={palette}
        isPlaying={isPlaying}
        isFavorite={favorite}
        currentTime={currentTime}
        duration={duration}
        isAutoLandscape={isAutoLandscape}
        onPlayPause={playPause}
        onNext={next}
        onPrevious={previous}
        onSeek={seekTo}
        onToggleFavorite={() => void handleToggleFavorite()}
        onMinimize={() => navigate('/')}
        onExitLandscape={() => setLandscapeManual(false)}
      />
    );
  }

  return (
    <div className="relative w-full min-h-[100dvh] md:min-h-[calc(100dvh-4rem)] overflow-x-clip px-5 sm:px-6 pt-[calc(0.65rem+env(safe-area-inset-top))] md:pt-4 pb-[calc(1.1rem+env(safe-area-inset-bottom))] md:pb-5 text-white flex flex-col justify-between">
      {/* Full-Bleed Dynamic Cover-Color Immersion Canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden transition-all duration-1000 ease-out"
        style={{
          background: isCoverMode
            ? `linear-gradient(180deg, ${palette.canvasTop} 0%, ${palette.canvasMid} 52%, ${palette.canvasBottom} 100%)`
            : `linear-gradient(170deg, ${palette.canvasTop} 0%, ${palette.canvasMid} 54%, ${palette.canvasBottom} 100%)`,
        }}
      >
        <img
          src={discCoverUrl}
          alt=""
          referrerPolicy="no-referrer"
          className={`w-full h-full object-cover blur-3xl scale-125 transition-opacity duration-700 ${
            isCoverMode ? 'opacity-[0.14]' : 'opacity-[0.30]'
          }`}
        />
        <div
          className="absolute inset-0 transition-all duration-1000 ease-out"
          style={{
            background: isCoverMode
              ? `radial-gradient(680px 440px at 50% 24%, rgba(${palette.primaryRgb}, 0.24), transparent 66%), linear-gradient(180deg, rgba(0, 0, 0, 0.04) 0%, rgba(0, 0, 0, 0.28) 100%)`
              : `radial-gradient(740px 500px at 50% 24%, rgba(${palette.primaryRgb}, 0.44), transparent 64%), radial-gradient(600px 460px at 82% 78%, rgba(${palette.secondaryRgb}, 0.28), transparent 62%), linear-gradient(180deg, rgba(0, 0, 0, 0.08) 0%, rgba(0, 0, 0, 0.34) 100%)`,
          }}
        />
      </div>

      {/* Main Single-Viewport Stage */}
      <div className="relative mx-auto w-full max-w-md lg:max-w-5xl flex-1 flex flex-col justify-between gap-2 sm:gap-4 min-h-0">
        {/* Top Minimal Chrome: Down Arrow (Home) · Context Label · 3-Dot Action Menu */}
        <header className="relative z-30 flex items-center justify-between gap-2 shrink-0 h-12">
          <button
            type="button"
            onClick={withHaptic(() => navigate('/'))}
            aria-label="Go to home"
            className="min-w-[44px] min-h-[44px] -ml-2 rounded-full hover:bg-white/10 active:bg-white/15 inline-flex items-center justify-center text-white/95 transition-colors shrink-0"
          >
            <ChevronDown className="w-6 h-6" />
          </button>

          <p className="text-xs sm:text-sm font-semibold tracking-wide text-white/95 truncate text-center px-2">
            {contextHeading}
          </p>

          <div className="relative shrink-0 flex items-center gap-0.5 -mr-2">
            <button
              type="button"
              onClick={withHaptic(() => {
                if (stageMode === 'video') {
                  handleSwitchStageMode('vinyl');
                }
                setLandscapeManual(true);
              })}
              aria-label="Open landscape vinyl player"
              title="Landscape Vinyl"
              className="min-w-[44px] min-h-[44px] rounded-full hover:bg-white/10 active:bg-white/15 inline-flex items-center justify-center text-white/85 hover:text-white transition-colors"
            >
              <Maximize2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={withHaptic(() => setMenuOpen((prev) => !prev))}
              aria-label="Player options"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="min-w-[44px] min-h-[44px] rounded-full hover:bg-white/10 active:bg-white/15 inline-flex items-center justify-center text-white/95 transition-colors"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>

            {menuOpen && (
              <>
                <div
                  aria-hidden="true"
                  onClick={() => setMenuOpen(false)}
                  className="fixed inset-0 z-30"
                />
                <div
                  role="menu"
                  aria-label="Player customization and tools"
                  className="absolute right-0 top-12 z-40 w-[min(86vw,320px)] rounded-2xl border bg-slate-950/92 backdrop-blur-2xl shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-3.5 space-y-3.5 text-white"
                  style={{ borderColor: 'rgba(255, 255, 255, 0.16)' }}
                >
                  {/* Style Switcher: Cover / Vinyl / CD / Video */}
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-white/55 px-1">
                      Player Style
                    </span>
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/10">
                      {STAGE_STYLE_OPTIONS.map(({ mode, label, icon: Icon }) => {
                        const active = stageMode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            role="menuitemradio"
                            aria-checked={active}
                            onClick={withHaptic(() => {
                              handleSwitchStageMode(mode);
                              setMenuOpen(false);
                            })}
                            className={`flex flex-col items-center justify-center gap-1 py-2 px-1 min-h-[44px] rounded-lg text-[11px] font-semibold transition-colors ${
                              active
                                ? 'bg-white text-slate-950 shadow-sm'
                                : 'text-white/75 hover:text-white hover:bg-white/[0.08]'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Quick Toggles: Share, Lyrics, Notifications, Radio, Sound */}
                  <div className="space-y-1 border-t border-white/10 pt-2">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={withHaptic(() => {
                        setMenuOpen(false);
                        void handleShareTrack();
                      })}
                      className="w-full flex items-center justify-between gap-3 px-2.5 min-h-[44px] rounded-xl hover:bg-white/10 text-sm font-medium transition-colors text-left"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Share className="w-4 h-4 text-white/75" />
                        <span>Share Track</span>
                      </span>
                      <span className="text-xs font-semibold text-white/50">Link</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={withHaptic(() => {
                        setShowInfoPanel((v) => !v);
                        setMenuOpen(false);
                      })}
                      className="w-full flex items-center justify-between gap-3 px-2.5 min-h-[44px] rounded-xl hover:bg-white/10 text-sm font-medium transition-colors text-left"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <FileText className="w-4 h-4 text-white/75" />
                        <span>Lyrics &amp; Credits</span>
                      </span>
                      <span
                        className="text-xs font-semibold"
                        style={{ color: showInfoPanel ? palette.primary : 'rgba(255,255,255,0.5)' }}
                      >
                        {showInfoPanel ? 'Open' : 'View'}
                      </span>
                    </button>

                    {supportsWebNotifications && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={withHaptic(() => {
                          void handleToggleTrackAlerts();
                        })}
                        className="w-full flex items-center justify-between gap-3 px-2.5 min-h-[44px] rounded-xl hover:bg-white/10 text-sm font-medium transition-colors text-left"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          {trackAlertsEnabled ? (
                            <BellRing className="w-4 h-4" style={{ color: palette.primary }} />
                          ) : (
                            <Bell className="w-4 h-4 text-white/75" />
                          )}
                          <span>Track Notifications</span>
                        </span>
                        <span
                          className="text-xs font-semibold"
                          style={{
                            color: trackAlertsEnabled ? palette.primary : 'rgba(255,255,255,0.5)',
                          }}
                        >
                          {trackAlertsEnabled ? 'On' : 'Off'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={withHaptic(toggleRadioAutoplay)}
                      className="w-full flex items-center justify-between gap-3 px-2.5 min-h-[44px] rounded-xl hover:bg-white/10 text-sm font-medium transition-colors text-left"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Radio
                          className="w-4 h-4"
                          style={{ color: radioAutoplay ? palette.primary : 'rgba(255,255,255,0.75)' }}
                        />
                        <span>Radio Autoplay</span>
                      </span>
                      <span
                        className="text-xs font-semibold"
                        style={{ color: radioAutoplay ? palette.primary : 'rgba(255,255,255,0.5)' }}
                      >
                        {radioAutoplay ? 'On' : 'Off'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={withHaptic(toggleMute)}
                      className="w-full flex items-center justify-between gap-3 px-2.5 min-h-[44px] rounded-xl hover:bg-white/10 text-sm font-medium transition-colors text-left"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        {isMuted ? (
                          <VolumeX className="w-4 h-4 text-rose-300" />
                        ) : (
                          <Volume2 className="w-4 h-4 text-white/75" />
                        )}
                        <span>Sound</span>
                      </span>
                      <span className="text-xs font-semibold text-white/60">
                        {isMuted ? 'Muted' : 'Active'}
                      </span>
                    </button>
                  </div>

                  {/* Playback Speed Counter */}
                  <div className="border-t border-white/10 pt-2.5 space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold text-white/75">
                        <Gauge className="w-3.5 h-3.5" />
                        <span>Playback Speed</span>
                      </span>
                      <span className="text-xs font-semibold tabular-nums text-white/90">
                        {playbackRate}x
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {SPEED_OPTIONS.map((rate) => {
                        const active = playbackRate === rate;
                        return (
                          <button
                            key={rate}
                            type="button"
                            onClick={withHaptic(() => setPlaybackRate(rate))}
                            className={`min-h-[38px] rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                              active
                                ? 'bg-white text-slate-950'
                                : 'bg-white/[0.06] text-white/80 hover:bg-white/15'
                            }`}
                          >
                            {rate}x
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Sleep Timer */}
                  <div className="border-t border-white/10 pt-2.5 space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold text-white/75">
                        <Moon className="w-3.5 h-3.5" />
                        <span>Sleep Timer</span>
                      </span>
                      <span
                        className="text-xs font-semibold tabular-nums"
                        style={{
                          color: sleepTimerMode !== 'off' ? palette.primary : 'rgba(255,255,255,0.5)',
                        }}
                      >
                        {sleepStatusLabel}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {SLEEP_OPTIONS.map((opt) => {
                        const active = sleepTimerMode === opt.mode;
                        return (
                          <button
                            key={opt.mode}
                            type="button"
                            onClick={withHaptic(() => setSleepTimerMode(opt.mode))}
                            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                              active
                                ? 'bg-white text-slate-950'
                                : 'bg-white/[0.06] text-white/80 hover:bg-white/15'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </header>

        {/* Responsive Core Stage + Controls Grid */}
        <div
          className={`flex-1 min-h-0 flex flex-col justify-between lg:grid lg:items-center lg:gap-10 ${
            showInfoPanel
              ? 'lg:grid-cols-[minmax(0,1fr)_360px]'
              : 'lg:grid-cols-1 lg:max-w-md lg:mx-auto lg:w-full'
          }`}
        >
          <div className="flex-1 flex flex-col items-center justify-end gap-2 sm:gap-4 w-full min-h-0">
            {/* Artwork / Hardware Stage (Swipe left/right to skip, swipe down to minimize) */}
            <div
              onTouchStart={handleStageTouchStart}
              onTouchEnd={handleStageTouchEnd}
              className="relative w-full flex-1 flex items-center justify-center py-2 min-h-0"
            >
              {stageMode === 'cover' && (
                <div
                  onClick={withHaptic(playPause, 'medium')}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      playPause();
                    }
                  }}
                  aria-label={isPlaying ? 'Pause track' : 'Play track'}
                  className="relative w-full max-w-[min(88vw,46dvh,400px)] sm:max-w-[min(78vw,46dvh,420px)] aspect-square rounded-xl sm:rounded-2xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.48)] cursor-pointer select-none bg-black/25"
                >
                  <img
                    src={discCoverUrl}
                    alt={currentVideo.title}
                    referrerPolicy="no-referrer"
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                        const ratio = img.naturalWidth / img.naturalHeight;
                        setIsLetterboxedCover(ratio > 1.24 && ratio < 1.44);
                      }
                    }}
                    onError={() => setCoverImgFailed(true)}
                    className={`w-full h-full object-cover transition-transform duration-300 ${
                      isLetterboxedCover ? 'scale-[1.36]' : 'scale-100'
                    }`}
                  />
                </div>
              )}

              {stageMode === 'vinyl' && (
                <div className="relative flex items-center justify-center">
                  {/* Ambient Cover Glow Halo */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute w-[min(70vw,37dvh,300px)] h-[min(70vw,37dvh,300px)] sm:w-[min(54vw,43dvh,350px)] sm:h-[min(54vw,43dvh,350px)] rounded-full blur-2xl transition-all duration-700"
                    style={{
                      background: `radial-gradient(circle, rgba(${palette.primaryRgb}, ${
                        isPlaying ? 0.56 : 0.28
                      }) 0%, rgba(${palette.secondaryRgb}, 0.24) 48%, transparent 72%)`,
                    }}
                  />

                  {/* SL-1200MK7 Inspired Turntable Platter */}
                  <div
                    onClick={withHaptic(playPause, 'medium')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        playPause();
                      }
                    }}
                    aria-label={isPlaying ? 'Pause turntable' : 'Play turntable'}
                    className="relative w-[min(66vw,36dvh,268px)] h-[min(66vw,36dvh,268px)] sm:w-[min(48vw,39dvh,306px)] sm:h-[min(48vw,39dvh,306px)] shrink-0 cursor-pointer select-none"
                  >
                    {/* Strobe Power LED Dot (top-left of platter) */}
                    <div
                      aria-hidden="true"
                      className="absolute -top-1 -left-1 sm:top-0 sm:left-0 w-5 h-5 rounded-full bg-gradient-to-br from-slate-200 to-slate-500 p-[3px] shadow-md flex items-center justify-center z-[4]"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full transition-colors duration-500"
                        style={{
                          backgroundColor: isPlaying ? '#34d399' : '#64748b',
                          boxShadow: isPlaying ? '0 0 8px #34d399' : 'none',
                        }}
                      />
                    </div>

                    {/* Dotted Metallic Strobe Platter Rim */}
                    <div
                      className="absolute inset-0 rounded-full shadow-[0_22px_50px_rgba(0,0,0,0.68)]"
                      style={{
                        background:
                          'radial-gradient(circle, #14171f 62%, #232732 70%, #0d1016 74%, #262b36 100%)',
                      }}
                    >
                      <svg
                        viewBox="0 0 320 320"
                        className="w-full h-full disc-spin opacity-85"
                        style={{ animationPlayState: isPlaying ? 'running' : 'paused' }}
                        aria-hidden="true"
                      >
                        {STROBE_DOTS.map((dot, idx) => (
                          <circle
                            key={idx}
                            cx={dot.cx}
                            cy={dot.cy}
                            r={dot.r}
                            fill="rgba(226, 232, 240, 0.82)"
                          />
                        ))}
                      </svg>
                    </div>

                    {/* Grooved Matte-Black Vinyl Disc */}
                    <div
                      className="absolute inset-[6.2%] rounded-full overflow-hidden disc-spin border border-white/10"
                      style={{
                        animationPlayState: isPlaying ? 'running' : 'paused',
                        background: `
                          repeating-radial-gradient(
                            circle at center,
                            rgba(255, 255, 255, 0.055) 0px,
                            rgba(255, 255, 255, 0.055) 1px,
                            rgba(11, 13, 18, 0.98) 2px,
                            rgba(11, 13, 18, 0.98) 5.5px
                          )
                        `,
                        boxShadow: 'inset 0 0 22px rgba(0, 0, 0, 0.85)',
                      }}
                    >
                      {/* Glossy Diagonal Turntable Light Reflection */}
                      <div
                        className="absolute inset-0 rounded-full opacity-75"
                        style={{
                          background: `conic-gradient(from 40deg, transparent 0deg, rgba(255,255,255,0.14) 38deg, transparent 84deg, rgba(${palette.primaryRgb}, 0.14) 170deg, transparent 225deg, rgba(255,255,255,0.12) 265deg, transparent 320deg)`,
                        }}
                      />

                      {/* Pure Rotating Cover-Art Label in Center (NO video / NO YouTube UI) */}
                      <div className="absolute inset-[23.5%] rounded-full overflow-hidden border-[3px] border-neutral-900/90 shadow-[0_0_18px_rgba(0,0,0,0.75)]">
                        <img
                          src={discCoverUrl}
                          alt={currentVideo.title}
                          referrerPolicy="no-referrer"
                          onError={() => setCoverImgFailed(true)}
                          className="w-full h-full object-cover scale-[1.42]"
                        />
                        {/* Classic Vinyl Center Spindle Pin */}
                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                          <span className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-gradient-to-br from-slate-200 to-slate-500 border border-black/50 shadow-inner flex items-center justify-center">
                            <span className="w-1.5 h-1.5 rounded-full bg-neutral-900" />
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* Champagne-Gold S-Shaped Articulated Tonearm */}
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute -top-2 -right-4 sm:-right-5 z-[10] origin-[76%_16%] transition-transform duration-700 ease-out ${
                        isPlaying ? 'rotate-[13deg]' : '-rotate-[16deg]'
                      }`}
                    >
                      <svg
                        width="86"
                        height="146"
                        viewBox="0 0 86 146"
                        fill="none"
                        className="w-14 h-24 sm:w-18 sm:h-28 drop-shadow-[0_10px_14px_rgba(0,0,0,0.65)]"
                      >
                        <defs>
                          <linearGradient id="tonearmGold" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="#f3e3b3" />
                            <stop offset="50%" stopColor="#caa75e" />
                            <stop offset="100%" stopColor="#8f6f2e" />
                          </linearGradient>
                        </defs>
                        {/* Tonearm Gimbal Base */}
                        <circle cx="62" cy="24" r="18" fill="#181b22" stroke="rgba(255,255,255,0.18)" strokeWidth="1.5" />
                        <circle cx="62" cy="24" r="12" fill="#262a34" />
                        {/* Counterweight & Gold Pivot */}
                        <rect x="57" y="4" width="10" height="10" rx="2" fill="url(#tonearmGold)" />
                        <circle cx="62" cy="24" r="4.5" fill="url(#tonearmGold)" />
                        {/* S-Shaped Champagne Tonearm Tube */}
                        <path
                          d="M62 28 C62 56, 68 82, 54 104 L42 119"
                          stroke="url(#tonearmGold)"
                          strokeWidth="4.2"
                          strokeLinecap="round"
                        />
                        {/* Black Cartridge Headshell */}
                        <g transform="translate(27 113) rotate(36)">
                          <rect x="0" y="0" width="18" height="9" rx="2.5" fill="#12141a" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
                          <circle cx="5" cy="4.5" r="1.4" fill="#e2e8f0" />
                          <circle cx="11" cy="4.5" r="1.4" fill="#e2e8f0" />
                        </g>
                      </svg>
                    </div>
                  </div>
                </div>
              )}

              {stageMode === 'cd' && (
                <div className="relative flex flex-col items-center justify-center">
                  {/* Muji-Inspired Translucent Wall-Mounted CD Deck */}
                  <div
                    onClick={withHaptic(playPause, 'medium')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        playPause();
                      }
                    }}
                    aria-label={isPlaying ? 'Pause CD deck' : 'Play CD deck'}
                    className="relative w-[min(66vw,35dvh,258px)] h-[min(66vw,35dvh,258px)] sm:w-[min(48vw,38dvh,292px)] sm:h-[min(48vw,38dvh,292px)] rounded-[28px] p-[9.5%] backdrop-blur-xl border border-white/20 shadow-[0_24px_54px_rgba(0,0,0,0.52),inset_0_1px_1px_rgba(255,255,255,0.28)] cursor-pointer select-none flex items-center justify-center transition-colors duration-700"
                    style={{ backgroundColor: palette.deckTint }}
                  >
                    {/* Left & Right Subtle Speaker Dot Grilles */}
                    <div
                      aria-hidden="true"
                      className="hidden sm:grid grid-cols-2 gap-1 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-35"
                    >
                      {Array.from({ length: 10 }).map((_, i) => (
                        <span key={i} className="w-1 h-1 rounded-full bg-white" />
                      ))}
                    </div>
                    <div
                      aria-hidden="true"
                      className="hidden sm:grid grid-cols-2 gap-1 absolute right-2.5 top-1/2 -translate-y-1/2 opacity-35"
                    >
                      {Array.from({ length: 10 }).map((_, i) => (
                        <span key={i} className="w-1 h-1 rounded-full bg-white" />
                      ))}
                    </div>

                    {/* Recessed Circular CD Well */}
                    <div className="relative w-full h-full rounded-full overflow-hidden bg-black/50 ring-1 ring-black/35 shadow-[inset_0_4px_14px_rgba(0,0,0,0.65)]">
                      {/* Full-Bleed Rotating CD Artwork */}
                      <div
                        className="w-full h-full disc-spin"
                        style={{ animationPlayState: isPlaying ? 'running' : 'paused' }}
                      >
                        <img
                          src={discCoverUrl}
                          alt={currentVideo.title}
                          referrerPolicy="no-referrer"
                          onError={() => setCoverImgFailed(true)}
                          className="w-full h-full object-cover scale-[1.42]"
                        />
                        {/* Subtle Iridescent CD Sheen */}
                        <div
                          className="absolute inset-0 rounded-full pointer-events-none opacity-35"
                          style={{
                            background:
                              'conic-gradient(from 20deg, transparent 0deg, rgba(255,255,255,0.28) 42deg, transparent 90deg, rgba(255,255,255,0.22) 220deg, transparent 275deg)',
                          }}
                        />
                      </div>

                      {/* Iconic 3-Spoke Metallic CD Spindle Hub */}
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <div className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-neutral-950/90 border border-white/25 shadow-lg flex items-center justify-center">
                          <span className="absolute w-1 h-4 bg-slate-200/85 rounded-full -translate-y-1.5 rotate-0 origin-bottom" />
                          <span className="absolute w-1 h-4 bg-slate-200/85 rounded-full -translate-y-1.5 rotate-[120deg] origin-bottom" />
                          <span className="absolute w-1 h-4 bg-slate-200/85 rounded-full -translate-y-1.5 rotate-[240deg] origin-bottom" />
                          <span className="w-3 h-3 rounded-full bg-neutral-900 border border-white/20 z-[1]" />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Interactive Pull-Cord Switch (Tapping pulls & toggles Play/Pause) */}
                  <button
                    type="button"
                    onClick={withHaptic(playPause, 'medium')}
                    aria-label={isPlaying ? 'Pull cord to pause' : 'Pull cord to play'}
                    className="group -mt-0.5 flex flex-col items-center focus:outline-none"
                  >
                    <span className="w-[2px] h-4 sm:h-5 bg-white/45 group-active:h-6 transition-all" />
                    <span className="w-2.5 h-3.5 rounded-b-md rounded-t-sm bg-white/75 group-hover:bg-white shadow-md transition-colors" />
                  </button>
                </div>
              )}

              {stageMode === 'video' && (
                <div
                  className="mx-auto w-full max-w-[min(100%,calc(36dvh*16/9))] sm:max-w-[min(100%,calc(42dvh*16/9))] aspect-video rounded-2xl relative overflow-hidden border transition-colors duration-700"
                  style={{
                    borderColor: palette.borderTint,
                    boxShadow: `0 18px 44px rgba(0, 0, 0, 0.52)`,
                  }}
                >
                  <OptimizedArtwork
                    art="vinylSpin"
                    priority
                    className="absolute inset-0 w-full h-full opacity-40 pointer-events-none"
                  />
                  <img
                    src={discCoverUrl}
                    alt={currentVideo.title}
                    referrerPolicy="no-referrer"
                    onError={() => setCoverImgFailed(true)}
                    className="absolute inset-0 w-full h-full object-cover opacity-35 blur-sm scale-105 pointer-events-none"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-black/45 pointer-events-none" />
                  <div id="youtube-player-host" data-disc="false" className="absolute inset-0 z-[1]" />
                </div>
              )}

              {isLoadingState && (
                <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 z-[28] rounded-md bg-black/75 border border-white/15 px-2.5 py-0.5 text-[10px] font-medium text-white/90">
                  {playerStatus === 'buffering' ? 'Buffering…' : 'Loading…'}
                </div>
              )}
            </div>

            {/* Bottom-Anchored Track Info + Scrubber + Transport + Unified Mode/Queue */}
            <div className="w-full shrink-0 space-y-3 sm:space-y-3.5 pt-1">
              <div className="flex items-center justify-between gap-3 min-w-0">
                <div className="min-w-0 flex-1">
                  <h1 className="text-[22px] sm:text-3xl font-bold tracking-tight truncate leading-snug text-white">
                    {currentVideo.title}
                  </h1>
                  <p className="text-sm sm:text-base text-white/75 font-medium truncate mt-0.5">
                    {playerStatus === 'error'
                      ? `Unavailable${playerErrorCode ? ` (${playerErrorCode})` : ''} · Skipping…`
                      : currentVideo.channelTitle}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={withHaptic(handleToggleFavorite)}
                  aria-label={favorite ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
                  className="min-w-[44px] min-h-[44px] -mr-1.5 rounded-full hover:bg-white/10 inline-flex items-center justify-center transition-colors shrink-0"
                >
                  {isCoverMode ? (
                    favorite ? (
                      <span
                        className="w-7 h-7 rounded-full inline-flex items-center justify-center shadow-md"
                        style={{ backgroundColor: palette.primary, color: palette.onPrimary }}
                      >
                        <Check className="w-4 h-4 stroke-[3]" />
                      </span>
                    ) : (
                      <span className="w-7 h-7 rounded-full border-2 border-white/75 text-white/85 inline-flex items-center justify-center">
                        <Plus className="w-4 h-4 stroke-[2.5]" />
                      </span>
                    )
                  ) : (
                    <Heart
                      className={`w-6 h-6 ${
                        favorite ? 'fill-rose-400 text-rose-400' : 'text-white/80'
                      }`}
                    />
                  )}
                </button>
              </div>

              {/* Clean Minimal Tactile Scrubber */}
              <div>
                <div
                  onPointerDown={handleSeekStart}
                  onPointerMove={handleSeekMove}
                  onPointerUp={handleSeekEnd}
                  onPointerCancel={handleSeekEnd}
                  onPointerLeave={handleSeekEnd}
                  className="py-2.5 cursor-pointer group touch-none"
                >
                  <div className="relative h-[4px] bg-white/25 rounded-full">
                    <div
                      className="absolute h-full rounded-full transition-[width] duration-75"
                      style={{
                        width: `${progress}%`,
                        background: isCoverMode
                          ? '#ffffff'
                          : `linear-gradient(90deg, #ffffff 0%, ${palette.primary} 100%)`,
                        boxShadow: isCoverMode
                          ? 'none'
                          : `0 0 12px rgba(${palette.primaryRgb}, 0.65)`,
                      }}
                    />
                    <div
                      className="absolute w-3.5 h-3.5 bg-white rounded-full -translate-y-1/2 top-1/2 transition-transform group-hover:scale-125"
                      style={{
                        left: `${progress}%`,
                        marginLeft: '-7px',
                        boxShadow: isCoverMode
                          ? '0 2px 6px rgba(0,0,0,0.45)'
                          : `0 0 12px rgba(${palette.primaryRgb}, 0.8), 0 2px 6px rgba(0,0,0,0.45)`,
                      }}
                    />
                  </div>
                </div>
                <div className="flex justify-between text-xs font-medium text-white/70 tabular-nums leading-none mt-0.5">
                  <span>{formatTime(activeTime)}</span>
                  <span>
                    {isCoverMode && duration > 0
                      ? `-${formatTime(remainingTime)}`
                      : formatTime(duration)}
                  </span>
                </div>
              </div>

              {/* Clean Centered Transport Row */}
              <div className="flex items-center justify-center gap-7 sm:gap-9 pt-0.5">
                <button
                  type="button"
                  onClick={withHaptic(previous)}
                  aria-label="Previous track"
                  className={`min-w-[48px] min-h-[48px] inline-flex items-center justify-center rounded-full active:scale-95 text-white transition-all ${
                    isCoverMode
                      ? 'hover:bg-white/10'
                      : 'bg-white/[0.10] hover:bg-white/[0.18] shadow-md'
                  }`}
                >
                  <SkipBack className="w-7 h-7 fill-white" />
                </button>

                <button
                  type="button"
                  onClick={withHaptic(playPause, 'medium')}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="w-16 h-16 sm:w-[68px] sm:h-[68px] active:scale-95 rounded-full flex items-center justify-center transition-transform duration-200 hover:scale-105 text-slate-950"
                  style={{
                    background: isCoverMode
                      ? '#ffffff'
                      : `linear-gradient(145deg, #ffffff 15%, ${palette.primary} 100%)`,
                    boxShadow: isCoverMode
                      ? '0 10px 28px rgba(0, 0, 0, 0.35)'
                      : `0 10px 30px rgba(0,0,0,0.36), 0 0 28px rgba(${palette.primaryRgb}, 0.58)`,
                  }}
                >
                  {isPlaying ? (
                    <Pause className="w-7 h-7 fill-slate-950" />
                  ) : (
                    <Play className="w-7 h-7 fill-slate-950 ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={withHaptic(next)}
                  aria-label="Next track"
                  className={`min-w-[48px] min-h-[48px] inline-flex items-center justify-center rounded-full active:scale-95 text-white transition-all ${
                    isCoverMode
                      ? 'hover:bg-white/10'
                      : 'bg-white/[0.10] hover:bg-white/[0.18] shadow-md'
                  }`}
                >
                  <SkipForward className="w-7 h-7 fill-white" />
                </button>
              </div>

              {/* Grounded Bottom Bar: Unified Shuffle/Repeat Toggle (Left) · Status · Queue (Right) */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={withHaptic(cyclePlayMode)}
                  aria-label={`Playback mode: ${playModeLabel}. Tap to switch.`}
                  title={`Mode: ${playModeLabel}`}
                  className="min-h-[44px] px-2.5 -ml-2.5 rounded-full hover:bg-white/10 active:bg-white/15 inline-flex items-center gap-2 transition-colors shrink-0"
                  style={{
                    color: playModeActive ? palette.primary : 'rgba(255, 255, 255, 0.7)',
                  }}
                >
                  {shuffle ? (
                    <Shuffle className="w-[18px] h-[18px]" />
                  ) : repeat === 'one' ? (
                    <Repeat1 className="w-[18px] h-[18px]" />
                  ) : (
                    <Repeat className="w-[18px] h-[18px]" />
                  )}
                  <span className="text-xs font-semibold tracking-wide">{playModeLabel}</span>
                </button>

                <div className="min-w-0 text-xs text-white/65 truncate text-center">
                  {shareFeedback ? (
                    <span className="text-white/90 font-medium">{shareFeedback}</span>
                  ) : sleepTimerMode !== 'off' ? (
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Moon className="w-3.5 h-3.5" />
                      <span>{sleepStatusLabel}</span>
                    </span>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={withHaptic(openQueue)}
                  aria-label={`Open queue (${queue.length})`}
                  title="Queue"
                  className="min-w-[44px] min-h-[44px] -mr-2 rounded-full hover:bg-white/10 active:bg-white/15 inline-flex items-center justify-center text-white/85 hover:text-white transition-colors shrink-0"
                >
                  <ListMusic className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>

          {/* Optional Lyrics & Track Info Overlay Sheet / Desktop Side Panel */}
          {showInfoPanel && (
            <aside
              className="fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom))] top-16 z-40 lg:static lg:inset-auto lg:z-auto rounded-3xl border backdrop-blur-2xl overflow-hidden flex flex-col max-h-[78dvh] lg:h-[min(68dvh,560px)] shadow-2xl"
              style={{
                borderColor: 'rgba(255, 255, 255, 0.16)',
                backgroundColor: 'rgba(8, 12, 24, 0.88)',
              }}
            >
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 shrink-0">
                <span className="text-sm font-semibold text-white">Lyrics &amp; Track Info</span>
                <button
                  type="button"
                  onClick={withHaptic(() => setShowInfoPanel(false))}
                  aria-label="Close lyrics and info"
                  className="w-8 h-8 rounded-full hover:bg-white/10 inline-flex items-center justify-center text-white/75 hover:text-white transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm">
                {(metadataLoading || metadata) && (
                  <div className="space-y-1 text-xs text-white/75 pb-3 border-b border-white/10">
                    {metadataLoading && !metadata && <p>Checking track credits…</p>}
                    {metadata?.releaseTitle && (
                      <p>
                        <span className="text-white/50">Release: </span>
                        <span className="text-white">{metadata.releaseTitle}</span>
                      </p>
                    )}
                    {(metadata?.releaseDate || metadata?.country) && (
                      <p className="tabular-nums">
                        {[metadata.releaseDate, metadata.country].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    {metadata?.genres && metadata.genres.length > 0 && (
                      <p>{metadata.genres.slice(0, 4).join(' · ')}</p>
                    )}
                  </div>
                )}

                {lyricsLoading ? (
                  <p className="text-white/70">Loading lyrics…</p>
                ) : (
                  <>
                    <p className="text-white/85 whitespace-pre-wrap leading-6">{lyrics}</p>
                    {lyrics.startsWith('Lyrics not found') && lyricsSuggestions.length > 0 && (
                      <div className="pt-3 border-t border-white/10 space-y-2">
                        <p className="text-xs text-white/65">Try a closer match:</p>
                        <div className="flex flex-wrap gap-2">
                          {lyricsSuggestions.slice(0, 4).map((item, index) => (
                            <button
                              key={`${item.trackName}-${item.artistName}-${index}`}
                              type="button"
                              disabled={pickingSuggestion}
                              onClick={() => void handlePickSuggestion(item)}
                              className="text-left px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 transition disabled:opacity-50"
                            >
                              <div className="text-xs text-white">{item.trackName}</div>
                              <div className="text-[11px] text-white/65">{item.artistName}</div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
