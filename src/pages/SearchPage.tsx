import React, { useEffect, useRef, useState } from 'react';
import { SearchBar } from '@/components/SearchBar';
import { VideoCard } from '@/components/VideoCard';
import { EmptyState, VideoGridSkeleton } from '@/components/common';
import { YouTubeVideo } from '@/types';
import { youtubeApi } from '@/utils/youtube';
import { usePlayer } from '@/context/PlayerContext';
import { useFavorites, usePlaylists } from '@/hooks/useStorage';
import { PlaylistPickerModal } from '@/components/PlaylistPickerModal';
import { Search as SearchIcon } from 'lucide-react';
import { OptimizedArtwork } from '@/components/OptimizedArtwork';
import { SectionBackdrop } from '@/components/SectionBackdrop';
import { ArtworkKey } from '@/utils/artwork';

const SEARCH_CACHE_PREFIX = 'search-cache-v3:';
const QUICK_TOPICS = ['Lo-fi', 'Pop Hits', 'Hip-Hop', 'Indie', 'EDM', 'Acoustic'];

const SONIC_CRATES: Array<{
  id: string;
  title: string;
  subtitle: string;
  query: string;
  art: ArtworkKey;
  treatment?: 'default' | 'framed-print' | 'duotone-dark';
}> = [
  {
    id: 'crate-wheel',
    title: 'Essential Rotation',
    subtitle: 'Indie, alt-pop & timeless staples',
    query: 'indie alternative pop songs official audio',
    art: 'ipodWheel',
  },
  {
    id: 'crate-vinyl',
    title: 'Turntable Sessions',
    subtitle: 'Grunge, rock & midnight records',
    query: 'classic alternative rock songs official audio',
    art: 'vinylSpin',
  },
  {
    id: 'crate-blues',
    title: 'Blues, Jazz & Soul',
    subtitle: 'Warm brass, keys & live acoustics',
    query: 'jazz soul songs official audio',
    art: 'bluesTrio',
    treatment: 'framed-print',
  },
];

const SEARCH_NOISE_TERMS = [
  'official',
  'video',
  'lyrics',
  'lyric',
  'audio',
  'live',
  'bass',
  'boosted',
  '8d',
  'slowed',
  'reverb',
  'remix',
];

