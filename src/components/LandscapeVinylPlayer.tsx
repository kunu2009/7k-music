import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Heart, Minimize2, Pause, Play, Rewind, FastForward } from 'lucide-react';
import { YouTubeVideo } from '@/types';
import { CoverPalette } from '@/utils/coverPalette';
import { lyricsApi, stripLrcTimestamps, SyncedLyricLine } from '@/utils/lyrics';
import { triggerHaptic } from '@/utils/feedback';

interface LandscapeVinylPlayerProps {
  video: YouTubeVideo;
  palette: CoverPalette;
  isPlaying: boolean;
  isFavorite: boolean;
  currentTime: number;
  duration: number;
  isAutoLandscape: boolean;
  onPlayPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (seconds: number) => void;
  onToggleFavorite: () => void;
  onMinimize: () => void;
  onExitLandscape?: () => void;
}

export const LandscapeVinylPlayer: React.FC<LandscapeVinylPlayerProps> = ({
  video,
  palette,
  isPlaying,
  isFavorite,
  currentTime,
  duration,
  isAutoLandscape,
  onPlayPause,
  onNext,
  onPrevious,
  onSeek,
  onToggleFavorite,
  onMinimize,
  onExitLandscape,
}) => {
  const [coverFailed, setCoverFailed] = useState(false);
  const [syncedLines, setSyncedLines] = useState<SyncedLyricLine[]>([]);
  const [plainLyrics, setPlainLyrics] = useState<string>('');
  const [lyricsLoading, setLyricsLoading] = useState(true);
  const [isSeeking, setIsSeeking] = useState(false);
  const [previewTime, setPreviewTime] = useState<number | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const primaryCoverUrl =
    video.thumbnails.high ||
    video.thumbnails.medium ||
    `/api/youtube?action=cover&id=${encodeURIComponent(video.id)}`;
  const coverUrl = coverFailed
    ? `/api/youtube?action=cover&id=${encodeURIComponent(video.id)}`
    : primaryCoverUrl;

  useEffect(() => {
    setCoverFailed(false);
  }, [video.id]);

  useEffect(() => {
    let active = true;
    setLyricsLoading(true);
    setSyncedLines([]);
    setPlainLyrics('');

    void lyricsApi
      .lookupLyrics(video.title, video.channelTitle)
      .then((res) => {
        if (!active) return;
        if (res.lines.length > 0) {
          setSyncedLines(res.lines);
        } else if (res.lyrics) {
          setPlainLyrics(stripLrcTimestamps(res.lyrics));
        }
      })
      .catch(() => {
        // Silent fallback when lyrics aren't available
      })
      .finally(() => {
        if (active) setLyricsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [video.id, video.title, video.channelTitle]);

  const activeTime = previewTime ?? currentTime;
  const progress = duration > 0 ? Math.min(100, Math.max(0, (activeTime / duration) * 100)) : 0;

  const activeLineIndex = useMemo(() => {
    if (syncedLines.length === 0) return -1;
    let idx = 0;
    for (let i = 0; i < syncedLines.length; i += 1) {
      if (syncedLines[i].time <= activeTime + 0.35) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [syncedLines, activeTime]);

  const visibleSyncedWindow = useMemo(() => {
    if (syncedLines.length === 0) return null;
    const currentIdx = Math.max(0, activeLineIndex);
    const prevLine = currentIdx > 0 ? syncedLines[currentIdx - 1] : null;
    const currLine = syncedLines[currentIdx];
    const nextLine = currentIdx + 1 < syncedLines.length ? syncedLines[currentIdx + 1] : null;
    return { prevLine, currLine, nextLine };
  }, [syncedLines, activeLineIndex]);

  const plainLines = useMemo(() => {
    if (!plainLyrics) return [];
    return plainLyrics
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }, [plainLyrics]);

  const calculateSeekTime = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const ratio = rect.width > 0 ? x / rect.width : 0;
    return ratio * duration;
  };

  const handleSeekStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const t = calculateSeekTime(e);
    setIsSeeking(true);
    setPreviewTime(t);
    onSeek(t);
  };

  const handleSeekMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isSeeking || duration <= 0) return;
    const t = calculateSeekTime(e);
    setPreviewTime(t);
    onSeek(t);
  };

  const handleSeekEnd = () => {
    setIsSeeking(false);
    setPreviewTime(null);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    const touch = e.changedTouches[0];
    if (!start || !touch) return;

    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;

    if (Math.abs(dy) > 72 && Math.abs(dy) > Math.abs(dx) * 1.4 && dy > 0) {
      triggerHaptic('light');
      onMinimize();
      return;
    }

    if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      triggerHaptic('light');
      if (dx < 0) onNext();
      else onPrevious();
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="fixed inset-0 z-50 overflow-hidden select-none text-white flex items-stretch transition-colors duration-700"
      style={{
        background: `linear-gradient(135deg, ${palette.landscapeBg} 0%, ${palette.landscapeBgDeep} 100%)`,
      }}
    >
      {/* Subtle Top-Right Controls: Portrait Toggle & Minimize */}
      <div className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.9rem,env(safe-area-inset-right))] z-30 flex items-center gap-1.5">
        {!isAutoLandscape && onExitLandscape && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onExitLandscape();
            }}
            aria-label="Exit landscape mode"
            title="Portrait view"
            className="w-10 h-10 rounded-full bg-black/15 hover:bg-black/25 text-white/80 hover:text-white inline-flex items-center justify-center transition-colors"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onMinimize();
          }}
          aria-label="Minimize player"
          title="Minimize"
          className="w-10 h-10 rounded-full bg-black/15 hover:bg-black/25 text-white/80 hover:text-white inline-flex items-center justify-center transition-colors"
        >
          <ChevronDown className="w-5 h-5" />
        </button>
      </div>

      {/* Left Vinyl Half — Large Cover-Tinted Translucent Disc Bleeding Past Left Edge */}
      <div className="relative w-[44vw] sm:w-[46vw] h-full shrink-0 flex items-center justify-start overflow-visible">
        <div
          onClick={() => {
            triggerHaptic('medium');
            onPlayPause();
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onPlayPause();
            }
          }}
          aria-label={isPlaying ? 'Pause vinyl' : 'Play vinyl'}
          className="relative -left-[15dvh] sm:-left-[12dvh] w-[88dvh] h-[88dvh] max-w-[490px] max-h-[490px] min-w-[270px] min-h-[270px] rounded-full cursor-pointer shrink-0"
        >
          {/* Soft Outer Drop Shadow & Translucent Rim */}
          <div
            className="absolute inset-0 rounded-full disc-spin shadow-[0_24px_65px_rgba(0,0,0,0.45)]"
            style={{
              animationPlayState: isPlaying ? 'running' : 'paused',
              background: `
                radial-gradient(circle, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.08) 54%, rgba(255,255,255,0.22) 100%),
                repeating-radial-gradient(
                  circle at center,
                  rgba(255, 255, 255, 0.14) 0px,
                  rgba(255, 255, 255, 0.14) 1px,
                  rgba(0, 0, 0, 0.14) 2px,
                  rgba(0, 0, 0, 0.06) 5.5px
                )
              `,
              backgroundColor: palette.vinylTint,
              boxShadow:
                '0 22px 60px rgba(0,0,0,0.42), inset 0 0 0 2px rgba(255,255,255,0.18), inset 0 0 28px rgba(0,0,0,0.22)',
            }}
          >
            {/* Subtle Gloss Sheen */}
            <div
              className="absolute inset-0 rounded-full opacity-55"
              style={{
                background:
                  'conic-gradient(from 25deg, transparent 0deg, rgba(255,255,255,0.24) 40deg, transparent 92deg, rgba(255,255,255,0.12) 205deg, transparent 265deg)',
              }}
            />

            {/* Centered Spinning Circular Album Cover */}
            <div className="absolute inset-[20.5%] rounded-full overflow-hidden shadow-[0_6px_26px_rgba(0,0,0,0.4)] ring-1 ring-black/15">
              <img
                src={coverUrl}
                alt={video.title}
                referrerPolicy="no-referrer"
                onError={() => setCoverFailed(true)}
                className="w-full h-full object-cover scale-[1.38]"
              />
            </div>
          </div>

          {/* Minimalist White S-Curved Tonearm & Rounded Headshell (top-right of vinyl) */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -top-[4%] right-[4%] z-20 origin-[45%_0%] transition-transform duration-700 ease-out ${
              isPlaying ? 'rotate-[2deg]' : '-rotate-[22deg]'
            }`}
          >
            <svg
              width="76"
              height="210"
              viewBox="0 0 76 210"
              fill="none"
              className="w-[14dvh] h-[42dvh] max-w-[78px] max-h-[220px] drop-shadow-[0_6px_12px_rgba(0,0,0,0.25)]"
            >
              <path
                d="M32 -4 L48 84 C52 108 52 126 44 148 L39 170"
                stroke="rgba(255,255,255,0.95)"
                strokeWidth="5.2"
                strokeLinecap="round"
              />
              <g transform="translate(27 162) rotate(14)">
                <rect
                  x="0"
                  y="0"
                  width="18"
                  height="32"
                  rx="9"
                  fill="rgba(255,255,255,0.96)"
                />
              </g>
            </svg>
          </div>
        </div>
      </div>

      {/* Right Column: Track Header + Live Synced Lyrics + Clean Controls */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col justify-between py-[max(1.25rem,env(safe-area-inset-top))] pr-[max(1.75rem,env(safe-area-inset-right))] pl-4 sm:pl-6">
        {/* Track Title & Artist */}
        <header className="pr-20 pt-1 min-w-0">
          <h1 className="font-display text-xl sm:text-2xl md:text-[1.65rem] font-bold text-white tracking-tight truncate leading-tight">
            {video.title}
          </h1>
          <p className="text-xs sm:text-sm font-medium text-white/65 truncate mt-0.5">
            {video.channelTitle}
          </p>
        </header>

        {/* Synced Lyrics Focus Window */}
        <div className="flex-1 min-h-0 flex flex-col justify-center py-2 overflow-hidden">
          {lyricsLoading ? (
            <div className="space-y-3 opacity-45">
              <div className="h-5 w-48 rounded-md bg-white/25 animate-pulse" />
              <div className="h-7 w-72 rounded-md bg-white/35 animate-pulse" />
              <div className="h-5 w-40 rounded-md bg-white/20 animate-pulse" />
            </div>
          ) : visibleSyncedWindow ? (
            <div className="space-y-2.5 sm:space-y-3.5 max-w-2xl">
              {visibleSyncedWindow.prevLine ? (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onSeek(visibleSyncedWindow.prevLine!.time);
                  }}
                  className="block text-left font-display text-lg sm:text-xl md:text-2xl font-semibold text-white/32 hover:text-white/55 transition-colors line-clamp-2 leading-snug"
                >
                  {visibleSyncedWindow.prevLine.text}
                </button>
              ) : (
                <div className="h-6" aria-hidden="true" />
              )}

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onSeek(visibleSyncedWindow.currLine.time);
                }}
                className="block text-left font-display text-xl sm:text-2xl md:text-[1.78rem] font-bold text-white leading-snug line-clamp-2 transition-all duration-300"
              >
                {visibleSyncedWindow.currLine.text}
              </button>

              {visibleSyncedWindow.nextLine && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onSeek(visibleSyncedWindow.nextLine!.time);
                  }}
                  className="block text-left font-display text-lg sm:text-xl md:text-2xl font-semibold text-white/32 hover:text-white/55 transition-colors line-clamp-2 leading-snug"
                >
                  {visibleSyncedWindow.nextLine.text}
                </button>
              )}
            </div>
          ) : plainLines.length > 0 ? (
            <div className="max-h-full overflow-y-auto scrollbar-hide pr-2 space-y-2 max-w-2xl">
              {plainLines.slice(0, 24).map((line, i) => (
                <p
                  key={i}
                  className={`font-display leading-snug ${
                    i === 0
                      ? 'text-xl sm:text-2xl font-bold text-white'
                      : 'text-base sm:text-lg font-medium text-white/55'
                  }`}
                >
                  {line}
                </p>
              ))}
            </div>
          ) : (
            <div className="space-y-1.5">
              <p className="font-display text-xl sm:text-2xl font-bold text-white/85 truncate">
                {video.title}
              </p>
              <p className="text-sm font-medium text-white/45">
                Instrumental or synced lyrics unavailable
              </p>
            </div>
          )}
        </div>

        {/* Bottom Controls: Heart (left) + Rewind / Pause-Play / FastForward (right) */}
        <footer className="flex items-center justify-between gap-4 pb-1">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onToggleFavorite();
            }}
            aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            className="w-12 h-12 -ml-2 rounded-full hover:bg-white/10 active:scale-90 inline-flex items-center justify-center transition-all"
          >
            <Heart
              className={`w-7 h-7 transition-colors ${
                isFavorite
                  ? 'fill-[#ff6b7a] text-[#ff6b7a]'
                  : 'text-white/45 hover:text-white/80'
              }`}
            />
          </button>

          <div className="flex items-center gap-5 sm:gap-8">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onPrevious();
              }}
              aria-label="Previous track"
              className="w-12 h-12 rounded-full hover:bg-white/10 active:scale-90 inline-flex items-center justify-center text-white/70 hover:text-white transition-all"
            >
              <Rewind className="w-8 h-8 fill-current" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                onPlayPause();
              }}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-14 h-14 rounded-full hover:bg-white/10 active:scale-90 inline-flex items-center justify-center text-white/85 hover:text-white transition-all"
            >
              {isPlaying ? (
                <Pause className="w-9 h-9 fill-current" />
              ) : (
                <Play className="w-9 h-9 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onNext();
              }}
              aria-label="Next track"
              className="w-12 h-12 rounded-full hover:bg-white/10 active:scale-90 inline-flex items-center justify-center text-white/70 hover:text-white transition-all"
            >
              <FastForward className="w-8 h-8 fill-current" />
            </button>
          </div>
        </footer>
      </div>

      {/* Ultra-Thin Bottom Scrubbing Edge */}
      <div
        onPointerDown={handleSeekStart}
        onPointerMove={handleSeekMove}
        onPointerUp={handleSeekEnd}
        onPointerCancel={handleSeekEnd}
        aria-label="Playback progress"
        className="absolute bottom-0 inset-x-0 h-3 flex items-end cursor-pointer touch-none z-20"
      >
        <div className="w-full h-[3px] bg-white/15">
          <div
            className="h-full bg-white/75 transition-[width] duration-75"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
};
