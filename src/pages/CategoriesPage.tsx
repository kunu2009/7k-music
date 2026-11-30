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
import { OptimizedArtwork } from '@/components/OptimizedArtwork';
import { SectionBackdrop } from '@/components/SectionBackdrop';
import { ArtworkKey, isLightNetworkArtworkMode } from '@/utils/artwork';

interface CategoryItem {
  id: string;
  name: string;
  icon: typeof Sparkles;
  query: string;
  art: ArtworkKey;
  treatment?: 'default' | 'duotone-dark';
}

const GENRES: CategoryItem[] = [
  { id: 'pop', name: 'Pop', icon: Sparkles, query: 'pop hit songs official audio', art: 'cobaltHalftone' },
  {
    id: 'rock',
    name: 'Rock',
    icon: Guitar,
    query: 'rock hit songs official audio',
    art: 'libertyGuitar',
    treatment: 'duotone-dark',
  },
  { id: 'hip-hop', name: 'Hip-Hop', icon: Trophy, query: 'hip hop rap songs official audio', art: 'denimStars' },
  { id: 'edm', name: 'EDM', icon: Drum, query: 'electronic dance songs official audio', art: 'ipodWheel' },
  {
    id: 'jazz',
    name: 'Jazz',
    icon: Waves,
    query: 'jazz songs official audio',
    art: 'bluesTrio',
    treatment: 'duotone-dark',
  },
  { id: 'classical', name: 'Classical', icon: Library, query: 'classical piano pieces official audio', art: 'vinylSpin' },
  {
    id: 'country',
    name: 'Country',
    icon: Guitar,
    query: 'country hit songs official audio',
    art: 'denimStars',
  },
  { id: 'latin', name: 'Latin', icon: PartyPopper, query: 'latin reggaeton songs official audio', art: 'cobaltHalftone' },
  { id: 'rnb', name: 'R&B', icon: HeartHandshake, query: 'rnb soul songs official audio', art: 'vinylSpin' },
  { id: 'indie', name: 'Indie', icon: MoonStar, query: 'indie alternative songs official audio', art: 'midnightCollage' },
  { id: 'kpop', name: 'K-Pop', icon: Sparkles, query: 'kpop songs official audio', art: 'ipodWheel' },
  { id: 'reggae', name: 'Reggae', icon: Waves, query: 'reggae songs official audio', art: 'snoopyListen' },
];

const MOODS: CategoryItem[] = [
  { id: 'chill', name: 'Chill', icon: Waves, query: 'chill indie pop songs official audio', art: 'snoopyListen' },
  {
    id: 'workout',
    name: 'Workout',
    icon: Trophy,
    query: 'workout hip hop pop songs official audio',
    art: 'libertyGuitar',
    treatment: 'duotone-dark',
  },
  { id: 'party', name: 'Party', icon: PartyPopper, query: 'party dance pop songs official audio', art: 'cobaltHalftone' },
  { id: 'sad', name: 'Emotional', icon: CloudRain, query: 'sad emotional songs official audio', art: 'denimStars' },
  { id: 'happy', name: 'Upbeat', icon: Sparkles, query: 'upbeat feel good pop songs official audio', art: 'ipodWheel' },
  {
    id: 'focus',
    name: 'Focus',
    icon: Library,
    query: 'acoustic ambient songs official audio',
    art: 'bluesTrio',
    treatment: 'duotone-dark',
  },
  { id: 'sleep', name: 'Sleep', icon: MoonStar, query: 'soft acoustic lullaby songs', art: 'snoopyListen' },
  { id: 'romantic', name: 'Romantic', icon: Wine, query: 'romantic love songs official audio', art: 'midnightCollage' },
];

