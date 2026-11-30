import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { PlayerStatus, SleepTimerMode, YouTubeVideo } from '@/types';
import { triggerHaptic } from '@/utils/feedback';
import { useLayout } from '@/context/LayoutContext';
import { getOptimizedThumbnail } from '@/utils/personalization';
import { useCoverPalette } from '@/hooks/useCoverPalette';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Heart,
  Volume2,
  VolumeX,
  Maximize2,
  Music2,
  ListMusic,
  Moon,
} from 'lucide-react';

interface MiniPlayerProps {
  video: YouTubeVideo | null;
  isPlaying: boolean;
  isFavorite: boolean;
  currentTime: number;
  duration: number;
  onPlayPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (time: number) => void;
  onToggleFavorite: () => void;
  onToggleMute: () => void;
  onOpenQueue: () => void;
  queueCount?: number;
  sleepTimerMode?: SleepTimerMode;
  sleepRemainingSeconds?: number | null;
  isMuted?: boolean;
  playerStatus?: PlayerStatus;
  playerErrorCode?: number | null;
}

export const MiniPlayer: React.FC<MiniPlayerProps> = ({
  video,
  isPlaying,
  isFavorite,
  currentTime,
  duration,
  onPlayPause,
  onNext,
  onPrevious,
  onSeek,
  onToggleFavorite,
  onToggleMute,
  onOpenQueue,
  queueCount = 0,
  sleepTimerMode = 'off',
  sleepRemainingSeconds = null,
  isMuted = false,
  playerStatus = 'idle',
  playerErrorCode = null,
}) => {
  const navigate = useNavigate();
  const { navMode } = useLayout();
  const [isSeeking, setIsSeeking] = useState(false);
  const [previewTime, setPreviewTime] = useState<number | null>(null);
  const [thumbFailed, setThumbFailed] = useState(false);

  const palette = useCoverPalette(video);

  useEffect(() => {
    setThumbFailed(false);
  }, [video?.id]);

  if (!video) return null;

  const activeTime = previewTime ?? currentTime;
  const progress = duration > 0 ? Math.min(100, Math.max(0, (activeTime / duration) * 100)) : 0;
  const thumbUrl = getOptimizedThumbnail(video, 'compact');

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const calculateSeekTime = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const percentage = rect.width > 0 ? clickX / rect.width : 0;
    return percentage * duration;
  };

  const handleSeekStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const newTime = calculateSeekTime(e);
    setIsSeeking(true);
    setPreviewTime(newTime);
    onSeek(newTime);
  };

  const handleSeekMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isSeeking || duration <= 0) return;
    const newTime = calculateSeekTime(e);
    setPreviewTime(newTime);
    onSeek(newTime);
  };

  const handleSeekEnd = () => {
    setIsSeeking(false);
    setPreviewTime(null);
  };

  const withHaptic = (action: () => void, intensity: 'light' | 'medium' = 'light') => () => {
    triggerHaptic(intensity);
    action();
  };

  const dockPositionClass =
    navMode === 'sidebar'
      ? 'bottom-[calc(0.65rem+env(safe-area-inset-bottom))] left-[4.25rem] right-2 md:bottom-3 md:left-[14.75rem] md:right-4'
      : 'bottom-[calc(4.35rem+env(safe-area-inset-bottom))] left-2 right-2 md:bottom-3 md:left-4 md:right-4';

  const sleepBadge =
    sleepTimerMode === 'end_of_track'
      ? 'EOT'
      : sleepRemainingSeconds !== null
        ? `${Math.ceil(sleepRemainingSeconds / 60)}m`
        : null;

  const miniPlayerNode = (
    <div className={`fixed z-50 chrome-fixed-bar ${dockPositionClass}`}>
      <div
        className="max-w-5xl mx-auto relative rounded-2xl shadow-2xl overflow-hidden backdrop-blur-xl transition-all duration-700 ease-out border"
        style={{
          background: `linear-gradient(125deg, ${palette.canvasTop} 0%, ${palette.canvasBottom} 58%, rgba(${palette.secondaryRgb}, 0.34) 100%)`,
          borderColor: palette.borderTint,
          boxShadow: `0 14px 36px rgba(2, 6, 18, 0.55), 0 0 32px rgba(${palette.primaryRgb}, 0.28)`,
        }}
      >
        {/* Dynamic Cover-Colored Progress Scrubber */}
        <div
          className="h-1.5 bg-white/10 cursor-pointer relative group"
          onPointerDown={handleSeekStart}
          onPointerMove={handleSeekMove}
          onPointerUp={handleSeekEnd}
          onPointerCancel={handleSeekEnd}
          onPointerLeave={handleSeekEnd}
        >
          <div
            className="h-full transition-[width] duration-100"
            style={{
              width: `${progress}%`,
              background: `linear-gradient(90deg, ${palette.primary}, ${palette.secondary})`,
            }}
          />
        </div>

        <div className="px-2.5 sm:px-4 py-2 flex items-center justify-between gap-2 sm:gap-3">
          {/* Track info + Mini Rotating Disc */}
          <button
            type="button"
            onClick={() => navigate('/now-playing')}
            className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0 text-left rounded-xl hover:bg-white/5 p-1 -m-1 transition-colors"
          >
            <div
              className="relative w-11 h-11 sm:w-12 sm:h-12 rounded-full shrink-0 p-[3px] shadow-md transition-all duration-700"
              style={{
                background: `conic-gradient(from 40deg, rgba(${palette.primaryRgb}, 0.55), rgba(15, 23, 42, 0.95), rgba(${palette.secondaryRgb}, 0.55), rgba(15, 23, 42, 0.95))`,
                boxShadow: `0 0 16px rgba(${palette.primaryRgb}, 0.28)`,
              }}
            >
              <div
                className="w-full h-full rounded-full overflow-hidden relative disc-spin-slow"
                style={{ animationPlayState: isPlaying ? 'running' : 'paused' }}
              >
                {!thumbFailed && thumbUrl ? (
                  <img
                    src={thumbUrl}
                    alt={video.title}
                    referrerPolicy="no-referrer"
                    onError={() => setThumbFailed(true)}
                    className="w-full h-full object-cover scale-125"
                  />
                ) : (
                  <div className="w-full h-full bg-slate-900 flex items-center justify-center">
                    <Music2 className="w-4 h-4 text-blue-200" />
                  </div>
                )}
                {/* Vinyl center spindle hole */}
                <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#060b18] border border-white/35 shadow-inner" />
                </span>
              </div>
            </div>

            <div className="min-w-0">
              <p className="text-white text-xs sm:text-sm font-semibold truncate">{video.title}</p>
              <p className="text-blue-100/72 text-[11px] sm:text-xs truncate">
                {playerStatus === 'error'
                  ? `Unavailable (${playerErrorCode ?? 'err'})`
                  : playerStatus === 'buffering'
                    ? 'Buffering…'
                    : video.channelTitle}
              </p>
            </div>
          </button>

          {/* Center playback controls */}
          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={withHaptic(onPrevious)}
              className="hidden sm:inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full hover:bg-white/10 text-blue-100 transition-colors"
              aria-label="Previous track"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={withHaptic(onPlayPause, 'medium')}
              className="w-10 h-10 rounded-full text-slate-950 flex items-center justify-center transition-all duration-500 active:scale-95 shadow-md"
              style={{
                background: `linear-gradient(135deg, #ffffff 0%, ${palette.primary} 100%)`,
                boxShadow: `0 0 18px rgba(${palette.primaryRgb}, 0.36)`,
              }}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-slate-950" />
              ) : (
                <Play className="w-4 h-4 fill-slate-950 ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={withHaptic(onNext)}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full hover:bg-white/10 text-blue-100 transition-colors"
              aria-label="Next track"
            >
              <SkipForward className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={withHaptic(onOpenQueue)}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full hover:bg-white/10 text-blue-100/80 transition-colors relative"
              aria-label={`Open queue (${queueCount})`}
              title="Queue"
            >
              <ListMusic className="w-4 h-4" />
            </button>
          </div>

          {/* Right desktop controls */}
          <div className="hidden md:flex items-center gap-1.5 shrink-0">
            {sleepBadge && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-400/20 text-indigo-200 text-[11px] font-semibold tabular-nums">
                <Moon className="w-3 h-3" />
                {sleepBadge}
              </span>
            )}

            <span className="text-blue-100/70 text-xs tabular-nums mr-1">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>

            <button
              type="button"
              onClick={withHaptic(onToggleFavorite)}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full hover:bg-white/10 transition-colors"
              aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            >
              <Heart
                className={`w-4 h-4 ${isFavorite ? 'fill-rose-400 text-rose-400' : 'text-blue-100/75'}`}
              />
            </button>

            <button
              type="button"
              onClick={withHaptic(onToggleMute)}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full hover:bg-white/10 text-blue-100/75 transition-colors"
              aria-label={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={withHaptic(() => navigate('/now-playing'))}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full hover:bg-white/10 text-blue-100/75 transition-colors"
              aria-label="Expand player"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(miniPlayerNode, document.body);
  }
  return miniPlayerNode;
};
