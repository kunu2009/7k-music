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

const SEARCH_CACHE_PREFIX = 'search-cache-v2:';
const QUICK_TOPICS = ['Lo-fi', 'Pop Hits', 'Hip-Hop', 'Indie', 'EDM', 'Acoustic'];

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
        <div className="space-y-4 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Search</h1>
          <SearchBar onSearch={(q) => void handleSearch(q)} placeholder="Songs, artists, or moods…" />

          {!hasSearched && (
            <div className="flex flex-wrap gap-2 pt-1">
              {QUICK_TOPICS.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => void handleSearch(`${topic} music`)}
                  className="px-3.5 py-1.5 rounded-xl glass-surface text-xs font-medium text-blue-100/85 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  {topic}
                </button>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <VideoGridSkeleton count={8} />
        ) : !hasSearched ? (
          <EmptyState
            icon={<SearchIcon className="w-11 h-11" />}
            title="Find a track"
            description="Search any song, artist, or genre, or pick a quick topic above."
          />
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
