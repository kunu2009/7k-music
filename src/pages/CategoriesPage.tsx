import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  Flame,
  Play,
  Radio,
  Search,
  Shuffle,
  TrendingUp,
  X,
} from 'lucide-react';
import { youtubeApi } from '@/utils/youtube';
import { YouTubeVideo } from '@/types';
import { VideoCard } from '@/components/VideoCard';
import { VideoGridSkeleton } from '@/components/common';
import { usePlayer } from '@/context/PlayerContext';
import { useFavorites, usePlaylists } from '@/hooks/useStorage';
import { PlaylistPickerModal } from '@/components/PlaylistPickerModal';
import { OptimizedArtwork } from '@/components/OptimizedArtwork';
import { ArtworkKey, isLightNetworkArtworkMode } from '@/utils/artwork';
import { triggerHaptic } from '@/utils/feedback';

interface CategoryItem {
  id: string;
  name: string;
  query: string;
  art: ArtworkKey;
  treatment?: 'default' | 'duotone-dark';
  subtitle?: string;
}

const REGIONS: Array<{ code: string; label: string }> = [
  { code: 'US', label: 'US' },
  { code: 'IN', label: 'India' },
  { code: 'GB', label: 'UK' },
  { code: 'JP', label: 'Japan' },
  { code: 'KR', label: 'Korea' },
  { code: 'BR', label: 'Brazil' },
  { code: 'DE', label: 'Germany' },
];

const SOUNDSCAPES: CategoryItem[] = [
  {
    id: 'late-night-vinyl',
    name: 'Late Night Vinyl',
    subtitle: 'Warm grooves after midnight',
    query: 'late night chill indie soul rnb songs official audio',
    art: 'vinylSpin',
  },
  {
    id: 'midnight-chill',
    name: 'Midnight Lo-Fi',
    subtitle: 'Soft beats & ambient haze',
    query: 'lofi chillhop ambient study music mix',
    art: 'midnightCollage',
  },
  {
    id: 'soul-brass',
    name: 'Soul & Blues',
    subtitle: 'Warm brass & live room sessions',
    query: 'neo soul jazz blues songs official audio',
    art: 'bluesTrio',
    treatment: 'duotone-dark',
  },
  {
    id: 'indie-drive',
    name: 'Golden Hour Indie',
    subtitle: 'Dream pop & open roads',
    query: 'dream pop indie rock songs official audio',
    art: 'denimStars',
  },
  {
    id: 'acoustic-calm',
    name: 'Acoustic Unplugged',
    subtitle: 'Stripped vocals & strings',
    query: 'acoustic unplugged stripped sessions official audio',
    art: 'snoopyListen',
  },
  {
    id: 'electric-pulse',
    name: 'Electric Pulse',
    subtitle: 'Synthwave & deep house',
    query: 'synthwave melodic deep house official audio',
    art: 'ipodWheel',
  },
];

const GENRES: CategoryItem[] = [
  { id: 'pop', name: 'Pop', query: 'pop hit songs official audio', art: 'cobaltHalftone' },
  {
    id: 'rock',
    name: 'Rock',
    query: 'rock hit songs official audio',
    art: 'libertyGuitar',
    treatment: 'duotone-dark',
  },
  { id: 'hip-hop', name: 'Hip-Hop', query: 'hip hop rap songs official audio', art: 'denimStars' },
  { id: 'edm', name: 'Electronic', query: 'electronic dance songs official audio', art: 'ipodWheel' },
  {
    id: 'jazz',
    name: 'Jazz',
    query: 'jazz songs official audio',
    art: 'bluesTrio',
    treatment: 'duotone-dark',
  },
  { id: 'classical', name: 'Classical', query: 'classical piano pieces official audio', art: 'vinylSpin' },
  { id: 'rnb', name: 'R&B', query: 'rnb soul songs official audio', art: 'midnightCollage' },
  { id: 'indie', name: 'Indie', query: 'indie alternative songs official audio', art: 'denimStars' },
  { id: 'kpop', name: 'K-Pop', query: 'kpop hit songs official audio', art: 'ipodWheel' },
  { id: 'latin', name: 'Latin', query: 'latin reggaeton hit songs official audio', art: 'cobaltHalftone' },
  { id: 'country', name: 'Country', query: 'country hit songs official audio', art: 'libertyGuitar' },
  { id: 'reggae', name: 'Reggae', query: 'reggae dub songs official audio', art: 'snoopyListen' },
];

