import React from 'react';
import { VideoCard } from '@/components/VideoCard';
import { LoadingSpinner, EmptyState } from '@/components/common';
import { usePlayer } from '@/context/PlayerContext';
import { useFavorites } from '@/hooks/useStorage';
import { YouTubeVideo } from '@/types';
import { Heart } from 'lucide-react';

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
    <div className="app-page px-3.5 sm:px-6 pt-4 md:pt-7">
      <div className="max-w-7xl mx-auto min-w-0">
        {/* Header */}
        <div className="mb-6 sm:mb-8">
          <div className="flex items-center gap-2.5 mb-1">
            <Heart className="w-6 h-6 text-rose-400 fill-rose-400 shrink-0" />
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Favorites</h1>
          </div>
          <p className="text-blue-100/70 text-xs sm:text-sm">
            Tracks you&apos;ve saved for quick access
          </p>
        </div>

        {/* Content */}
        {loading ? (
          <LoadingSpinner size="lg" text="Loading your favorites..." />
        ) : favorites.length === 0 ? (
          <EmptyState
            icon={<Heart className="w-14 h-14" />}
            title="No Favorites Yet"
            description="Start adding music videos to your favorites by clicking the heart icon."
          />
        ) : (
          <>
            <div className="mb-4">
              <p className="text-blue-100/70 text-xs tabular-nums">
                {favorites.length} {favorites.length === 1 ? 'track' : 'tracks'}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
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
          </>
        )}
      </div>
    </div>
  );
};
