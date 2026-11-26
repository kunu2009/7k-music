import React, { useState } from 'react';
import { YouTubeVideo } from '@/types';
import { youtubeApi } from '@/utils/youtube';
import { Heart, Play, ListPlus, EyeOff, Music2 } from 'lucide-react';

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
  const [imgFailed, setImgFailed] = useState(false);

  const viewText =
    video.viewCount && video.viewCount !== '0'
      ? youtubeApi.formatViewCount(video.viewCount)
      : '';

  return (
    <article
      onClick={() => onPlay(video)}
      className="group glass-surface rounded-2xl overflow-hidden cursor-pointer interactive-lift flex flex-col min-w-0 w-full"
    >
      {/* Thumbnail */}
      <div className="relative aspect-video overflow-hidden bg-slate-900/70">
        {!imgFailed && (video.thumbnails.medium || video.thumbnails.high || video.thumbnails.default) ? (
          <img
            src={video.thumbnails.medium || video.thumbnails.high || video.thumbnails.default}
            alt={video.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-200 ease-out sm:group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#0e1a3a] to-[#081024] p-4 text-center">
            <Music2 className="w-8 h-8 text-blue-200/60" />
            <span className="text-xs text-blue-100/70 line-clamp-1">{video.channelTitle}</span>
          </div>
        )}

        {/* Scrim & Play affordance */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent flex items-center justify-center">
          <span className="hidden sm:flex w-11 h-11 rounded-full bg-blue-100/95 text-slate-950 items-center justify-center shadow-lg opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100 transition-all duration-150">
            <Play className="w-5 h-5 fill-slate-950 ml-0.5" />
          </span>
        </div>

        {/* Clean unboxed duration */}
        {video.duration && video.duration !== 'PT0S' && (
          <span className="absolute bottom-2 right-2 rounded-md bg-slate-950/85 px-1.5 py-0.5 text-[11px] font-medium text-white tabular-nums">
            {youtubeApi.formatDuration(video.duration)}
          </span>
        )}
      </div>

      {/* Content */}
      <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between gap-2">
        <div className="min-w-0">
          <h3
            className="font-semibold text-white text-sm leading-snug line-clamp-2 group-hover:text-blue-100 transition-colors"
            title={video.title}
          >
            {video.title}
          </h3>
          <p className="mt-1 text-xs text-blue-100/65 truncate tabular-nums">
            {video.channelTitle}
            {viewText ? ` · ${viewText}` : ''}
          </p>
        </div>

        {(onFavorite || onAddToPlaylist || onNotInterested) && (
          <div className="flex items-center justify-end gap-0.5 pt-1 border-t border-white/5">
            {onFavorite && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onFavorite(video);
                }}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center hover:bg-white/10 rounded-xl transition-colors"
                aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                title={isFavorite ? 'Remove favorite' : 'Favorite'}
              >
                <Heart
                  className={`w-4 h-4 ${
                    isFavorite ? 'fill-rose-400 text-rose-400' : 'text-blue-100/70'
                  }`}
                />
              </button>
            )}

            {onAddToPlaylist && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAddToPlaylist(video);
                }}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center hover:bg-white/10 rounded-xl transition-colors"
                aria-label="Add to playlist"
                title="Add to playlist"
              >
                <ListPlus className="w-4 h-4 text-blue-100/70" />
              </button>
            )}

            {onNotInterested && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNotInterested(video);
                }}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center hover:bg-white/10 rounded-xl transition-colors"
                aria-label="Hide track"
                title="Hide track"
              >
                <EyeOff className="w-4 h-4 text-blue-100/65" />
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
};