export function CategoriesPage() {
  const { playVideo } = usePlayer();
  const { addFavorite, removeFavorite, isFavorite } = useFavorites();
  const { playlists, addToPlaylist, createPlaylist } = usePlaylists();

  const [activeTab, setActiveTab] = useState<'genres' | 'moods'>('genres');
  const [selectedCategory, setSelectedCategory] = useState<{
    id: string;
    name: string;
    art: ArtworkKey;
    treatment?: 'default' | 'duotone-dark';
  } | null>(null);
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

  const handleCategoryClick = async (category: CategoryItem) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setSelectedCategory({
      id: category.id,
      name: category.name,
      art: category.art,
      treatment: category.treatment,
    });
    setLoading(true);
    try {
      const results = await youtubeApi.searchMusicVideos(category.query, 20, undefined, controller.signal);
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

  const headerArt: ArtworkKey = selectedCategory
    ? selectedCategory.art
    : activeTab === 'genres'
      ? 'bluesTrio'
      : 'snoopyListen';

  const headerTreatment = selectedCategory
    ? selectedCategory.treatment
    : activeTab === 'genres'
      ? 'duotone-dark'
      : 'default';

  return (
    <div className="app-page px-4 sm:px-6 pt-5 md:pt-7">
      <div className="max-w-7xl mx-auto space-y-6">
        <section className="relative overflow-hidden rounded-3xl border border-blue-200/16 bg-[#071026]/55 p-5 sm:p-6 shadow-[0_12px_32px_rgba(2,6,18,0.38)]">
          <SectionBackdrop
            art={headerArt}
            treatment={headerTreatment}
            priority
            imageOpacityClass="opacity-[0.30]"
            scrimClassName="bg-gradient-to-r from-[#050b1b]/95 via-[#07122c]/80 to-[#07122d]/72"
          />

          <div className="relative z-[1] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {selectedCategory && (
                <button
                  type="button"
                  onClick={() => {
                    abortControllerRef.current?.abort();
                    setSelectedCategory(null);
                    setVideos([]);
                  }}
                  aria-label="Back to categories"
                  className="min-h-[40px] min-w-[40px] rounded-xl glass-surface inline-flex items-center justify-center text-blue-100 hover:text-white transition-colors shrink-0"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              <div className="min-w-0">
                <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight truncate">
                  {selectedCategory ? selectedCategory.name : 'Explore'}
                </h1>
                <p className="text-xs sm:text-sm text-blue-100/72 mt-0.5 truncate">
                  {selectedCategory
                    ? `Curated ${selectedCategory.name.toLowerCase()} streams ready to queue`
                    : activeTab === 'genres'
                      ? 'Browse genres from late-night jazz to arena rock'
                      : 'Pick a mood and let the room shift around you'}
                </p>
              </div>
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
        </section>

        {!selectedCategory ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
            {currentCategories.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => void handleCategoryClick(category)}
                className="group relative overflow-hidden glass-surface rounded-2xl p-5 flex flex-col items-center justify-center gap-3 min-h-[124px] interactive-lift text-center"
              >
                {!isLightNetworkArtworkMode() && (
                  <OptimizedArtwork
                    art={category.art}
                    treatment={category.treatment || 'default'}
                    className="absolute inset-0 w-full h-full opacity-35 group-hover:opacity-50 transition-opacity duration-200 pointer-events-none"
                    imgClassName="transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#040914]/92 via-[#071128]/72 to-[#0b1838]/58" />
                <category.icon className="relative z-[1] w-7 h-7 text-blue-200/90 group-hover:text-white transition-colors" />
                <span className="relative z-[1] text-sm font-semibold text-white whitespace-nowrap">
                  {category.name}
                </span>
              </button>
            ))}
          </div>
        ) : loading ? (
          <VideoGridSkeleton count={8} />
        ) : (
          <section className="relative overflow-hidden rounded-3xl border border-blue-200/16 bg-[#071026]/55 p-4 sm:p-6">
            <SectionBackdrop
              art={selectedCategory.art}
              treatment={selectedCategory.treatment}
              imageOpacityClass="opacity-[0.22]"
              scrimClassName="bg-gradient-to-br from-[#050b1b]/92 via-[#07112a]/80 to-[#050b1c]/90"
            />
            <div className="relative z-[1] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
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
          </section>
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
