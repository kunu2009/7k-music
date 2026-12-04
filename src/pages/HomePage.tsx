import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { VideoCard } from '@/components/VideoCard';
import { EmptyState, VideoGridSkeleton } from '@/components/common';
import { TasteProfile, WrappedReport, YouTubeVideo } from '@/types';
import { youtubeApi } from '@/utils/youtube';
import { usePlayer } from '@/context/PlayerContext';
import { useFavorites, usePlaylists, useRecentlyPlayed } from '@/hooks/useStorage';
import { PlaylistPickerModal } from '@/components/PlaylistPickerModal';
import { TasteOnboarding } from '@/components/TasteOnboarding';
import { WrappedModal } from '@/components/WrappedModal';
import {
  buildPersonalizedHomePlan,
  getTasteProfile,
  isDataSaverEnabled,
  isTrackHidden,
  rankAndFilterTracks,
  recordTrackSignal,
  resetHiddenTracks,
} from '@/utils/personalization';
import { getUnlockedPeriodWrapped, markWrappedPeriodViewed } from '@/utils/wrappedStats';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Compass,
  Flame,
  Music2,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { OptimizedArtwork } from '@/components/OptimizedArtwork';
import { isLightNetworkArtworkMode } from '@/utils/artwork';
import { triggerHaptic } from '@/utils/feedback';

const HOME_CACHE_KEY = 'home-page-cache-v4';
const SEARCH_CACHE_PREFIX = 'search-cache-v3:';
const QUICK_TOPICS = ['Lo-fi', 'Pop Hits', 'Hip-Hop', 'Indie', 'Electronic', 'Acoustic'];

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

interface HomeSection {
  id: string;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  videos: YouTubeVideo[];
}

interface HomeStoredCache {
  trending?: YouTubeVideo[];
  latest?: YouTubeVideo[];
  becausePlayed?: YouTubeVideo[];
  recommended?: YouTubeVideo[];
  artistMix?: YouTubeVideo[];
  artistMixLabel?: string;
  cachedAt?: number;
}

function dedupeVideos(videos: YouTubeVideo[]) {
  const seen = new Set<string>();
  return videos.filter((video) => {
    if (seen.has(video.id)) return false;
    seen.add(video.id);
    return true;
  });
}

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
  const shorter =
    withoutNoise.length > 2 ? withoutNoise.slice(0, withoutNoise.length - 1) : withoutNoise;

  return [
    ...new Set(
      [query.trim(), clean, withoutNoise.join(' '), shorter.join(' ')]
        .map((v) => v.trim())
        .filter(Boolean)
    ),
  ];
}

