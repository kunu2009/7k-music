import React, { useEffect, useRef, useState } from 'react';
import { YouTubeVideo } from '@/types';
import { youtubeApi } from '@/utils/youtube';
import { getOptimizedThumbnail } from '@/utils/personalization';
import { usePlayer } from '@/context/PlayerContext';
import { triggerHaptic } from '@/utils/feedback';
import {
  EyeOff,
  Heart,
  ListEnd,
  ListPlus,
  MoreHorizontal,
  Music2,
  Play,
  SkipForward,
} from 'lucide-react';

interface VideoCardProps {
  video: YouTubeVideo;
  onPlay: (video: YouTubeVideo) => void;
  onFavorite?: (video: YouTubeVideo) => void;
  isFavorite?: boolean;
  onAddToPlaylist?: (video: YouTubeVideo) => void;
  onNotInterested?: (video: YouTubeVideo) => void;
}

export const VideoCard: React.FC<VideoCardProps> = ({
  video,
  onPlay,
  onFavorite,
  isFavorite = false,
  onAddToPlaylist,
  onNotInterested,
}) => {
  const { currentVideo, isPlaying, addToQueue, addToQueueNext } = usePlayer();
  const [imgFailed, setImgFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const thumbUrl = getOptimizedThumbnail(video, 'card');
  const isCurrentTrack = currentVideo?.id === video.id;

  const viewText =
    video.viewCount && video.viewCount !== '0'
      ? youtubeApi.formatViewCount(video.viewCount)
      : '';

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [menuOpen]);

  const hasActions = Boolean(onFavorite || onAddToPlaylist || onNotInterested);

  return (
    <article
      onClick={() => {
        triggerHaptic('light');
        onPlay(video);
      }}
      className="group relative flex flex-col min-w-0 w-full cursor-pointer select-none active:scale-[0.98] transition-transform duration-150"
    >
      {/* Artwork Stage */}
      <div
        className="relative aspect-video rounded-2xl overflow-hidden bg-white/[0.05] transition-all duration-300"
        style={
          isCurrentTrack
            ? {
                boxShadow:
                  '0 0 0 2px var(--theme-primary), 0 12px 28px rgba(var(--theme-primary-rgb), 0.25)',
              }
            : { boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)' }
        }
      >
        {!imgFailed && thumbUrl ? (
          <img
            src={thumbUrl}
            alt={video.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-300 ease-out sm:group-hover:scale-[1.04]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-white/[0.08] to-white/[0.02] p-4 text-center">
            <Music2 className="w-7 h-7 text-white/40" />
            <span className="text-xs text-white/60 line-clamp-1">{video.channelTitle}</span>
          </div>
        )}

        {/* Measured Gradient Scrim */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent opacity-80 group-hover:opacity-100 transition-opacity" />

        {/* Hover Play Circle */}
        <span
          className="hidden sm:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-11 h-11 rounded-full items-center justify-center shadow-xl opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100 transition-all duration-150"
          style={{
            backgroundColor: 'var(--theme-primary)',
            color: 'var(--theme-on-primary)',
          }}
        >
          <Play className="w-5 h-5 fill-current ml-0.5" />
        </span>

        {/* Live Playing Indicator */}
        {isCurrentTrack && (
          <span
            className="absolute top-2.5 left-2.5 inline-flex items-end gap-[2px] h-4 px-2 py-1 rounded-md bg-black/70 backdrop-blur-md"
            aria-label="Currently playing"
          >
            <span
              className={`w-[2px] h-full rounded-full ${isPlaying ? 'eq-bar-1' : 'h-1.5'}`}
              style={{ backgroundColor: 'var(--theme-primary)' }}
            />
            <span
              className={`w-[2px] h-full rounded-full ${isPlaying ? 'eq-bar-2' : 'h-2.5'}`}
              style={{ backgroundColor: 'var(--theme-primary)' }}
            />
            <span
              className={`w-[2px] h-full rounded-full ${isPlaying ? 'eq-bar-3' : 'h-1.5'}`}
              style={{ backgroundColor: 'var(--theme-primary)' }}
            />
          </span>
        )}

        {/* Duration Stamp */}
        {video.duration && video.duration !== 'PT0S' && (
          <span className="absolute bottom-2 right-2 rounded-md bg-black/75 backdrop-blur-sm px-1.5 py-0.5 text-[11px] font-medium text-white/95 tabular-nums">
            {youtubeApi.formatDuration(video.duration)}
          </span>
        )}
      </div>

      {/* Minimalist Title + Single-Line Metadata + Compact Menu */}
      <div className="pt-2.5 px-0.5 flex items-start justify-between gap-1.5 min-w-0">
        <div className="min-w-0 flex-1">
          <h3
            className="font-semibold text-[13px] sm:text-sm leading-snug line-clamp-2 transition-colors"
            style={{ color: isCurrentTrack ? 'var(--theme-primary)' : '#ffffff' }}
            title={video.title}
          >
            {video.title}
          </h3>
          <p className="mt-0.5 text-xs text-white/55 truncate tabular-nums">
            {video.channelTitle}
            {viewText ? ` · ${viewText}` : ''}
          </p>
        </div>

        {hasActions && (
          <div className="relative flex items-center shrink-0 -mr-1.5" ref={menuRef}>
            {onFavorite && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerHaptic('light');
                  onFavorite(video);
                }}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full hover:bg-white/10 active:scale-90 transition-all"
                aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              >
                <Heart
                  className={`w-4 h-4 transition-transform ${
                    isFavorite ? 'fill-rose-400 text-rose-400 scale-110' : 'text-white/55 hover:text-white'
                  }`}
                />
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerHaptic('light');
                setMenuOpen((prev) => !prev);
              }}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full hover:bg-white/10 text-white/55 hover:text-white active:scale-90 transition-all"
              aria-label="Track options"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {menuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 bottom-10 z-40 w-44 rounded-2xl border border-white/15 bg-[#0c101c]/95 backdrop-blur-2xl shadow-2xl p-1.5 text-xs text-white space-y-0.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    addToQueueNext(video);
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 text-left transition-colors"
                >
                  <SkipForward className="w-3.5 h-3.5 text-white/70" />
                  <span>Play Next</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    addToQueue(video);
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 text-left transition-colors"
                >
                  <ListEnd className="w-3.5 h-3.5 text-white/70" />
                  <span>Add to Queue</span>
                </button>
                {onAddToPlaylist && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onAddToPlaylist(video);
                      setMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 text-left transition-colors"
                  >
                    <ListPlus className="w-3.5 h-3.5 text-white/70" />
                    <span>Add to Playlist</span>
                  </button>
                )}
                {onNotInterested && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onNotInterested(video);
                      setMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-rose-500/15 text-rose-300 text-left transition-colors"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Hide Track</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
};