function sanitizeSearchQuery(query: string) {
  return query
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildFallbackQueries(query: string) {
  const clean = sanitizeSearchQuery(query);
  const tokens = clean.split(' ').filter(Boolean);
  const withoutNoise = tokens.filter((token) => !SEARCH_NOISE_TERMS.includes(token));
  const shorter = withoutNoise.length > 2 ? withoutNoise.slice(0, withoutNoise.length - 1) : withoutNoise;

  return [
    ...new Set(
      [query.trim(), clean, withoutNoise.join(' '), shorter.join(' ')]
        .map((v) => v.trim())
        .filter(Boolean)
    ),
  ];
}

function dedupeVideos(videos: YouTubeVideo[]) {
  const seen = new Set<string>();
  return videos.filter((video) => {
    if (seen.has(video.id)) return false;
    seen.add(video.id);
    return true;
  });
}

export const SearchPage: React.FC = () => {
  const [searchResults, setSearchResults] = useState<YouTubeVideo[]>([]);
  const [selectedVideoForPlaylist, setSelectedVideoForPlaylist] = useState<YouTubeVideo | null>(null);
  const [lastQuery, setLastQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { playVideo } = usePlayer();
  const { addFavorite, removeFavorite, isFavorite } = useFavorites();
  const { playlists, addToPlaylist, createPlaylist } = usePlaylists();
  const abortControllerRef = useRef<AbortController | null>(null);
  const handleSearchRef = useRef<(query: string) => Promise<void>>(async () => {});

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleSearch = async (query: string) => {
    const clean = query.trim();
    if (!clean) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const normalizedQuery = clean.toLowerCase();
    setLastQuery(clean);
    setLoading(true);
    setHasSearched(true);
    setError(null);

    try {
      const variants = buildFallbackQueries(clean);
      let combined: YouTubeVideo[] = [];

      for (let index = 0; index < variants.length; index += 1) {
        if (controller.signal.aborted) return;
        const results = await youtubeApi.searchMusicVideos(
          variants[index],
          index === 0 ? 20 : 12,
          undefined,
          controller.signal
        );
        combined = dedupeVideos([...combined, ...results]);
        if (combined.length >= 16 || (index === 0 && combined.length >= 8)) {
          break;
        }
      }

      if (controller.signal.aborted) return;
      const finalResults = combined.slice(0, 20);
      setSearchResults(finalResults);
      localStorage.setItem(
        `${SEARCH_CACHE_PREFIX}${normalizedQuery}`,
        JSON.stringify({ results: finalResults, cachedAt: Date.now() })
      );
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      console.error('Error searching videos:', err);
      try {
        const cached = localStorage.getItem(`${SEARCH_CACHE_PREFIX}${normalizedQuery}`);
        if (cached) {
          const parsed = JSON.parse(cached) as { results: YouTubeVideo[] };
          if (Array.isArray(parsed.results) && parsed.results.length > 0) {
            setSearchResults(parsed.results);
            setError('Showing cached results.');
            return;
          }
        }
      } catch {
        // ignore cache error
      }
      setSearchResults([]);
      setError('Search failed. Check your connection and try again.');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  handleSearchRef.current = handleSearch;

  useEffect(() => {
    if (!error || !lastQuery.trim()) return;
    const onReconnect = () => {
      void handleSearchRef.current(lastQuery);
    };
    window.addEventListener('online', onReconnect);
    return () => window.removeEventListener('online', onReconnect);
  }, [error, lastQuery]);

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
        <section className="relative overflow-hidden rounded-3xl border border-blue-200/16 bg-[#071026]/55 p-5 sm:p-7 shadow-[0_12px_32px_rgba(2,6,18,0.38)]">
          <SectionBackdrop
            art="ipodWheel"
            priority
            imageOpacityClass="opacity-[0.28]"
            scrimClassName="bg-gradient-to-r from-[#050b1b]/95 via-[#07122c]/82 to-[#07122d]/68"
          />

          <div className="relative z-[1] space-y-4 max-w-2xl">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Search</h1>
              <p className="text-xs sm:text-sm text-blue-100/72 mt-1">
                Find tracks, live sessions, artists, or late-night moods
              </p>
            </div>
            <SearchBar onSearch={(q) => void handleSearch(q)} placeholder="Songs, artists, or moods…" />

            {!hasSearched && (
              <div className="flex flex-wrap gap-2 pt-1">
                {QUICK_TOPICS.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => void handleSearch(`${topic} music`)}
                    className="px-3.5 py-1.5 rounded-xl bg-white/8 hover:bg-white/14 border border-blue-200/16 text-xs font-medium text-blue-100/90 hover:text-white transition-colors whitespace-nowrap"
                  >
                    {topic}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {loading ? (
          <VideoGridSkeleton count={8} />
        ) : !hasSearched ? (
          <section className="relative overflow-hidden rounded-3xl border border-blue-200/16 bg-[#071026]/55 p-4 sm:p-6 space-y-4">
            <SectionBackdrop
              art="midnightCollage"
              objectPosition="center 20%"
              imageOpacityClass="opacity-[0.24]"
              scrimClassName="bg-gradient-to-br from-[#050b1b]/92 via-[#07112a]/80 to-[#050b1c]/90"
            />
            <div className="relative z-[1] space-y-3.5">
              <h2 className="text-sm sm:text-base font-semibold text-white">Start with a Crate</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {SONIC_CRATES.map((crate) => (
                  <button
                    key={crate.id}
                    type="button"
                    onClick={() => void handleSearch(crate.query)}
                    className="group glass-surface rounded-2xl p-3 text-left interactive-lift flex sm:flex-col items-center sm:items-stretch gap-3.5 sm:gap-3"
                  >
                    <div className="w-24 h-24 sm:w-full sm:aspect-[4/3] rounded-xl overflow-hidden shrink-0">
                      <OptimizedArtwork
                        art={crate.art}
                        treatment={crate.treatment || 'default'}
                        className="w-full h-full rounded-xl"
                        imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-white group-hover:text-blue-100 transition-colors truncate">
                        {crate.title}
                      </h3>
                      <p className="text-xs text-blue-100/65 mt-0.5 line-clamp-2">{crate.subtitle}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </section>
        ) : searchResults.length === 0 ? (
          <EmptyState
            icon={<SearchIcon className="w-11 h-11" />}
            title="No matches found"
            description={error || 'Try another keyword or artist name.'}
          />
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-blue-100/65 tabular-nums">
              {searchResults.length} results for “{lastQuery}”{error ? ` · ${error}` : ''}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {searchResults.map((video) => (
                <VideoCard
                  key={video.id}
                  video={video}
                  onPlay={(v) => playVideo(v, searchResults)}
                  onFavorite={handleFavorite}
                  isFavorite={isFavorite(video.id)}
                  onAddToPlaylist={(v) => setSelectedVideoForPlaylist(v)}
                />
              ))}
            </div>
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
};
