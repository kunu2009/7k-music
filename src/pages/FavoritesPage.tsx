import React from 'react';
import { VideoCard } from '@/components/VideoCard';
import { LoadingSpinner, EmptyState } from '@/components/common';
import { usePlayer } from '@/context/PlayerContext';
import { useFavorites } from '@/hooks/useStorage';
import { YouTubeVideo } from '@/types';
import { Heart, Play } from 'lucide-react';
import { triggerHaptic } from '@/utils/feedback';

export const FavoritesPage: React.FC = () => {
  const { playVideo } = usePlayer();
  const { favorites, loading, removeFavorite, isFavorite } = useFavorites();

  const handlePlay = (video: YouTubeVideo) => {
    playVideo(video, favorites);
  };

  const handleFavorite = async (video: YouTubeVideo) => {
    if (isFavorite(video.id)) {
      await removeFavorite(video.id);
    }
  };

  return (
    <div className="app-page px-4 sm:px-6 pt-4 md:pt-7">
      <div className="max-w-7xl mx-auto min-w-0 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Favorites
            </h1>
            <p className="text-white/55 text-xs sm:text-sm tabular-nums mt-0.5">
              {favorites.length} {favorites.length === 1 ? 'track' : 'tracks'}
            </p>
          </div>

          {favorites.length > 0 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                playVideo(favorites[0], favorites);
              }}
              className="theme-primary-btn h-10 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Play All</span>
            </button>
          )}
        </div>

        {loading ? (
          <LoadingSpinner size="lg" text="Loading favorites…" />
        ) : favorites.length === 0 ? (
          <EmptyState
            icon={<Heart className="w-12 h-12" />}
            title="No Favorites Yet"
            description="Tap the heart icon on any track to save it here."
          />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-4">
            {favorites.map((video) => (
              <VideoCard
                key={video.id}
                video={video}
                onPlay={handlePlay}
                onFavorite={handleFavorite}
                isFavorite={isFavorite(video.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
