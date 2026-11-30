import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  BellRing,
  ChevronDown,
  Disc,
  Disc3,
  FileText,
  Gauge,
  Heart,
  ListMusic,
  MonitorPlay,
  Moon,
  Pause,
  Play,
  Radio,
  Repeat,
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
import { LyricsSuggestion, lyricsApi } from '@/utils/lyrics';
import { musicBrainzApi } from '@/utils/musicbrainz';
import { PlaybackSpeed, SleepTimerMode } from '@/types';
import { OptimizedArtwork } from '@/components/OptimizedArtwork';
import { useCoverPalette } from '@/hooks/useCoverPalette';

type StageMode = 'vinyl' | 'cd' | 'video';

const SPEED_OPTIONS: PlaybackSpeed[] = [0.75, 1, 1.25, 1.5];
const VIEW_MODE_KEY = 'player.stageHardwareMode';
const TRACK_NOTIFY_KEY = 'player.trackNotifications';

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
    toggleShuffle,
    toggleRepeat,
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
      if (saved === 'cd' || saved === 'video' || saved === 'vinyl') return saved;
      return 'vinyl';
    } catch {
      return 'vinyl';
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
  const [isSeeking, setIsSeeking] = useState(false);
  const [previewTime, setPreviewTime] = useState<number | null>(null);
  const [activePopover, setActivePopover] = useState<'speed' | 'sleep' | null>(null);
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
  const lastNotifiedIdRef = useRef<string | null>(null);

  const favorite = currentVideo ? isFavorite(currentVideo.id) : false;

  useEffect(() => {
    setCoverImgFailed(false);
  }, [currentVideo?.id]);

  useEffect(() => {
    if (!currentVideo) {
      navigate('/');
    }
  }, [currentVideo, navigate]);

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
        setLyrics(lyricsResult.value.lyrics ?? 'Lyrics not found for this track yet.');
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
    } catch {
      // ignore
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

  const handlePickSuggestion = async (suggestion: LyricsSuggestion) => {
    setPickingSuggestion(true);
    try {
      const picked = await lyricsApi.getLyrics(suggestion.trackName, suggestion.artistName);
      setLyrics(picked ?? 'Lyrics not found for the selected suggestion.');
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
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const activeTime = previewTime ?? currentTime;
  const progress = duration > 0 ? Math.min(100, Math.max(0, (activeTime / duration) * 100)) : 0;
  const isLoadingState = playerStatus === 'loading' || playerStatus === 'buffering';

  const withHaptic = (action: () => void, intensity: 'light' | 'medium' = 'light') => () => {
    triggerHaptic(intensity);
    action();
  };

  const sleepStatusLabel =
    sleepTimerMode === 'end_of_track'
      ? 'End'
      : sleepRemainingSeconds !== null
        ? `${Math.ceil(sleepRemainingSeconds / 60)}m`
        : 'Sleep';

  // High-res cover artwork with same-origin fallback for crisp square->round cropping
  const primaryCoverUrl =
    currentVideo.thumbnails.high ||
    currentVideo.thumbnails.medium ||
    `/api/youtube?action=cover&id=${encodeURIComponent(currentVideo.id)}`;
  const discCoverUrl = coverImgFailed
    ? `/api/youtube?action=cover&id=${encodeURIComponent(currentVideo.id)}`
    : primaryCoverUrl;

  const supportsWebNotifications = typeof Notification !== 'undefined';

  return (
    <div className="relative w-full min-h-[100dvh] md:min-h-[calc(100dvh-4rem)] overflow-x-hidden px-4 sm:px-6 pt-2.5 sm:pt-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-6 text-white flex flex-col justify-between">
      {/* Full-Bleed Dynamic Cover-Color Immersion Canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden transition-all duration-1000 ease-out"
        style={{
          background: `linear-gradient(170deg, ${palette.canvasTop} 0%, ${palette.canvasMid} 54%, ${palette.canvasBottom} 100%)`,
        }}
      >
        <img
          src={discCoverUrl}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-[0.30] blur-3xl scale-125 transition-opacity duration-700"
        />
        <div
          className="absolute inset-0 transition-all duration-1000 ease-out"
          style={{
            background: `radial-gradient(740px 500px at 50% 24%, rgba(${palette.primaryRgb}, 0.44), transparent 64%), radial-gradient(600px 460px at 82% 78%, rgba(${palette.secondaryRgb}, 0.28), transparent 62%), linear-gradient(180deg, rgba(0, 0, 0, 0.08) 0%, rgba(0, 0, 0, 0.34) 100%)`,
          }}
        />
      </div>

      {/* Main Single-Viewport Stage */}
      <div className="relative mx-auto w-full max-w-lg lg:max-w-5xl flex-1 flex flex-col justify-between gap-2 sm:gap-4 min-h-0">
        {/* Top Minimal Chrome: Close · Vinyl / CD / Video Switcher · Alerts & Lyrics */}
        <header className="relative z-[2] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={withHaptic(() => navigate(-1))}
            aria-label="Close player"
            className="w-10 h-10 rounded-full bg-black/20 hover:bg-black/35 border border-white/15 backdrop-blur-md inline-flex items-center justify-center text-white/90 hover:text-white transition-colors shrink-0"
          >
            <ChevronDown className="w-5 h-5" />
          </button>

          <div
            role="tablist"
            aria-label="Player display style"
            className="inline-flex items-center gap-0.5 p-1 rounded-full bg-black/30 border border-white/15 backdrop-blur-md"
          >
            <button
              type="button"
              role="tab"
              aria-selected={stageMode === 'vinyl'}
              onClick={withHaptic(() => handleSwitchStageMode('vinyl'))}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all ${
                stageMode === 'vinyl' ? 'bg-white text-slate-950 shadow-sm' : 'text-white/75 hover:text-white'
              }`}
            >
              <Disc3 className="w-3.5 h-3.5" />
              <span>Vinyl</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={stageMode === 'cd'}
              onClick={withHaptic(() => handleSwitchStageMode('cd'))}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all ${
                stageMode === 'cd' ? 'bg-white text-slate-950 shadow-sm' : 'text-white/75 hover:text-white'
              }`}
            >
              <Disc className="w-3.5 h-3.5" />
              <span>CD</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={stageMode === 'video'}
              onClick={withHaptic(() => handleSwitchStageMode('video'))}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all ${
                stageMode === 'video' ? 'bg-white text-slate-950 shadow-sm' : 'text-white/75 hover:text-white'
              }`}
            >
              <MonitorPlay className="w-3.5 h-3.5" />
              <span>Video</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {supportsWebNotifications && (
              <button
                type="button"
                onClick={withHaptic(() => void handleToggleTrackAlerts())}
                aria-label={trackAlertsEnabled ? 'Disable track alerts' : 'Enable track alerts'}
                title="Track alerts"
                className="w-10 h-10 rounded-full border border-white/15 bg-black/20 hover:bg-black/35 backdrop-blur-md inline-flex items-center justify-center transition-colors"
                style={{
                  borderColor: trackAlertsEnabled ? palette.borderTint : undefined,
                  color: trackAlertsEnabled ? palette.primary : 'rgba(255, 255, 255, 0.88)',
                }}
              >
                {trackAlertsEnabled ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={withHaptic(() => setShowInfoPanel((v) => !v))}
              aria-label={showInfoPanel ? 'Hide lyrics and info' : 'Show lyrics and info'}
              title="Lyrics & info"
              className="w-10 h-10 rounded-full border border-white/15 bg-black/20 hover:bg-black/35 backdrop-blur-md inline-flex items-center justify-center transition-colors"
              style={{
                borderColor: showInfoPanel ? palette.borderTint : undefined,
                color: showInfoPanel ? palette.primary : 'rgba(255, 255, 255, 0.88)',
              }}
            >
              <FileText className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Responsive Core Stage + Controls Grid */}
        <div
          className={`flex-1 min-h-0 flex flex-col justify-evenly lg:grid lg:items-center lg:gap-10 ${
            showInfoPanel
              ? 'lg:grid-cols-[minmax(0,1fr)_360px]'
              : 'lg:grid-cols-1 lg:max-w-lg lg:mx-auto lg:w-full'
          }`}
        >
          <div className="flex flex-col items-center justify-evenly gap-3 sm:gap-5 w-full min-h-0">
            {/* Hardware Disc Stage (NO video inside Disc/CD — pure rotating artwork) */}
            <div className="relative w-full flex items-center justify-center py-1">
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
                    className="relative w-[min(64vw,34dvh,252px)] h-[min(64vw,34dvh,252px)] sm:w-[min(48vw,39dvh,306px)] sm:h-[min(48vw,39dvh,306px)] shrink-0 cursor-pointer select-none"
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
                      <div
                        className="absolute inset-[23.5%] rounded-full overflow-hidden border-[3px] border-neutral-900/90 shadow-[0_0_18px_rgba(0,0,0,0.75)]"
                      >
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
                    className="relative w-[min(64vw,33dvh,244px)] h-[min(64vw,33dvh,244px)] sm:w-[min(48vw,38dvh,292px)] sm:h-[min(48vw,38dvh,292px)] rounded-[28px] p-[9.5%] backdrop-blur-xl border border-white/20 shadow-[0_24px_54px_rgba(0,0,0,0.52),inset_0_1px_1px_rgba(255,255,255,0.28)] cursor-pointer select-none flex items-center justify-center transition-colors duration-700"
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
                  className="mx-auto w-full max-w-[min(100%,calc(33dvh*16/9))] sm:max-w-[min(100%,calc(40dvh*16/9))] aspect-video rounded-2xl relative overflow-hidden border transition-colors duration-700"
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
                <div className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 z-[28] rounded-full bg-black/75 border border-white/15 px-2.5 py-0.5 text-[10px] font-medium text-white/90">
                  {playerStatus === 'buffering' ? 'Buffering…' : 'Loading…'}
                </div>
              )}
            </div>

            {/* Bold Editorial Title + Artist + Favorite/Mute (Image 1 & 3 aesthetic) */}
            <div className="w-full space-y-2.5 sm:space-y-3.5">
              <div className="flex items-center justify-between gap-3 min-w-0">
                <div className="min-w-0 flex-1">
                  <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight truncate leading-tight text-white">
                    {currentVideo.title}
                  </h1>
                  <p className="text-xs sm:text-sm text-white/75 font-medium truncate mt-0.5">
                    {playerStatus === 'error'
                      ? `Unavailable${playerErrorCode ? ` (${playerErrorCode})` : ''} · Skipping…`
                      : currentVideo.channelTitle}
                  </p>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={withHaptic(toggleMute)}
                    aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                    className="w-10 h-10 rounded-full hover:bg-white/10 inline-flex items-center justify-center text-white/75 hover:text-white transition-colors"
                  >
                    {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={withHaptic(handleToggleFavorite)}
                    aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'}
                    className="w-10 h-10 rounded-full hover:bg-white/10 inline-flex items-center justify-center transition-colors"
                  >
                    <Heart
                      className={`w-5 h-5 ${
                        favorite ? 'fill-rose-400 text-rose-400' : 'text-white/80'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Clean Minimal Tactile Scrubber */}
              <div>
                <div
                  onPointerDown={handleSeekStart}
                  onPointerMove={handleSeekMove}
                  onPointerUp={handleSeekEnd}
                  onPointerCancel={handleSeekEnd}
                  onPointerLeave={handleSeekEnd}
                  className="py-2 cursor-pointer group touch-none"
                >
                  <div className="relative h-[4px] bg-white/25 rounded-full">
                    <div
                      className="absolute h-full rounded-full transition-[width] duration-75"
                      style={{
                        width: `${progress}%`,
                        background: `linear-gradient(90deg, #ffffff 0%, ${palette.primary} 100%)`,
                        boxShadow: `0 0 12px rgba(${palette.primaryRgb}, 0.65)`,
                      }}
                    />
                    <div
                      className="absolute w-3.5 h-3.5 bg-white rounded-full -translate-y-1/2 top-1/2 transition-transform group-hover:scale-125"
                      style={{
                        left: `${progress}%`,
                        marginLeft: '-7px',
                        boxShadow: `0 0 12px rgba(${palette.primaryRgb}, 0.8), 0 2px 6px rgba(0,0,0,0.45)`,
                      }}
                    />
                  </div>
                </div>
                <div className="flex justify-between text-[11px] font-medium text-white/65 tabular-nums leading-none mt-0.5">
                  <span>{formatTime(activeTime)}</span>
                  <span>{formatTime(duration)}</span>
                </div>
              </div>

              {/* Crisp Tactile Circular Hardware Transport Row */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={withHaptic(toggleShuffle)}
                  aria-label="Toggle shuffle"
                  className="w-11 h-11 inline-flex items-center justify-center rounded-full bg-white/[0.08] hover:bg-white/[0.16] transition-colors"
                  style={{ color: shuffle ? palette.primary : 'rgba(255, 255, 255, 0.72)' }}
                >
                  <Shuffle className="w-4 h-4" />
                </button>

                <div className="flex items-center justify-center gap-4 sm:gap-6">
                  <button
                    type="button"
                    onClick={withHaptic(previous)}
                    aria-label="Previous track"
                    className="w-12 h-12 inline-flex items-center justify-center rounded-full bg-white/[0.10] hover:bg-white/[0.18] active:scale-95 text-white transition-all shadow-md"
                  >
                    <SkipBack className="w-5 h-5 fill-white" />
                  </button>

                  <button
                    type="button"
                    onClick={withHaptic(playPause, 'medium')}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="w-14 h-14 sm:w-16 sm:h-16 active:scale-95 rounded-full flex items-center justify-center transition-all duration-500 hover:scale-105 text-slate-950"
                    style={{
                      background: `linear-gradient(145deg, #ffffff 15%, ${palette.primary} 100%)`,
                      boxShadow: `0 10px 30px rgba(0,0,0,0.36), 0 0 28px rgba(${palette.primaryRgb}, 0.58)`,
                    }}
                  >
                    {isPlaying ? (
                      <Pause className="w-6 h-6 sm:w-7 sm:h-7 fill-slate-950" />
                    ) : (
                      <Play className="w-6 h-6 sm:w-7 sm:h-7 fill-slate-950 ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={withHaptic(next)}
                    aria-label="Next track"
                    className="w-12 h-12 inline-flex items-center justify-center rounded-full bg-white/[0.10] hover:bg-white/[0.18] active:scale-95 text-white transition-all shadow-md"
                  >
                    <SkipForward className="w-5 h-5 fill-white" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={withHaptic(toggleRepeat)}
                  aria-label="Toggle repeat"
                  className="w-11 h-11 inline-flex items-center justify-center rounded-full bg-white/[0.08] hover:bg-white/[0.16] transition-colors relative"
                  style={{ color: repeat !== 'off' ? palette.primary : 'rgba(255, 255, 255, 0.72)' }}
                >
                  <Repeat className="w-4 h-4" />
                  {repeat === 'one' && (
                    <span
                      className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: palette.primary }}
                    />
                  )}
                </button>
              </div>

              {/* Whisper-Quiet Minimal Utility Strip */}
              <div className="relative flex items-center justify-between gap-1 pt-1.5 text-xs">
                {activePopover === 'speed' && (
                  <div
                    className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-30 flex items-center gap-1 p-1.5 rounded-2xl bg-black/85 border backdrop-blur-xl shadow-2xl"
                    style={{ borderColor: palette.borderTint }}
                  >
                    {SPEED_OPTIONS.map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => {
                          setPlaybackRate(rate);
                          setActivePopover(null);
                        }}
                        className={`px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-semibold tabular-nums transition-colors ${
                          playbackRate === rate
                            ? 'bg-white text-slate-950'
                            : 'text-white/80 hover:bg-white/10'
                        }`}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>
                )}

                {activePopover === 'sleep' && (
                  <div
                    className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-30 flex flex-wrap items-center justify-center gap-1 p-1.5 rounded-2xl bg-black/85 border backdrop-blur-xl shadow-2xl max-w-[90vw]"
                    style={{ borderColor: palette.borderTint }}
                  >
                    {SLEEP_OPTIONS.map((opt) => (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => {
                          setSleepTimerMode(opt.mode);
                          setActivePopover(null);
                        }}
                        className={`px-2.5 py-1.5 min-h-[36px] rounded-xl text-xs font-semibold transition-colors ${
                          sleepTimerMode === opt.mode
                            ? 'bg-white text-slate-950'
                            : 'text-white/80 hover:bg-white/10'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={withHaptic(toggleRadioAutoplay)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 min-h-[40px] rounded-xl hover:bg-white/10 transition-colors font-medium"
                  style={{ color: radioAutoplay ? palette.primary : 'rgba(255, 255, 255, 0.72)' }}
                >
                  <Radio className="w-3.5 h-3.5 shrink-0" />
                  <span>Radio</span>
                </button>

                <button
                  type="button"
                  onClick={withHaptic(() => setActivePopover((p) => (p === 'speed' ? null : 'speed')))}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 min-h-[40px] rounded-xl hover:bg-white/10 transition-colors font-medium tabular-nums"
                  style={{ color: playbackRate !== 1 ? palette.primary : 'rgba(255, 255, 255, 0.72)' }}
                >
                  <Gauge className="w-3.5 h-3.5 shrink-0" />
                  <span>{playbackRate}x</span>
                </button>

                <button
                  type="button"
                  onClick={withHaptic(() => setActivePopover((p) => (p === 'sleep' ? null : 'sleep')))}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 min-h-[40px] rounded-xl hover:bg-white/10 transition-colors font-medium tabular-nums"
                  style={{
                    color: sleepTimerMode !== 'off' ? palette.primary : 'rgba(255, 255, 255, 0.72)',
                  }}
                >
                  <Moon className="w-3.5 h-3.5 shrink-0" />
                  <span>{sleepStatusLabel}</span>
                </button>

                <button
                  type="button"
                  onClick={withHaptic(openQueue)}
                  aria-label={`Open queue (${queue.length})`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 min-h-[40px] rounded-xl hover:bg-white/10 text-white/75 hover:text-white transition-colors font-medium tabular-nums"
                >
                  <ListMusic className="w-3.5 h-3.5 shrink-0" />
                  <span>{queue.length > 0 ? queue.length : 'Queue'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Optional Lyrics & Track Info Overlay Sheet / Desktop Side Panel */}
          {showInfoPanel && (
            <aside
              className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] top-16 z-[35] lg:static lg:inset-auto lg:z-auto rounded-3xl border backdrop-blur-2xl overflow-hidden flex flex-col max-h-[72dvh] lg:h-[min(68dvh,560px)] shadow-2xl"
              style={{
                borderColor: 'rgba(255, 255, 255, 0.16)',
                backgroundColor: 'rgba(8, 12, 24, 0.86)',
              }}
            >
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 shrink-0">
                <span className="text-sm font-semibold text-white">Lyrics & Track Info</span>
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