const MOODS: CategoryItem[] = [
  { id: 'chill', name: 'Chill', query: 'chill indie pop songs official audio', art: 'snoopyListen' },
  {
    id: 'workout',
    name: 'Workout',
    query: 'workout hip hop pop songs official audio',
    art: 'libertyGuitar',
    treatment: 'duotone-dark',
  },
  { id: 'party', name: 'Party', query: 'party dance pop songs official audio', art: 'cobaltHalftone' },
  { id: 'sad', name: 'Melancholy', query: 'emotional sad songs official audio', art: 'denimStars' },
  { id: 'happy', name: 'Feel Good', query: 'upbeat feel good pop songs official audio', art: 'ipodWheel' },
  {
    id: 'focus',
    name: 'Deep Focus',
    query: 'instrumental ambient focus music',
    art: 'bluesTrio',
    treatment: 'duotone-dark',
  },
  { id: 'sleep', name: 'Sleep', query: 'soft ambient sleep piano music', art: 'snoopyListen' },
  { id: 'romantic', name: 'Late Evening', query: 'romantic slow rnb songs official audio', art: 'midnightCollage' },
];

export function CategoriesPage() {
  const { currentVideo, playVideo } = usePlayer();
  const { addFavorite, removeFavorite, isFavorite } = useFavorites();
  const { playlists, addToPlaylist, createPlaylist } = usePlaylists();

  const [activeTab, setActiveTab] = useState<'genres' | 'moods'>('genres');
  const [filterText, setFilterText] = useState('');
  const [regionCode, setRegionCode] = useState('US');
  const [chartVideos, setChartVideos] = useState<YouTubeVideo[]>([]);
  const [chartLoading, setChartLoading] = useState(true);

  const [selectedCategory, setSelectedCategory] = useState<CategoryItem | null>(null);
  const [videos, setVideos] = useState<YouTubeVideo[]>([]);
  const [loading, setLoading] = useState(false);
  const [startingSoundscapeId, setStartingSoundscapeId] = useState<string | null>(null);
  const [selectedVideoForPlaylist, setSelectedVideoForPlaylist] = useState<YouTubeVideo | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const chartAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      chartAbortRef.current?.abort();
    };
  }, []);

  // Load Regional Charts
  useEffect(() => {
    chartAbortRef.current?.abort();
    const controller = new AbortController();
    chartAbortRef.current = controller;
    setChartLoading(true);

    void youtubeApi
      .getTrendingMusicVideos(14, regionCode, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setChartVideos(items);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setChartVideos([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setChartLoading(false);
        }
      });
  }, [regionCode]);

  const openCategory = async (category: CategoryItem) => {
    triggerHaptic('light');
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setSelectedCategory(category);
    setLoading(true);
    try {
      const results = await youtubeApi.searchMusicVideos(
        category.query,
        20,
        undefined,
        controller.signal
      );
      if (!controller.signal.aborted) {
        setVideos(results);
      }
    } catch (error) {
      if ((error as Error)?.name !== 'AbortError') {
        console.error('Error fetching explore category:', error);
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  const handleQuickPlaySoundscape = async (e: React.MouseEvent, item: CategoryItem) => {
    e.stopPropagation();
    triggerHaptic('medium');
    setStartingSoundscapeId(item.id);
    try {
      const results = await youtubeApi.searchMusicVideos(item.query, 16);
      if (results.length > 0) {
        playVideo(results[0], results);
      }
    } catch {
      // ignore
    } finally {
      setStartingSoundscapeId(null);
    }
  };

  const handlePlayAll = (tracks: YouTubeVideo[], shuffled = false) => {
    if (tracks.length === 0) return;
    triggerHaptic('medium');
    const queue = shuffled ? [...tracks].sort(() => Math.random() - 0.5) : tracks;
    playVideo(queue[0], queue);
  };

  const handleFavorite = async (video: YouTubeVideo) => {
    if (isFavorite(video.id)) {
      await removeFavorite(video.id);
    } else {
      await addFavorite(video);
    }
  };

  const normalizedFilter = filterText.trim().toLowerCase();
  const filteredSoundscapes = useMemo(
    () =>
      normalizedFilter
        ? SOUNDSCAPES.filter(
            (s) =>
              s.name.toLowerCase().includes(normalizedFilter) ||
              (s.subtitle || '').toLowerCase().includes(normalizedFilter)
          )
        : SOUNDSCAPES,
    [normalizedFilter]
  );

  const filteredCategories = useMemo(() => {
    const base = activeTab === 'genres' ? GENRES : MOODS;
    if (!normalizedFilter) return base;
    return base.filter((c) => c.name.toLowerCase().includes(normalizedFilter));
  }, [activeTab, normalizedFilter]);

  const dataSaver = isLightNetworkArtworkMode();

  return (
    <div className="app-page px-4 sm:px-6 pt-4 md:pt-7">
      <div className="max-w-7xl mx-auto space-y-7 sm:space-y-8 min-w-0">
        {selectedCategory ? (
          <>
            {/* Selected Category / Soundscape Hero */}
            <section className="relative overflow-hidden rounded-3xl min-h-[168px] flex items-end p-5 sm:p-7">
              {!dataSaver && (
                <OptimizedArtwork
                  art={selectedCategory.art}
                  treatment={selectedCategory.treatment || 'default'}
                  priority
                  className="absolute inset-0 w-full h-full opacity-45 pointer-events-none"
                />
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070b14] via-[#070b14]/75 to-[#070b14]/35" />

              <div className="relative z-[1] w-full flex flex-wrap items-end justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      abortControllerRef.current?.abort();
                      setSelectedCategory(null);
                      setVideos([]);
                    }}
                    aria-label="Back to Explore"
                    className="w-11 h-11 rounded-full bg-white/[0.10] hover:bg-white/[0.18] inline-flex items-center justify-center text-white transition-colors shrink-0"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <div className="min-w-0">
                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight truncate">
                      {selectedCategory.name}
                    </h1>
                    {selectedCategory.subtitle && (
                      <p className="text-xs sm:text-sm text-white/65 truncate mt-0.5">
                        {selectedCategory.subtitle}
                      </p>
                    )}
                  </div>
                </div>

                {videos.length > 0 && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handlePlayAll(videos, false)}
                      className="theme-primary-btn min-h-[42px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition-transform"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Play All</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePlayAll(videos, true)}
                      className="min-h-[42px] px-3.5 rounded-full bg-white/[0.10] hover:bg-white/[0.18] text-xs font-semibold text-white inline-flex items-center gap-1.5 active:scale-95 transition-all"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Shuffle</span>
                    </button>
                  </div>
                )}
              </div>
            </section>

            {loading ? (
              <VideoGridSkeleton count={8} />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-4">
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
          </>
        ) : (
          <>
            {/* Minimal Explore Header + Instant Filter / Search */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Explore
              </h1>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const q = filterText.trim();
                  if (!q) return;
                  void openCategory({
                    id: `custom-${q.toLowerCase()}`,
                    name: q,
                    query: `${q} music official audio`,
                    art: 'cobaltHalftone',
                  });
                }}
                className="relative w-full sm:w-80 flex items-center rounded-full bg-white/[0.07] border border-white/10 focus-within:border-[rgba(var(--theme-primary-rgb),0.55)] transition-colors"
              >
                <Search className="w-4 h-4 text-white/50 ml-3.5 shrink-0" />
                <input
                  type="search"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filter or search any vibe…"
                  aria-label="Filter genres, moods, or search"
                  className="flex-1 min-w-0 bg-transparent text-white placeholder-white/45 py-2.5 px-2.5 outline-none text-sm"
                />
                {filterText && (
                  <button
                    type="button"
                    onClick={() => setFilterText('')}
                    aria-label="Clear filter"
                    className="w-9 h-9 inline-flex items-center justify-center text-white/55 hover:text-white shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </form>
            </div>

            {/* Regional Charts / Discovery Pulse */}
            <section className="space-y-3.5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <TrendingUp className="w-4 h-4 shrink-0" style={{ color: 'var(--theme-primary)' }} />
                  <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
                    Charts
                  </h2>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide max-w-full pb-0.5">
                  {REGIONS.map((r) => {
                    const active = regionCode === r.code;
                    return (
                      <button
                        key={r.code}
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setRegionCode(r.code);
                        }}
                        className={`px-3 py-1.5 min-h-[34px] rounded-full text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                          active
                            ? 'theme-chip-active'
                            : 'bg-white/[0.06] text-white/65 hover:text-white hover:bg-white/[0.12]'
                        }`}
                      >
                        {r.label}
                      </button>
                    );
                  })}
                  {chartVideos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handlePlayAll(chartVideos, false)}
                      className="theme-primary-btn px-3.5 py-1.5 min-h-[34px] rounded-full text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 ml-1"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Play Chart</span>
                    </button>
                  )}
                </div>
              </div>

              {chartLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-16 rounded-2xl bg-white/[0.06] animate-pulse"
                    />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {chartVideos.slice(0, 9).map((track, idx) => {
                    const thumb =
                      track.thumbnails.medium ||
                      track.thumbnails.high ||
                      `/api/youtube?action=cover&id=${encodeURIComponent(track.id)}`;
                    const isActive = currentVideo?.id === track.id;

                    return (
                      <button
                        key={`chart-${track.id}`}
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          playVideo(track, chartVideos);
                        }}
                        className="group flex items-center gap-3 p-2 rounded-2xl bg-white/[0.04] hover:bg-white/[0.10] active:scale-[0.98] transition-all text-left min-w-0"
                        style={
                          isActive
                            ? {
                                backgroundColor: 'rgba(var(--theme-primary-rgb), 0.14)',
                                boxShadow: 'inset 0 0 0 1px rgba(var(--theme-primary-rgb), 0.35)',
                              }
                            : undefined
                        }
                      >
                        <span
                          className="w-6 text-center font-mono text-xs font-bold tabular-nums shrink-0"
                          style={{
                            color:
                              idx < 3 || isActive
                                ? 'var(--theme-primary)'
                                : 'rgba(255, 255, 255, 0.45)',
                          }}
                        >
                          {idx + 1}
                        </span>
                        <img
                          src={thumb}
                          alt={track.title}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-xl object-cover shrink-0 bg-white/10"
                        />
                        <div className="min-w-0 flex-1">
                          <p
                            className="text-sm font-semibold truncate"
                            style={{ color: isActive ? 'var(--theme-primary)' : '#ffffff' }}
                          >
                            {track.title}
                          </p>
                          <p className="text-xs text-white/55 truncate mt-0.5">
                            {track.channelTitle}
                          </p>
                        </div>
                        <Play className="w-4 h-4 text-white/40 group-hover:text-white transition-colors shrink-0 mr-1" />
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Curated Soundscapes / Mood Radios */}
            {filteredSoundscapes.length > 0 && (
              <section className="space-y-3.5 min-w-0">
                <div className="flex items-center gap-2">
                  <Radio className="w-4 h-4 shrink-0" style={{ color: 'var(--theme-primary)' }} />
                  <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
                    Soundscapes
                  </h2>
                </div>

                <div className="flex gap-3.5 overflow-x-auto pb-1 snap-x snap-mandatory scrollbar-hide">
                  {filteredSoundscapes.map((mix) => {
                    const isStarting = startingSoundscapeId === mix.id;
                    return (
                      <div
                        key={mix.id}
                        onClick={() => void openCategory(mix)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            void openCategory(mix);
                          }
                        }}
                        className="group relative w-[72vw] min-w-[230px] max-w-[285px] sm:w-[270px] aspect-[16/10] rounded-2xl overflow-hidden snap-start shrink-0 cursor-pointer select-none"
                      >
                        <OptimizedArtwork
                          art={mix.art}
                          treatment={mix.treatment || 'default'}
                          className="absolute inset-0 w-full h-full"
                          imgClassName="transition-transform duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/30 to-black/10" />

                        <div className="relative z-[1] h-full flex items-end justify-between gap-2 p-4">
                          <div className="min-w-0">
                            <h3 className="font-display text-base font-bold text-white truncate">
                              {mix.name}
                            </h3>
                            {mix.subtitle && (
                              <p className="text-xs text-white/70 truncate mt-0.5">
                                {mix.subtitle}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={(e) => void handleQuickPlaySoundscape(e, mix)}
                            aria-label={`Play ${mix.name}`}
                            className="theme-primary-btn w-10 h-10 rounded-full inline-flex items-center justify-center shrink-0 shadow-lg active:scale-90 transition-transform"
                          >
                            {isStarting ? (
                              <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                            ) : (
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Genres & Moods Visual Grid */}
            <section className="space-y-4 min-w-0">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Flame className="w-4 h-4 shrink-0" style={{ color: 'var(--theme-primary)' }} />
                  <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
                    Browse
                  </h2>
                </div>

                <div className="inline-flex items-center gap-1 p-1 rounded-full bg-white/[0.06]">
                  {(['genres', 'moods'] as const).map((tab) => {
                    const active = activeTab === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setActiveTab(tab);
                        }}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize transition-all whitespace-nowrap ${
                          active ? 'theme-chip-active' : 'text-white/65 hover:text-white'
                        }`}
                      >
                        {tab}
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredCategories.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-sm text-white/60">No matching categories.</p>
                  {filterText.trim() && (
                    <button
                      type="button"
                      onClick={() =>
                        void openCategory({
                          id: `search-${filterText.trim()}`,
                          name: filterText.trim(),
                          query: `${filterText.trim()} music official audio`,
                          art: 'cobaltHalftone',
                        })
                      }
                      className="theme-primary-btn px-4 py-2 rounded-full text-xs font-bold"
                    >
                      Search “{filterText.trim()}”
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-3.5">
                  {filteredCategories.map((category) => (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() => void openCategory(category)}
                      className="group relative overflow-hidden rounded-2xl aspect-[4/3] flex items-end p-3.5 text-left active:scale-[0.97] transition-transform"
                    >
                      {!dataSaver && (
                        <OptimizedArtwork
                          art={category.art}
                          treatment={category.treatment || 'default'}
                          className="absolute inset-0 w-full h-full"
                          imgClassName="transition-transform duration-500 group-hover:scale-105"
                        />
                      )}
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/88 via-black/30 to-black/15" />
                      <span className="relative z-[1] font-display text-sm sm:text-base font-bold text-white tracking-tight truncate w-full">
                        {category.name}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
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
