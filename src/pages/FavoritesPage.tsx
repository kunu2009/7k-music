import React from 'react';
import { VideoCard } from '@/components/VideoCard';
import { LoadingSpinner, EmptyState } from '@/components/common';
import { usePlayer } from '@/context/PlayerContext';
import { useFavorites } from '@/hooks/useStorage';
import { YouTubeVideo } from '@/types';
import { Heart } from 'lucide-react';
import { SectionBackdrop } from '@/components/SectionBackdrop';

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
      <div className="max-w-7xl mx-auto min-w-0 space-y-6">
        {/* Header */}
        <section className="relative overflow-hidden rounded-3xl border border-blue-200/16 bg-[#071026]/55 p-5 sm:p-6 shadow-[0_12px_32px_rgba(2,6,18,0.38)]">
          <SectionBackdrop
            art="vinylSpin"
            priority
            imageOpacityClass="opacity-[0.30]"
            scrimClassName="bg-gradient-to-r from-[#050b1b]/95 via-[#07122c]/80 to-[#07122d]/72"
          />
          <div className="relative z-[1]">
            <div className="flex items-center gap-2.5 mb-1">
              <Heart className="w-6 h-6 text-rose-400 fill-rose-400 shrink-0" />
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Favorites</h1>
            </div>
            <p className="text-blue-100/75 text-xs sm:text-sm tabular-nums">
              Tracks you&apos;ve saved for quick access
              {favorites.length > 0
                ? ` · ${favorites.length} ${favorites.length === 1 ? 'track' : 'tracks'}`
                : ''}
            </p>
          </div>
        </section>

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
          <section className="relative overflow-hidden rounded-3xl border border-blue-200/16 bg-[#071026]/55 p-4 sm:p-6">
            <SectionBackdrop
              art="denimStars"
              imageOpacityClass="opacity-[0.22]"
              scrimClassName="bg-gradient-to-br from-[#050b1b]/92 via-[#07112a]/80 to-[#050b1c]/90"
            />
            <div className="relative z-[1] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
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
          </section>
        )}
      </div>
    </div>
  );
};
