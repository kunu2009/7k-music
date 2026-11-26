import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  CloudRain,
  Drum,
  Guitar,
  HeartHandshake,
  Library,
  MoonStar,
  PartyPopper,
  Sparkles,
  Trophy,
  Waves,
  Wine,
} from 'lucide-react';
import { youtubeApi } from '@/utils/youtube';
import { YouTubeVideo } from '@/types';
import { VideoCard } from '@/components/VideoCard';
import { VideoGridSkeleton } from '@/components/common';
import { usePlayer } from '@/context/PlayerContext';
import { useFavorites, usePlaylists } from '@/hooks/useStorage';
import { PlaylistPickerModal } from '@/components/PlaylistPickerModal';

const GENRES = [
  { id: 'pop', name: 'Pop', icon: Sparkles, query: 'pop music hits' },
  { id: 'rock', name: 'Rock', icon: Guitar, query: 'rock music hits' },
  { id: 'hip-hop', name: 'Hip-Hop', icon: Trophy, query: 'hip hop rap music' },
  { id: 'edm', name: 'EDM', icon: Drum, query: 'edm electronic dance music' },
  { id: 'jazz', name: 'Jazz', icon: Waves, query: 'jazz music' },
  { id: 'classical', name: 'Classical', icon: Library, query: 'classical music' },
  { id: 'country', name: 'Country', icon: Guitar, query: 'country music hits' },
  { id: 'latin', name: 'Latin', icon: PartyPopper, query: 'latin music reggaeton' },
  { id: 'rnb', name: 'R&B', icon: HeartHandshake, query: 'rnb soul music' },
  { id: 'indie', name: 'Indie', icon: MoonStar, query: 'indie alternative music' },
  { id: 'kpop', name: 'K-Pop', icon: Sparkles, query: 'kpop music' },
  { id: 'reggae', name: 'Reggae', icon: Waves, query: 'reggae music' },
];

const MOODS = [
  { id: 'chill', name: 'Chill', icon: Waves, query: 'chill relaxing music' },
  { id: 'workout', name: 'Workout', icon: Trophy, query: 'workout gym music' },
  { id: 'party', name: 'Party', icon: PartyPopper, query: 'party dance music' },
  { id: 'sad', name: 'Emotional', icon: CloudRain, query: 'sad emotional music' },
  { id: 'happy', name: 'Upbeat', icon: Sparkles, query: 'happy upbeat music' },
  { id: 'focus', name: 'Focus', icon: Library, query: 'focus study music' },
  { id: 'sleep', name: 'Sleep', icon: MoonStar, query: 'sleep relaxation music' },
  { id: 'romantic', name: 'Romantic', icon: Wine, query: 'romantic love songs' },
];

export function CategoriesPage() {
  const { playVideo } = usePlayer();
  const { addFavorite, removeFavorite, isFavorite } = useFavorites();
  const { playlists, addToPlaylist, createPlaylist } = usePlaylists();

  const [activeTab, setActiveTab] = useState<'genres' | 'moods'>('genres');
  const [selectedCategory, setSelectedCategory] = useState<{ id: string; name: string } | null>(null);
  const [videos, setVideos] = useState<YouTubeVideo[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedVideoForPlaylist, setSelectedVideoForPlaylist] = useState<YouTubeVideo | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const currentCategories = activeTab === 'genres' ? GENRES : MOODS;

  const handleCategoryClick = async (query: string, category: { id: string; name: string }) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setSelectedCategory(category);
    setLoading(true);
    try {
      const results = await youtubeApi.searchMusicVideos(query, 20, undefined, controller.signal);
      if (!controller.signal.aborted) {
        setVideos(results);
      }
    } catch (error) {
      if ((error as Error)?.name !== 'AbortError') {
        console.error('Error fetching category videos:', error);
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  const handleFavorite = async (video: YouTubeVideo) => {
    if (isFavorite(video.id)) {
      await removeFavorite(video.id);
    } else {
      await addFavorite(video);
    }
  };

  return (
    <div className="app-page px-4 sm:px-6 pt-5 md:pt-7">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {selectedCategory && (
              <button
                type="button"
                onClick={() => {
                  abortControllerRef.current?.abort();
                  setSelectedCategory(null);
                  setVideos([]);
                }}
                aria-label="Back to categories"
                className="min-h-[40px] min-w-[40px] rounded-xl glass-surface inline-flex items-center justify-center text-blue-100 hover:text-white transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              {selectedCategory ? selectedCategory.name : 'Explore'}
            </h1>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl glass-surface">
            {(['genres', 'moods'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  abortControllerRef.current?.abort();
                  setActiveTab(tab);
                  setSelectedCategory(null);
                  setVideos([]);
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  activeTab === tab
                    ? 'bg-blue-100 text-slate-950 font-semibold'
                    : 'text-blue-100/75 hover:text-white'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {!selectedCategory ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
            {currentCategories.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => void handleCategoryClick(category.query, { id: category.id, name: category.name })}
                className="group glass-surface rounded-2xl p-5 flex flex-col items-center justify-center gap-3 min-h-[120px] interactive-lift text-center"
              >
                <category.icon className="w-7 h-7 text-blue-200/85 group-hover:text-white transition-colors" />
                <span className="text-sm font-semibold text-white whitespace-nowrap">{category.name}</span>
              </button>
            ))}
          </div>
        ) : loading ? (
          <VideoGridSkeleton count={8} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {videos.map((video) => (
              <VideoCard
                key={video.id}
                video={video}
                onPlay={(v) => playVideo(v, videos)}
                onFavorite={handleFavorite}
                isFavorite={isFavorite(video.id)}
                onAddToPlaylist={(v) => setSelectedVideoForPlaylist(v)}
              />
            ))}
          </div>
        )}

        <PlaylistPickerModal
          isOpen={!!selectedVideoForPlaylist}
          playlists={playlists}
          onClose={() => setSelectedVideoForPlaylist(null)}
          onSelectPlaylist={async (playlistId) => {
            if (!selectedVideoForPlaylist) return;
            await addToPlaylist(playlistId, selectedVideoForPlaylist);
          }}
          onCreateAndAdd={async (playlistName) => {
            if (!selectedVideoForPlaylist) return;
            const created = await createPlaylist(playlistName);
            if (created) {
              await addToPlaylist(created.id, selectedVideoForPlaylist);
            }
          }}
        />
      </div>
    </div>
  );
}
