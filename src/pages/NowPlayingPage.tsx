import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  Gauge,
  Heart,
  ListMusic,
  Moon,
  MoreVertical,
  Pause,
  Play,
  Radio,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
} from 'lucide-react';
import { usePlayer } from '@/context/PlayerContext';
import { useFavorites } from '@/hooks/useStorage';
import { triggerHaptic } from '@/utils/feedback';
import { LyricsSuggestion, lyricsApi } from '@/utils/lyrics';
import { musicBrainzApi } from '@/utils/musicbrainz';
import { PlaybackSpeed, SleepTimerMode } from '@/types';
import { OptimizedArtwork } from '@/components/OptimizedArtwork';

const SPEED_OPTIONS: PlaybackSpeed[] = [0.75, 1, 1.25, 1.5];

const SLEEP_OPTIONS: Array<{ mode: SleepTimerMode; label: string }> = [
  { mode: 'off', label: 'Off' },
  { mode: '15', label: '15m' },
  { mode: '30', label: '30m' },
  { mode: '45', label: '45m' },
  { mode: '60', label: '60m' },
  { mode: 'end_of_track', label: 'End of track' },
];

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
    startRadioFromTrack,
    openQueue,
  } = usePlayer();

  const { isFavorite, addFavorite, removeFavorite } = useFavorites();
  const [isSeeking, setIsSeeking] = useState(false);
  const [previewTime, setPreviewTime] = useState<number | null>(null);
  const [showSleepMenu, setShowSleepMenu] = useState(false);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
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

  const favorite = currentVideo ? isFavorite(currentVideo.id) : false;

  useEffect(() => {
    if (!currentVideo) {
      navigate('/');
    }
  }, [currentVideo, navigate]);

  useEffect(() => {
    if (!currentVideo) return;
    let mounted = true;

    const loadLyrics = async () => {
      setLyrics('');
      setLyricsSuggestions([]);
      setLyricsLoading(true);
      try {
        const result = await lyricsApi.lookupLyrics(currentVideo.title, currentVideo.channelTitle);
        if (!mounted) return;
        setLyrics(result.lyrics ?? 'Lyrics not found for this track yet.');
        setLyricsSuggestions(result.suggestions);
      } catch {
        if (!mounted) return;
        setLyrics('Could not load lyrics right now.');
        setLyricsSuggestions([]);
      } finally {
        if (mounted) {
          setLyricsLoading(false);
        }
      }
    };

    loadLyrics();
    return () => {
      mounted = false;
    };
  }, [currentVideo]);

  useEffect(() => {
    if (!currentVideo) return;
    let mounted = true;

    const loadMetadata = async () => {
      setMetadata(null);
      setMetadataLoading(true);
      try {
        const result = await musicBrainzApi.getMetadata(currentVideo.title, currentVideo.channelTitle);
        if (!mounted) return;
        setMetadata(
          result
            ? {
                releaseTitle: result.releaseTitle,
                releaseDate: result.releaseDate,
                country: result.country,
                genres: result.genres,
                url: result.url,
              }
            : null
        );
      } catch {
        if (!mounted) return;
        setMetadata(null);
      } finally {
        if (mounted) {
          setMetadataLoading(false);
        }
      }
    };

    loadMetadata();
    return () => {
      mounted = false;
    };
  }, [currentVideo]);

  if (!currentVideo) {
    return null;
  }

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
  const progress = duration > 0 ? (activeTime / duration) * 100 : 0;
  const isLoadingState = playerStatus === 'loading' || playerStatus === 'buffering';

  const withHaptic = (action: () => void, intensity: 'light' | 'medium' = 'light') => () => {
    triggerHaptic(intensity);
    action();
  };

  const sleepStatusLabel =
    sleepTimerMode === 'end_of_track'
      ? 'End of track'
      : sleepRemainingSeconds !== null
        ? `${Math.floor(sleepRemainingSeconds / 60)}:${String(sleepRemainingSeconds % 60).padStart(2, '0')}`
        : 'Sleep';

  return (
    <div className="app-page min-w-0 w-full overflow-x-hidden px-3.5 sm:px-6 lg:px-8 pt-4 md:pt-7 text-white">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 sm:gap-8 min-w-0">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={withHaptic(() => navigate(-1))}
            aria-label="Go back"
            className="min-h-[44px] min-w-[44px] rounded-xl glass-surface inline-flex items-center justify-center text-blue-100 hover:text-white transition-colors"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
          <div className="text-center">
            <p className="text-sm font-medium text-blue-100/85 tracking-wide">Now Playing</p>
          </div>
          <button
            onClick={withHaptic(() => void startRadioFromTrack(currentVideo))}
            aria-label="Start track radio"
            title="Start Radio from this track"
            className="min-h-[44px] px-3 rounded-xl glass-surface inline-flex items-center gap-1.5 text-xs font-medium text-blue-100 hover:text-white transition-colors"
          >
            <Radio className="w-4 h-4 text-cyan-300" />
            <span className="hidden sm:inline">Start Radio</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(300px,0.9fr)] min-w-0">
          <main className="min-w-0 space-y-5 sm:space-y-6">
            {/* Video Area */}
            <div className="w-full min-w-0">
              <div className="mx-auto w-full max-w-[920px] aspect-video rounded-2xl sm:rounded-3xl glass-surface relative overflow-hidden">
                {/* Ambient turntable & track underlay shown smoothly until fixed iframe layer renders */}
                <OptimizedArtwork
                  art="vinylSpin"
                  priority
                  className="absolute inset-0 w-full h-full opacity-40 pointer-events-none"
                />
                {currentVideo.thumbnails.high && (
                  <img
                    src={currentVideo.thumbnails.high}
                    alt={currentVideo.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-35 blur-sm scale-105 pointer-events-none"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#050a18]/80 via-[#071128]/35 to-[#050a18]/50 pointer-events-none" />
                <div id="youtube-player-host" className="absolute inset-0 z-[1]" />
                {isLoadingState && (
                  <div className="pointer-events-none absolute bottom-3 left-3 z-[2] rounded-lg bg-slate-950/75 px-2.5 py-1 text-[11px] font-medium text-blue-100">
                    {playerStatus === 'buffering' ? 'Buffering stream…' : 'Connecting stream…'}
                  </div>
                )}
              </div>
            </div>

            {/* Song Info */}
            <div className="space-y-4 min-w-0">
              <div className="min-w-0">
                <h1 className="text-xl sm:text-3xl font-bold mb-1.5 line-clamp-2 leading-tight">
                  {currentVideo.title}
                </h1>
                <p className="text-blue-100/75 truncate text-sm sm:text-base">
                  {currentVideo.channelTitle}
                </p>
                {(playerStatus === 'loading' || playerStatus === 'buffering' || playerStatus === 'error') && (
                  <p className="text-xs text-blue-100/70 mt-2">
                    {playerStatus === 'error'
                      ? `Playback error${playerErrorCode ? ` (${playerErrorCode})` : ''}. Skipping when possible.`
                      : playerStatus === 'buffering'
                        ? 'Buffering…'
                        : 'Loading…'}
                  </p>
                )}
              </div>

              {/* Progress Bar */}
              <div className="glass-surface rounded-2xl px-4 py-3.5">
                <div
                  onPointerDown={handleSeekStart}
                  onPointerMove={handleSeekMove}
                  onPointerUp={handleSeekEnd}
                  onPointerCancel={handleSeekEnd}
                  onPointerLeave={handleSeekEnd}
                  className="py-2.5 cursor-pointer group touch-none"
                >
                  <div className="relative h-1.5 bg-white/15 rounded-full">
                    <div
                      className="absolute h-full bg-gradient-to-r from-blue-300 to-indigo-200 rounded-full"
                      style={{ width: `${progress}%` }}
                    />
                    <div
                      className="absolute w-4 h-4 bg-white rounded-full shadow-lg transform -translate-y-1/2 top-1/2 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                      style={{ left: `${progress}%`, marginLeft: '-8px' }}
                    />
                  </div>
                </div>
                <div className="flex justify-between text-xs text-blue-100/70 tabular-nums mt-1">
                  <span>{formatTime(activeTime)}</span>
                  <span>-{formatTime(Math.max(duration - activeTime, 0))}</span>
                </div>
              </div>
            </div>

            {/* Controls */}
            <div className="space-y-4">
              {/* Secondary Controls */}
              <div className="flex items-center justify-between glass-surface rounded-2xl px-4 py-2.5">
                <button
                  onClick={withHaptic(toggleShuffle)}
                  aria-label="Toggle shuffle"
                  className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl transition ${
                    shuffle ? 'text-blue-200 bg-white/10' : 'text-blue-100/60 hover:text-white'
                  }`}
                >
                  <Shuffle className="w-5 h-5" />
                </button>

                <button
                  onClick={withHaptic(handleToggleFavorite)}
                  aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'}
                  className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl transition ${
                    favorite ? 'text-rose-400' : 'text-blue-100/60 hover:text-white'
                  }`}
                >
                  <Heart className={`w-6 h-6 ${favorite ? 'fill-current' : ''}`} />
                </button>

                <button
                  onClick={withHaptic(toggleRepeat)}
                  aria-label="Toggle repeat"
                  className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl transition relative ${
                    repeat !== 'off' ? 'text-blue-200 bg-white/10' : 'text-blue-100/60 hover:text-white'
                  }`}
                >
                  <Repeat className="w-5 h-5" />
                  {repeat === 'one' && (
                    <span className="absolute top-2 right-2 w-2 h-2 bg-blue-200 rounded-full" />
                  )}
                </button>

                <button
                  onClick={withHaptic(toggleRadioAutoplay)}
                  aria-label="Toggle infinite radio autoplay"
                  title="Infinite Radio Autoplay"
                  className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl transition ${
                    radioAutoplay ? 'text-cyan-300 bg-cyan-400/15' : 'text-blue-100/60 hover:text-white'
                  }`}
                >
                  <Radio className="w-5 h-5" />
                </button>
              </div>

              {/* Main Controls */}
              <div className="flex items-center justify-center gap-4 sm:gap-6">
                <button
                  onClick={withHaptic(previous)}
                  aria-label="Previous track"
                  className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center hover:bg-white/10 active:scale-95 rounded-full transition-all"
                >
                  <SkipBack className="w-6 h-6 sm:w-7 sm:h-7" />
                </button>

                <button
                  onClick={withHaptic(playPause, 'medium')}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="w-16 h-16 bg-gradient-to-b from-blue-100 to-white active:scale-95 rounded-full flex items-center justify-center transition shadow-[0_0_32px_rgba(175,199,255,0.55)] hover:scale-105"
                >
                  {isPlaying ? (
                    <Pause className="w-8 h-8 text-slate-900 fill-slate-900" />
                  ) : (
                    <Play className="w-8 h-8 text-slate-900 fill-slate-900 ml-1" />
                  )}
                </button>

                <button
                  onClick={withHaptic(next)}
                  aria-label="Next track"
                  className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center hover:bg-white/10 active:scale-95 rounded-full transition-all"
                >
                  <SkipForward className="w-6 h-6 sm:w-7 sm:h-7" />
                </button>
              </div>

              {/* Bottom Pro Controls: Speed, Sleep Timer, Live Queue Drawer */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowSpeedMenu((v) => !v);
                        setShowSleepMenu(false);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl glass-surface text-xs font-medium transition-colors ${
                        playbackRate !== 1 ? 'text-cyan-200 border-cyan-300/35' : 'text-blue-100/85 hover:text-white'
                      }`}
                    >
                      <Gauge className="w-3.5 h-3.5" />
                      <span className="tabular-nums">{playbackRate}x</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowSleepMenu((v) => !v);
                        setShowSpeedMenu(false);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl glass-surface text-xs font-medium transition-colors ${
                        sleepTimerMode !== 'off'
                          ? 'text-indigo-200 border-indigo-300/40'
                          : 'text-blue-100/85 hover:text-white'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      <span className="tabular-nums">{sleepStatusLabel}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-blue-100/55 mr-1">
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>{radioAutoplay ? 'Radio On' : 'Stream Ready'}</span>
                    </span>

                    <button
                      type="button"
                      onClick={withHaptic(openQueue)}
                      className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl glass-surface text-xs font-medium text-blue-100 hover:text-white transition-colors"
                    >
                      <ListMusic className="w-4 h-4" />
                      <span className="tabular-nums">{queue.length} in queue</span>
                    </button>

                    <button
                      type="button"
                      onClick={withHaptic(() => navigate('/my-music'))}
                      aria-label="Open library"
                      className="min-h-[40px] min-w-[40px] rounded-xl glass-surface inline-flex items-center justify-center text-blue-100/80 hover:text-white transition-colors"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Expandable Speed Picker */}
                {showSpeedMenu && (
                  <div className="glass-surface rounded-2xl p-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-blue-100/65 mr-1">Playback Speed</span>
                    {SPEED_OPTIONS.map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => {
                          setPlaybackRate(rate);
                          setShowSpeedMenu(false);
                        }}
                        className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                          playbackRate === rate
                            ? 'bg-blue-100 text-slate-950'
                            : 'bg-white/8 text-blue-100 hover:bg-white/15'
                        }`}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>
                )}

                {/* Expandable Sleep Timer Picker */}
                {showSleepMenu && (
                  <div className="glass-surface rounded-2xl p-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-blue-100/65 mr-1">Sleep Timer</span>
                    {SLEEP_OPTIONS.map((opt) => (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => {
                          setSleepTimerMode(opt.mode);
                          setShowSleepMenu(false);
                        }}
                        className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                          sleepTimerMode === opt.mode
                            ? 'bg-indigo-200 text-slate-950'
                            : 'bg-white/8 text-blue-100 hover:bg-white/15'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </main>

          <aside className="min-w-0 space-y-5 lg:sticky lg:top-24 self-start">
            {metadata && (
              <div className="glass-surface rounded-2xl p-4">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <h3 className="text-white font-semibold">Track Facts</h3>
                  {metadata.url && (
                    <a
                      href={metadata.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-blue-100/70 hover:text-white transition"
                    >
                      Open MusicBrainz
                    </a>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-3 text-sm">
                  {metadata.releaseTitle && (
                    <div className="rounded-xl bg-white/5 px-3 py-2">
                      <div className="text-blue-100/60 text-xs uppercase tracking-wide">Release</div>
                      <div className="text-white mt-1 line-clamp-2">{metadata.releaseTitle}</div>
                    </div>
                  )}
                  {metadata.releaseDate && (
                    <div className="rounded-xl bg-white/5 px-3 py-2">
                      <div className="text-blue-100/60 text-xs uppercase tracking-wide">First release</div>
                      <div className="text-white mt-1 tabular-nums">{metadata.releaseDate}</div>
                    </div>
                  )}
                  {metadata.country && (
                    <div className="rounded-xl bg-white/5 px-3 py-2">
                      <div className="text-blue-100/60 text-xs uppercase tracking-wide">Country</div>
                      <div className="text-white mt-1">{metadata.country}</div>
                    </div>
                  )}
                  {metadata.genres && metadata.genres.length > 0 && (
                    <div className="rounded-xl bg-white/5 px-3 py-2">
                      <div className="text-blue-100/60 text-xs uppercase tracking-wide">Genres</div>
                      <div className="text-blue-50/90 mt-1 text-xs">
                        {metadata.genres.join(' · ')}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="glass-surface rounded-2xl overflow-hidden">
              <div className="relative h-20 overflow-hidden border-b border-blue-200/12">
                <OptimizedArtwork
                  art="midnightCollage"
                  objectPosition="center 16%"
                  className="w-full h-full opacity-55"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a132c] via-[#0a132c]/55 to-transparent" />
                <div className="absolute inset-x-4 bottom-2.5 flex items-center justify-between gap-3">
                  <h3 className="text-white font-semibold">Lyrics</h3>
                  {metadataLoading && !metadata && (
                    <span className="text-xs text-blue-100/65">Loading track facts...</span>
                  )}
                </div>
              </div>
              <div className="p-4">
              {lyricsLoading ? (
                <p className="text-blue-100/75 text-sm">Loading lyrics...</p>
              ) : (
                <>
                  <p className="text-blue-100/80 text-sm whitespace-pre-wrap leading-6 max-h-[28rem] overflow-auto pr-1">
                    {lyrics}
                  </p>
                  {lyrics.startsWith('Lyrics not found') && lyricsSuggestions.length > 0 && (
                    <div className="mt-3 border-t border-blue-200/15 pt-3">
                      <p className="text-xs text-blue-100/70 mb-2">Try one of these likely matches:</p>
                      <div className="flex flex-wrap gap-2">
                        {lyricsSuggestions.slice(0, 5).map((item, index) => {
                          const key = `${item.trackName}-${item.artistName}-${index}`;
                          return (
                            <button
                              key={key}
                              type="button"
                              disabled={pickingSuggestion}
                              onClick={() => handlePickSuggestion(item)}
                              className="text-left px-3 py-2 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 transition disabled:opacity-60"
                            >
                              <div className="text-xs text-white">{item.trackName}</div>
                              <div className="text-[11px] text-blue-100/75">{item.artistName}</div>
                            </button>
                          );
                        })}
                      </div>
                      {pickingSuggestion && (
                        <p className="text-xs text-blue-100/60 mt-2">Loading selected lyrics...</p>
                      )}
                    </div>
                  )}
                </>
              )}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