function readInitialHomeCache(): HomeStoredCache | null {
  try {
    const raw = localStorage.getItem(HOME_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HomeStoredCache;
    if (
      (Array.isArray(parsed.trending) && parsed.trending.length > 0) ||
      (Array.isArray(parsed.recommended) && parsed.recommended.length > 0)
    ) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function HorizontalVideoRail({
  section,
  loading,
  showAll,
  onToggleShowAll,
  onPlay,
  onFavorite,
  isFavorite,
  onAddToPlaylist,
  onNotInterested,
}: {
  section: HomeSection;
  loading: boolean;
  showAll?: boolean;
  onToggleShowAll?: () => void;
  onPlay: (video: YouTubeVideo, queue: YouTubeVideo[]) => void;
  onFavorite: (video: YouTubeVideo) => void;
  isFavorite: (videoId: string) => boolean;
  onAddToPlaylist: (video: YouTubeVideo) => void;
  onNotInterested?: (video: YouTubeVideo) => void;
}) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const scrollByAmount = (direction: 'left' | 'right') => {
    const node = scrollContainerRef.current;
    if (!node) return;
    triggerHaptic('light');
    node.scrollBy({ left: direction === 'left' ? -520 : 520, behavior: 'smooth' });
  };

  if (!loading && section.videos.length === 0) {
    return null;
  }

  return (
    <section className="mb-8 sm:mb-10 min-w-0">
      <div className="flex items-end justify-between gap-3 mb-3.5 min-w-0">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-white text-lg sm:text-xl font-bold tracking-tight flex items-center gap-2 min-w-0">
            <span className="shrink-0" style={{ color: 'var(--theme-primary)' }}>
              {section.icon}
            </span>
            <span className="truncate">{section.title}</span>
          </h2>
          {section.subtitle && (
            <p className="text-white/50 text-xs mt-0.5 truncate">{section.subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onToggleShowAll && section.videos.length > 0 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onToggleShowAll();
              }}
              className="px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-medium text-white/65 hover:text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap"
            >
              {showAll ? 'Less' : 'See all'}
            </button>
          )}
          {!showAll && section.videos.length > 0 && (
            <div className="hidden sm:flex items-center gap-1">
              <button
                type="button"
                aria-label={`Scroll ${section.title} left`}
                onClick={() => scrollByAmount('left')}
                className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white/75 hover:text-white transition-colors inline-flex items-center justify-center"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label={`Scroll ${section.title} right`}
                onClick={() => scrollByAmount('right')}
                className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white/75 hover:text-white transition-colors inline-flex items-center justify-center"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {loading && section.videos.length === 0 ? (
        <div className="flex gap-3.5 overflow-x-hidden">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="w-[46vw] min-w-[162px] max-w-[216px] sm:w-[216px] shrink-0 animate-pulse space-y-2.5"
            >
              <div className="aspect-square rounded-2xl bg-white/[0.07]" />
              <div className="h-3.5 bg-white/[0.07] rounded w-5/6" />
              <div className="h-3 bg-white/[0.05] rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : showAll ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-4">
          {section.videos.map((video) => (
            <VideoCard
              key={`${section.id}-${video.id}`}
              video={video}
              onPlay={() => onPlay(video, section.videos)}
              onFavorite={onFavorite}
              isFavorite={isFavorite(video.id)}
              onAddToPlaylist={onAddToPlaylist}
              onNotInterested={onNotInterested}
            />
          ))}
        </div>
      ) : (
        <div
          ref={scrollContainerRef}
          className="flex gap-3.5 sm:gap-4 overflow-x-auto pb-1 snap-x snap-mandatory scrollbar-hide"
        >
          {section.videos.map((video) => (
            <div
              key={`${section.id}-${video.id}`}
              className="w-[46vw] min-w-[162px] max-w-[216px] sm:w-[216px] snap-start shrink-0"
            >
              <VideoCard
                video={video}
                onPlay={() => onPlay(video, section.videos)}
                onFavorite={onFavorite}
                isFavorite={isFavorite(video.id)}
                onAddToPlaylist={onAddToPlaylist}
                onNotInterested={onNotInterested}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export const HomePage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCacheRef = useRef<HomeStoredCache | null>(readInitialHomeCache());
  const initialTaste = useMemo(() => getTasteProfile(), []);

  const [tasteProfile, setTasteProfile] = useState<TasteProfile>(initialTaste);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(
    !initialTaste.hasCompletedOnboarding
  );

  // Home feed state
  const [trendingVideos, setTrendingVideos] = useState<YouTubeVideo[]>(() =>
    (initialCacheRef.current?.trending || []).filter((v) => !isTrackHidden(v, initialTaste))
  );
  const [latestVideos, setLatestVideos] = useState<YouTubeVideo[]>(() =>
    (initialCacheRef.current?.latest || []).filter((v) => !isTrackHidden(v, initialTaste))
  );
  const [becausePlayedVideos, setBecausePlayedVideos] = useState<YouTubeVideo[]>(() =>
    (initialCacheRef.current?.becausePlayed || []).filter((v) => !isTrackHidden(v, initialTaste))
  );
  const [recommendedVideos, setRecommendedVideos] = useState<YouTubeVideo[]>(() =>
    (initialCacheRef.current?.recommended || []).filter((v) => !isTrackHidden(v, initialTaste))
  );
  const [artistMixVideos, setArtistMixVideos] = useState<YouTubeVideo[]>(() =>
    (initialCacheRef.current?.artistMix || []).filter((v) => !isTrackHidden(v, initialTaste))
  );
  const [artistMixLabel, setArtistMixLabel] = useState<string>(
    initialCacheRef.current?.artistMixLabel || ''
  );

  const [recommendationLabel, setRecommendationLabel] = useState<string>('');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const [selectedVideoForPlaylist, setSelectedVideoForPlaylist] = useState<YouTubeVideo | null>(null);
  const [loading, setLoading] = useState<boolean>(!initialCacheRef.current);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Integrated live search + instant top suggestions
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') || '');
  const [searchFocused, setSearchFocused] = useState(false);
  const [remoteSuggestions, setRemoteSuggestions] = useState<YouTubeVideo[]>([]);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [activeSearchQuery, setActiveSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<YouTubeVideo[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Pull to refresh
  const [pullDistance, setPullDistance] = useState(0);
  const pullStartYRef = useRef<number | null>(null);

  // Wrapped reveal
  const [unlockedWrapped, setUnlockedWrapped] = useState<{
    report: WrappedReport;
    alreadyViewed: boolean;
  } | null>(() => getUnlockedPeriodWrapped());
  const [activeWrappedModal, setActiveWrappedModal] = useState<WrappedReport | null>(null);

  const { currentVideo, isPlaying, playVideo } = usePlayer();
  const { favorites, loading: favoritesLoading, addFavorite, removeFavorite, isFavorite } =
    useFavorites();
  const { recentlyPlayed, loading: recentLoading } = useRecentlyPlayed();
  const { playlists, addToPlaylist, createPlaylist } = usePlaylists();

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchWrapperRef = useRef<HTMLDivElement | null>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastPersonalizedKeyRef = useRef<string>('');
  const loadHomeSectionsRef = useRef<
    (options?: {
      nextProfile?: TasteProfile;
      refreshRecommendedOnly?: boolean;
      forceSpinner?: boolean;
    }) => Promise<void>
  >(async () => {});

  // Quick-resume tiles from recent + favorites
  const quickResumeTracks = useMemo(() => {
    const merged = dedupeVideos([...recentlyPlayed, ...favorites]);
    return merged.slice(0, 6);
  }, [recentlyPlayed, favorites]);

  // Instant local suggestions while typing
  const localSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [] as YouTubeVideo[];
    const pool = dedupeVideos([
      ...favorites,
      ...recentlyPlayed,
      ...recommendedVideos,
      ...trendingVideos,
    ]);
    return pool
      .filter(
        (v) =>
          v.title.toLowerCase().includes(q) || v.channelTitle.toLowerCase().includes(q)
      )
      .slice(0, 3);
  }, [searchQuery, favorites, recentlyPlayed, recommendedVideos, trendingVideos]);

  const topSuggestions = useMemo(() => {
    return dedupeVideos([...localSuggestions, ...remoteSuggestions]).slice(0, 5);
  }, [localSuggestions, remoteSuggestions]);

  const showSuggestionsDropdown =
    searchFocused &&
    searchQuery.trim().length >= 2 &&
    !activeSearchQuery &&
    (suggestLoading || topSuggestions.length > 0);

  // Listen to desktop nav Search button & URL ?focus=search
  useEffect(() => {
    const focusSearchBar = () => {
      window.setTimeout(() => {
        searchInputRef.current?.focus();
        setSearchFocused(true);
      }, 60);
    };

    if (searchParams.get('focus') === 'search') {
      focusSearchBar();
      const next = new URLSearchParams(searchParams);
      next.delete('focus');
      setSearchParams(next, { replace: true });
    }

    window.addEventListener('7k-focus-home-search', focusSearchBar);
    return () => window.removeEventListener('7k-focus-home-search', focusSearchBar);
  }, [searchParams, setSearchParams]);

  // Close suggestions dropdown on outside click
  useEffect(() => {
    const handleOutside = (e: PointerEvent) => {
      if (!searchWrapperRef.current?.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, []);

  // Debounced live top-result suggestions while typing
  useEffect(() => {
    const clean = searchQuery.trim();
    if (clean.length < 2 || activeSearchQuery === clean) {
      suggestAbortRef.current?.abort();
      setRemoteSuggestions([]);
      setSuggestLoading(false);
      return;
    }

    setSuggestLoading(true);
    const timer = window.setTimeout(async () => {
      suggestAbortRef.current?.abort();
      const controller = new AbortController();
      suggestAbortRef.current = controller;

      try {
        const hits = await youtubeApi.searchMusicVideos(clean, 5, undefined, controller.signal);
        if (!controller.signal.aborted) {
          setRemoteSuggestions(hits.slice(0, 5));
        }
      } catch {
        // Silent fail on live suggestions
      } finally {
        if (!controller.signal.aborted) {
          setSuggestLoading(false);
        }
      }
    }, 260);

    return () => {
      window.clearTimeout(timer);
    };
  }, [searchQuery, activeSearchQuery]);

  const executeFullSearch = async (query: string) => {
    const clean = query.trim();
    if (!clean) return;

    triggerHaptic('light');
    setSearchFocused(false);
    setSearchQuery(clean);
    setActiveSearchQuery(clean);
    setSearchLoading(true);
    setSearchError(null);

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    const normalizedQuery = clean.toLowerCase();

    try {
      const variants = buildFallbackQueries(clean);
      let combined: YouTubeVideo[] = [];

      for (let i = 0; i < variants.length; i += 1) {
        if (controller.signal.aborted) return;
        const results = await youtubeApi.searchMusicVideos(
          variants[i],
          i === 0 ? 20 : 12,
          undefined,
          controller.signal
        );
        combined = dedupeVideos([...combined, ...results]);
        if (combined.length >= 16 || (i === 0 && combined.length >= 8)) {
          break;
        }
      }

      if (controller.signal.aborted) return;
      const finalResults = combined.slice(0, 20);
      setSearchResults(finalResults);
      try {
        localStorage.setItem(
          `${SEARCH_CACHE_PREFIX}${normalizedQuery}`,
          JSON.stringify({ results: finalResults, cachedAt: Date.now() })
        );
      } catch {
        // ignore
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      try {
        const cached = localStorage.getItem(`${SEARCH_CACHE_PREFIX}${normalizedQuery}`);
        if (cached) {
          const parsed = JSON.parse(cached) as { results: YouTubeVideo[] };
          if (Array.isArray(parsed.results) && parsed.results.length > 0) {
            setSearchResults(parsed.results);
            setSearchError('Showing cached results');
            return;
          }
        }
      } catch {
        // ignore
      }
      setSearchResults([]);
      setSearchError('Search failed. Check your connection and try again.');
    } finally {
      if (!controller.signal.aborted) {
        setSearchLoading(false);
      }
    }
  };

  const clearSearch = () => {
    triggerHaptic('light');
    suggestAbortRef.current?.abort();
    searchAbortRef.current?.abort();
    setSearchQuery('');
    setActiveSearchQuery('');
    setSearchResults([]);
    setRemoteSuggestions([]);
    setSearchError(null);
    setSearchFocused(false);
  };

  const sections = useMemo<HomeSection[]>(() => {
    const list: HomeSection[] = [
      {
        id: 'for-you',
        title: 'For You',
        subtitle: recommendationLabel || undefined,
        icon: <Sparkles className="w-4 h-4" />,
        videos: recommendedVideos,
      },
    ];

    if (artistMixVideos.length > 0 && artistMixLabel) {
      list.push({
        id: 'artist-mix',
        title: `Inspired by ${artistMixLabel}`,
        icon: <UserCheck className="w-4 h-4" />,
        videos: artistMixVideos,
      });
    }

    if (becausePlayedVideos.length > 0) {
      list.push({
        id: 'because-played',
        title: 'Because You Played',
        icon: <Music2 className="w-4 h-4" />,
        videos: becausePlayedVideos,
      });
    }

    list.push(
      {
        id: 'trending',
        title: 'Trending',
        icon: <Flame className="w-4 h-4" />,
        videos: trendingVideos,
      },
      {
        id: 'latest',
        title: 'New Releases',
        icon: <Compass className="w-4 h-4" />,
        videos: latestVideos,
      }
    );

    return list;
  }, [
    artistMixLabel,
    artistMixVideos,
    becausePlayedVideos,
    latestVideos,
    recommendationLabel,
    recommendedVideos,
    trendingVideos,
  ]);

  useEffect(() => {
    const hasFreshCache =
      initialCacheRef.current?.cachedAt &&
      Date.now() - initialCacheRef.current.cachedAt < 1000 * 60 * 5;

    if (!hasFreshCache) {
      void loadHomeSectionsRef.current({ forceSpinner: !initialCacheRef.current });
    }

    const onTasteSync = () => {
      const latestProfile = getTasteProfile();
      setTasteProfile(latestProfile);
      if (latestProfile.hasCompletedOnboarding) {
        setShowOnboarding(false);
      }
      setUnlockedWrapped(getUnlockedPeriodWrapped());
      void loadHomeSectionsRef.current({
        refreshRecommendedOnly: true,
        nextProfile: latestProfile,
      });
    };

    window.addEventListener('7k-taste-updated', onTasteSync);
    return () => {
      abortControllerRef.current?.abort();
      suggestAbortRef.current?.abort();
      searchAbortRef.current?.abort();
      window.removeEventListener('7k-taste-updated', onTasteSync);
    };
  }, []);

  useEffect(() => {
    if (!error) return;
    const onReconnect = () => {
      void loadHomeSectionsRef.current({ forceSpinner: true });
    };
    window.addEventListener('online', onReconnect);
    return () => window.removeEventListener('online', onReconnect);
  }, [error]);

  useEffect(() => {
    if (favoritesLoading || recentLoading) return;
    if (favorites.length === 0 && recentlyPlayed.length === 0) return;

    const fingerprint = [
      favorites.slice(0, 4).map((v) => v.id).join(','),
      recentlyPlayed.slice(0, 4).map((v) => v.id).join(','),
    ].join('|');

    if (fingerprint === lastPersonalizedKeyRef.current) return;
    lastPersonalizedKeyRef.current = fingerprint;

    void loadHomeSectionsRef.current({ refreshRecommendedOnly: true });
  }, [favorites, favoritesLoading, recentlyPlayed, recentLoading]);

  const buildBecausePlayedVideos = async (batchSize: number) => {
    const seedVideos = dedupeVideos([
      ...recentlyPlayed.slice(0, 2),
      ...favorites.slice(0, 1),
    ]).slice(0, 2);
    if (seedVideos.length === 0) return [] as YouTubeVideo[];

    const related = await Promise.all(
      seedVideos.map((video) =>
        youtubeApi.getRelatedVideos(video.id, Math.min(8, batchSize)).catch(() => [])
      )
    );
    const seedIds = new Set(seedVideos.map((video) => video.id));
    return dedupeVideos(related.flat())
      .filter((video) => !seedIds.has(video.id))
      .slice(0, batchSize);
  };

  const loadHomeSections = async (options?: {
    nextProfile?: TasteProfile;
    refreshRecommendedOnly?: boolean;
    forceSpinner?: boolean;
  }) => {
    const activeProfile = options?.nextProfile || tasteProfile;
    const refreshRecommendedOnly = !!options?.refreshRecommendedOnly;
    const dataSaver = isDataSaverEnabled();
    const batchSize = dataSaver ? 8 : 12;

    const plan = buildPersonalizedHomePlan(activeProfile, favorites, recentlyPlayed);
    const recentIds = new Set(recentlyPlayed.slice(0, 10).map((v) => v.id));

    const hasExistingContent =
      trendingVideos.length > 0 || recommendedVideos.length > 0 || latestVideos.length > 0;

    if (!refreshRecommendedOnly) {
      abortControllerRef.current?.abort();
    }
    const controller = new AbortController();
    if (!refreshRecommendedOnly) {
      abortControllerRef.current = controller;
    }

    try {
      if (options?.forceSpinner || !hasExistingContent) {
        setLoading(true);
      }
      if (!refreshRecommendedOnly) {
        setRefreshing(true);
      }
      setError(null);
      setRecommendationLabel(plan.explainability);

      if (refreshRecommendedOnly) {
        const [recommended, artistMix, becausePlayed] = await Promise.all([
          youtubeApi.searchMusicVideos(plan.recommendedQuery, batchSize),
          plan.spotlightArtistQuery && !dataSaver
            ? youtubeApi.searchMusicVideos(plan.spotlightArtistQuery, batchSize).catch(() => [])
            : Promise.resolve([]),
          dataSaver ? Promise.resolve([]) : buildBecausePlayedVideos(batchSize),
        ]);

        const rankedRec = rankAndFilterTracks(recommended, activeProfile, recentIds).slice(
          0,
          batchSize
        );
        const rankedArtistMix = rankAndFilterTracks(artistMix, activeProfile, recentIds).slice(
          0,
          batchSize
        );
        const rankedBecause = rankAndFilterTracks(becausePlayed, activeProfile, recentIds).slice(
          0,
          batchSize
        );

        if (rankedRec.length > 0) setRecommendedVideos(rankedRec);
        if (rankedArtistMix.length > 0 && plan.spotlightArtist) {
          setArtistMixVideos(rankedArtistMix);
          setArtistMixLabel(plan.spotlightArtist);
        }
        if (rankedBecause.length > 0) setBecausePlayedVideos(rankedBecause);
        return;
      }

      const [feed, artistMix, becausePlayed] = await Promise.all([
        youtubeApi.getHomeFeed(plan.recommendedQuery, batchSize, controller.signal),
        plan.spotlightArtistQuery && !dataSaver
          ? youtubeApi
              .searchMusicVideos(
                plan.spotlightArtistQuery,
                batchSize,
                undefined,
                controller.signal
              )
              .catch(() => [])
          : Promise.resolve([]),
        buildBecausePlayedVideos(batchSize),
      ]);

      if (controller.signal.aborted) return;

      const rankedRec = rankAndFilterTracks(
        feed.recommended || [],
        activeProfile,
        recentIds
      ).slice(0, batchSize);
      const rankedTrending = (feed.trending || []).filter((v) => !isTrackHidden(v, activeProfile));
      const rankedLatest = (feed.latest || []).filter((v) => !isTrackHidden(v, activeProfile));
      const rankedBecause = rankAndFilterTracks(becausePlayed, activeProfile, recentIds).slice(
        0,
        batchSize
      );
      const rankedArtist = rankAndFilterTracks(artistMix, activeProfile, recentIds).slice(
        0,
        batchSize
      );

      setTrendingVideos(rankedTrending);
      setLatestVideos(rankedLatest);
      setBecausePlayedVideos(rankedBecause);
      setRecommendedVideos(rankedRec);

      if (rankedArtist.length > 0 && plan.spotlightArtist) {
        setArtistMixVideos(rankedArtist);
        setArtistMixLabel(plan.spotlightArtist);
      }

      if (rankedTrending.length > 0 || rankedRec.length > 0) {
        localStorage.setItem(
          HOME_CACHE_KEY,
          JSON.stringify({
            trending: rankedTrending,
            latest: rankedLatest,
            becausePlayed: rankedBecause,
            recommended: rankedRec,
            artistMix: rankedArtist,
            artistMixLabel: plan.spotlightArtist || '',
            cachedAt: Date.now(),
          })
        );
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      console.error('Error loading home feed:', err);
      if (!hasExistingContent) {
        setError('Unable to load music right now. Check your connection and try again.');
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  loadHomeSectionsRef.current = loadHomeSections;

  const handlePlay = (video: YouTubeVideo, queue: YouTubeVideo[]) => {
    playVideo(video, queue);
  };

  const handleFavorite = async (video: YouTubeVideo) => {
    if (isFavorite(video.id)) {
      await removeFavorite(video.id);
    } else {
      await addFavorite(video);
    }
  };

  const handleNotInterested = (video: YouTubeVideo) => {
    const nextProfile = recordTrackSignal(video, 'not_interested');
    setTasteProfile(nextProfile);
    setTrendingVideos((prev) => prev.filter((item) => !isTrackHidden(item, nextProfile)));
    setLatestVideos((prev) => prev.filter((item) => !isTrackHidden(item, nextProfile)));
    setBecausePlayedVideos((prev) => prev.filter((item) => !isTrackHidden(item, nextProfile)));
    setRecommendedVideos((prev) => prev.filter((item) => !isTrackHidden(item, nextProfile)));
    setArtistMixVideos((prev) => prev.filter((item) => !isTrackHidden(item, nextProfile)));
  };

  const handleResetNotInterested = () => {
    triggerHaptic('light');
    const nextProfile = resetHiddenTracks();
    setTasteProfile(nextProfile);
    void loadHomeSections({ nextProfile, forceSpinner: true });
  };

  const handleOpenWrapped = () => {
    if (!unlockedWrapped) return;
    triggerHaptic('light');
    setActiveWrappedModal(unlockedWrapped.report);
    markWrappedPeriodViewed(unlockedWrapped.report.periodKey);
    setUnlockedWrapped((prev) => (prev ? { ...prev, alreadyViewed: true } : null));
  };

  // Mobile pull-to-refresh handlers
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (window.scrollY <= 4 && !activeSearchQuery) {
      pullStartYRef.current = e.touches[0]?.clientY ?? null;
    } else {
      pullStartYRef.current = null;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (pullStartYRef.current === null || refreshing) return;
    const currentY = e.touches[0]?.clientY ?? pullStartYRef.current;
    const delta = currentY - pullStartYRef.current;
    if (delta > 0 && window.scrollY <= 4) {
      setPullDistance(Math.min(72, delta * 0.45));
    } else {
      setPullDistance(0);
    }
  };

  const handleTouchEnd = () => {
    if (pullDistance >= 52 && !refreshing) {
      triggerHaptic('medium');
      void loadHomeSections({ forceSpinner: false });
    }
    pullStartYRef.current = null;
    setPullDistance(0);
  };

  const heroQueue = useMemo(() => {
    if (recommendedVideos.length > 0) return recommendedVideos;
    if (artistMixVideos.length > 0) return artistMixVideos;
    return trendingVideos;
  }, [recommendedVideos, artistMixVideos, trendingVideos]);

  const dataSaverActive = isLightNetworkArtworkMode();

  const handlePlayHeroMix = () => {
    triggerHaptic('medium');
    if (heroQueue.length > 0) {
      playVideo(heroQueue[0], heroQueue);
    } else {
      setShowOnboarding(true);
    }
  };

  const heroArtistSummary =
    tasteProfile.seedArtists.length > 0
      ? tasteProfile.seedArtists
          .slice(0, 3)
          .map((artist) => artist.name)
          .join(' · ')
      : 'Curated Soundwaves';

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="app-page px-4 sm:px-6 pt-4 md:pt-7"
    >
      <div className="max-w-7xl mx-auto min-w-0">
        {/* Pull-to-refresh feedback strip */}
        {pullDistance > 8 && (
          <div
            className="flex items-center justify-center overflow-hidden transition-all"
            style={{ height: `${Math.round(pullDistance)}px` }}
          >
            <RefreshCw
              className={`w-4 h-4 ${pullDistance >= 52 ? 'animate-spin' : ''}`}
              style={{ color: 'var(--theme-primary)' }}
            />
          </div>
        )}

        {/* Minimal Header */}
        <div className="flex items-center justify-between gap-3 mb-4 sm:mb-5">
          <div className="flex items-center gap-2.5 min-w-0">
            {activeSearchQuery && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Back to Home"
                className="w-10 h-10 -ml-1.5 rounded-full hover:bg-white/[0.08] inline-flex items-center justify-center text-white/80 hover:text-white transition-colors shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight truncate">
              {activeSearchQuery ? 'Results' : 'Home'}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {tasteProfile.notInterestedIds.length > 0 && !activeSearchQuery && (
              <button
                type="button"
                onClick={handleResetNotInterested}
                className="px-3 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-white/75 hover:text-white transition-colors whitespace-nowrap"
              >
                Reset
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setShowOnboarding(true);
              }}
              aria-label="Refine taste"
              title="Tune Taste"
              className="h-10 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] inline-flex items-center gap-1.5 text-xs font-medium text-white/85 hover:text-white transition-all active:scale-95"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" style={{ color: 'var(--theme-primary)' }} />
              <span className="hidden sm:inline">Taste</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                void loadHomeSections({ forceSpinner: false });
              }}
              aria-label="Refresh feed"
              title="Refresh"
              className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] inline-flex items-center justify-center text-white/85 hover:text-white transition-all active:scale-95"
            >
              <RefreshCw
                className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`}
                style={{ color: refreshing ? 'var(--theme-primary)' : undefined }}
              />
            </button>
          </div>
        </div>

        {/* Integrated Search with Instant Top Suggestions */}
        <div ref={searchWrapperRef} className="relative mb-6 sm:mb-7 z-20">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (searchQuery.trim()) {
                void executeFullSearch(searchQuery);
              }
            }}
            onClick={(e) => {
              if ((e.target as HTMLElement)?.closest('button')) return;
              searchInputRef.current?.focus();
            }}
            className="flex items-center rounded-2xl bg-white/[0.07] backdrop-blur-xl border transition-all duration-300"
            style={{
              borderColor: searchFocused
                ? 'rgba(var(--theme-primary-rgb), 0.58)'
                : 'rgba(255, 255, 255, 0.11)',
              boxShadow: searchFocused
                ? '0 0 0 3px rgba(var(--theme-primary-rgb), 0.16), 0 12px 32px rgba(0, 0, 0, 0.35)'
                : '0 6px 20px rgba(0, 0, 0, 0.22)',
            }}
          >
            <div className="pl-3.5 pr-2.5 shrink-0">
              <Search
                className="w-4 h-4 sm:w-[18px] sm:h-[18px] transition-colors"
                style={{
                  color: searchFocused ? 'var(--theme-primary)' : 'rgba(255, 255, 255, 0.55)',
                }}
              />
            </div>

            <input
              ref={searchInputRef}
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                if (!val.trim() && activeSearchQuery) {
                  setActiveSearchQuery('');
                  setSearchResults([]);
                  setSearchError(null);
                }
              }}
              onFocus={() => setSearchFocused(true)}
              placeholder="Search songs, artists, or moods…"
              aria-label="Search music"
              className="flex-1 min-w-0 bg-transparent text-white placeholder-white/45 py-3 pr-2 outline-none text-base sm:text-sm"
            />

            {(searchQuery || activeSearchQuery) && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Clear search"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-white/60 hover:text-white transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </form>

          {/* Quick search topic chips when input is focused and empty */}
          {searchFocused && !searchQuery.trim() && !activeSearchQuery && (
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pt-2.5">
              {QUICK_TOPICS.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    void executeFullSearch(`${topic} music`);
                  }}
                  className="px-3 py-1.5 min-h-[34px] rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-xs font-medium text-white/80 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  {topic}
                </button>
              ))}
            </div>
          )}

          {/* Minimal Floating Top Results Suggestions */}
          {showSuggestionsDropdown && (
            <div
              className="absolute left-0 right-0 top-[calc(100%+8px)] rounded-2xl border backdrop-blur-2xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.65)] z-30"
              style={{
                backgroundColor: 'rgba(10, 14, 24, 0.94)',
                borderColor: 'rgba(var(--theme-primary-rgb), 0.28)',
              }}
            >
              {suggestLoading && topSuggestions.length === 0 ? (
                <div className="p-3 space-y-2.5">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div key={idx} className="flex items-center gap-3 animate-pulse">
                      <div className="w-11 h-11 rounded-lg bg-white/10 shrink-0" />
                      <div className="flex-1 space-y-1.5">
                        <div className="h-3.5 w-2/3 bg-white/10 rounded" />
                        <div className="h-3 w-1/3 bg-white/[0.07] rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {topSuggestions.map((track) => {
                    const thumb =
                      track.thumbnails.medium ||
                      track.thumbnails.high ||
                      `/api/youtube?action=cover&id=${encodeURIComponent(track.id)}`;
                    const isActive = currentVideo?.id === track.id;

                    return (
                      <button
                        key={track.id}
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          triggerHaptic('medium');
                          setSearchFocused(false);
                          playVideo(track, topSuggestions);
                        }}
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[58px] text-left hover:bg-white/[0.08] active:bg-white/[0.12] transition-colors"
                      >
                        <img
                          src={thumb}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-lg object-cover bg-white/10 shrink-0"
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
                            {track.duration ? ` · ${track.duration}` : ''}
                          </p>
                        </div>
                        <Play className="w-4 h-4 text-white/55 shrink-0" />
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      void executeFullSearch(searchQuery);
                    }}
                    className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold hover:bg-white/[0.08] transition-colors"
                    style={{ color: 'var(--theme-primary)' }}
                  >
                    <span className="truncate">See all results for “{searchQuery.trim()}”</span>
                    <ChevronRight className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Inline Search Results View vs Minimalist Home Feed */}
        {activeSearchQuery ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-white/55 tabular-nums truncate">
                {searchLoading
                  ? `Searching “${activeSearchQuery}”…`
                  : `${searchResults.length} results for “${activeSearchQuery}”${
                      searchError ? ` · ${searchError}` : ''
                    }`}
              </p>
              <button
                type="button"
                onClick={clearSearch}
                className="text-xs font-medium text-white/65 hover:text-white shrink-0"
              >
                Clear
              </button>
            </div>

            {searchLoading ? (
              <VideoGridSkeleton count={8} />
            ) : searchResults.length === 0 ? (
              <EmptyState
                icon={<Search className="w-11 h-11" />}
                title="No matches found"
                description={searchError || 'Try another title or artist name.'}
                action={{ label: 'Back to Home', onClick: clearSearch }}
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-4">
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
            )}
          </div>
        ) : (
          <>
            {/* Compact Jump Back In Grid */}
            {quickResumeTracks.length > 0 && (
              <section aria-label="Jump back in" className="mb-7 sm:mb-8">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 gap-2.5 sm:gap-3">
                  {quickResumeTracks.map((track) => {
                    const thumb =
                      track.thumbnails.medium ||
                      track.thumbnails.high ||
                      `/api/youtube?action=cover&id=${encodeURIComponent(track.id)}`;
                    const isActive = currentVideo?.id === track.id;

                    return (
                      <button
                        key={`quick-${track.id}`}
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          playVideo(track, quickResumeTracks);
                        }}
                        className="group flex items-center gap-2.5 p-1.5 pr-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-[0.98] transition-all text-left min-h-[56px] overflow-hidden"
                        style={
                          isActive
                            ? {
                                backgroundColor: 'rgba(var(--theme-primary-rgb), 0.16)',
                                boxShadow: 'inset 0 0 0 1px rgba(var(--theme-primary-rgb), 0.35)',
                              }
                            : undefined
                        }
                      >
                        <img
                          src={thumb}
                          alt={track.title}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-lg object-cover shrink-0 bg-white/10"
                        />
                        <div className="min-w-0 flex-1">
                          <p
                            className="text-xs sm:text-sm font-semibold truncate"
                            style={{ color: isActive ? 'var(--theme-primary)' : '#ffffff' }}
                          >
                            {track.title}
                          </p>
                          <p className="text-[11px] text-white/50 truncate">
                            {track.channelTitle}
                          </p>
                        </div>
                        {isActive && isPlaying && (
                          <span className="inline-flex items-end gap-[2px] h-3 shrink-0">
                            <span
                              className="w-[2px] rounded-full eq-bar-1"
                              style={{ backgroundColor: 'var(--theme-primary)' }}
                            />
                            <span
                              className="w-[2px] rounded-full eq-bar-2"
                              style={{ backgroundColor: 'var(--theme-primary)' }}
                            />
                            <span
                              className="w-[2px] rounded-full eq-bar-3"
                              style={{ backgroundColor: 'var(--theme-primary)' }}
                            />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Sleek Artwork-Driven Hero Mix */}
            <section
              aria-label="Featured mix"
              className="relative overflow-hidden rounded-3xl mb-8 sm:mb-10"
              style={{
                background:
                  'linear-gradient(135deg, rgba(var(--theme-primary-rgb), 0.16) 0%, rgba(12, 18, 32, 0.88) 58%, rgba(8, 12, 22, 0.96) 100%)',
                boxShadow: 'inset 0 0 0 1px rgba(var(--theme-primary-rgb), 0.22)',
              }}
            >
              {!dataSaverActive && (
                <OptimizedArtwork
                  art="cobaltHalftone"
                  priority
                  className="absolute inset-0 w-full h-full opacity-[0.22] pointer-events-none select-none"
                />
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070b14]/92 via-[#090f1d]/75 to-[#070b14]/45" />

              <div className="relative z-[1] grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)] items-center gap-5 p-5 sm:p-7">
                <div className="space-y-3.5 min-w-0">
                  <p
                    className="text-xs font-semibold truncate"
                    style={{ color: 'var(--theme-primary)' }}
                  >
                    {heroArtistSummary}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl lg:text-[2.15rem] font-bold text-white leading-[1.12] tracking-tight">
                    Midnight records tuned to your ear
                  </h2>
                  <div className="flex items-center gap-2.5 pt-0.5">
                    <button
                      type="button"
                      onClick={handlePlayHeroMix}
                      className="theme-primary-btn inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold active:scale-95 transition-transform whitespace-nowrap"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>{heroQueue.length > 0 ? 'Play Mix' : 'Pick Taste'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setShowOnboarding(true);
                      }}
                      className="inline-flex items-center min-h-[44px] px-4 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs sm:text-sm font-medium text-white/90 transition-colors whitespace-nowrap"
                    >
                      Edit Artists
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handlePlayHeroMix}
                  aria-label="Play featured mix"
                  className="group relative text-left rounded-2xl focus:outline-none"
                >
                  {dataSaverActive ? (
                    <div className="h-40 sm:h-48 rounded-2xl overflow-hidden relative">
                      <OptimizedArtwork
                        art="vinylSpin"
                        priority
                        className="w-full h-full"
                        imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-12 gap-2.5 h-44 sm:h-52">
                      <div className="col-span-7 h-full rounded-2xl overflow-hidden relative">
                        <OptimizedArtwork
                          art="denimStars"
                          priority
                          className="w-full h-full"
                          imgClassName="transition-transform duration-500 group-hover:scale-[1.04]"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-3">
                          <p className="text-xs font-semibold text-white truncate">
                            {heroQueue[0]?.title || 'Start Listening'}
                          </p>
                        </div>
                      </div>
                      <div className="col-span-5 h-full grid grid-rows-2 gap-2.5">
                        <div className="rounded-2xl overflow-hidden">
                          <OptimizedArtwork
                            art="vinylSpin"
                            priority
                            className="w-full h-full"
                            imgClassName="transition-transform duration-500 group-hover:scale-[1.05]"
                          />
                        </div>
                        <div className="rounded-2xl overflow-hidden">
                          <OptimizedArtwork
                            art="midnightCollage"
                            priority
                            objectPosition="center 20%"
                            className="w-full h-full"
                            imgClassName="transition-transform duration-500 group-hover:scale-[1.05]"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </button>
              </div>
            </section>

            {/* Period-End Wrapped Reveal */}
            {unlockedWrapped && (
              <div
                className="relative overflow-hidden mb-8 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4"
                style={{
                  background:
                    'linear-gradient(120deg, rgba(var(--theme-primary-rgb), 0.18), rgba(10, 16, 30, 0.85))',
                  boxShadow: 'inset 0 0 0 1px rgba(var(--theme-primary-rgb), 0.30)',
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'rgba(var(--theme-primary-rgb), 0.20)' }}
                  >
                    <Sparkles className="w-5 h-5" style={{ color: 'var(--theme-primary)' }} />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-sm sm:text-base font-bold text-white truncate">
                      {unlockedWrapped.report.periodLabel} Wrapped
                    </p>
                    <p className="text-xs text-white/65 truncate">
                      {unlockedWrapped.report.totalMinutes} min
                      {unlockedWrapped.report.topArtist
                        ? ` · ${unlockedWrapped.report.topArtist.name}`
                        : ''}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleOpenWrapped}
                  className="theme-primary-btn min-h-[40px] px-4 rounded-full text-xs font-bold whitespace-nowrap"
                >
                  {unlockedWrapped.alreadyViewed ? 'Replay' : 'Open'}
                </button>
              </div>
            )}

            {error ? (
              <EmptyState
                icon={<Music2 className="w-12 h-12" />}
                title="Could not load feed"
                description={error}
                action={{
                  label: 'Retry',
                  onClick: () => void loadHomeSections({ forceSpinner: true }),
                }}
              />
            ) : (
              <div className="min-w-0">
                {sections.map((section) => (
                  <HorizontalVideoRail
                    key={section.id}
                    section={section}
                    loading={loading}
                    showAll={!!expandedSections[section.id]}
                    onToggleShowAll={() =>
                      setExpandedSections((prev) => ({
                        ...prev,
                        [section.id]: !prev[section.id],
                      }))
                    }
                    onPlay={handlePlay}
                    onFavorite={handleFavorite}
                    isFavorite={isFavorite}
                    onAddToPlaylist={(video) => setSelectedVideoForPlaylist(video)}
                    onNotInterested={handleNotInterested}
                  />
                ))}
              </div>
            )}
          </>
        )}

        <TasteOnboarding
          open={showOnboarding}
          isFirstRun={!tasteProfile.hasCompletedOnboarding}
          initialProfile={tasteProfile}
          onComplete={(updated) => {
            setTasteProfile(updated);
            setShowOnboarding(false);
            void loadHomeSections({ nextProfile: updated, forceSpinner: false });
          }}
          onSkip={() => {
            setShowOnboarding(false);
          }}
        />

        <WrappedModal
          report={activeWrappedModal}
          onClose={() => setActiveWrappedModal(null)}
        />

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
