import React, { useEffect, useMemo, useRef, useState } from 'react';
import { VideoCard } from '@/components/VideoCard';
import { EmptyState } from '@/components/common';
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
  ChevronLeft,
  ChevronRight,
  Compass,
  Flame,
  Music2,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { OptimizedArtwork } from '@/components/OptimizedArtwork';
import { SectionBackdrop } from '@/components/SectionBackdrop';
import { ArtworkKey, isLightNetworkArtworkMode } from '@/utils/artwork';

const HOME_CACHE_KEY = 'home-page-cache-v4';

interface HomeSection {
  id: string;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  videos: YouTubeVideo[];
  backdropArt: ArtworkKey;
  backdropTreatment?: 'default' | 'duotone-dark' | 'framed-print';
  backdropPosition?: string;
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

function compactTitle(title: string) {
  return title.split(/[-|•]/)[0]?.trim() || title.trim();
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
    node.scrollBy({ left: direction === 'left' ? -540 : 540, behavior: 'smooth' });
  };

  if (!loading && section.videos.length === 0) {
    return null;
  }

  return (
    <section className="relative overflow-hidden rounded-3xl border border-blue-200/16 bg-[#071026]/55 p-4 sm:p-6 mb-6 sm:mb-8 min-w-0 shadow-[0_14px_38px_rgba(2,6,18,0.45)]">
      <SectionBackdrop
        art={section.backdropArt}
        treatment={section.backdropTreatment}
        objectPosition={section.backdropPosition}
        imageOpacityClass="opacity-[0.28]"
        scrimClassName="bg-gradient-to-br from-[#040918]/92 via-[#07112a]/76 to-[#050b1c]/90"
      />

      <div className="relative z-[1] min-w-0">
        <div className="flex items-center justify-between gap-2 sm:gap-3 mb-4 min-w-0">
          <div className="min-w-0 flex-1">
            <h2 className="text-white text-lg sm:text-xl font-semibold flex items-center gap-2 min-w-0">
              <span className="shrink-0">{section.icon}</span>
              <span className="truncate">{section.title}</span>
            </h2>
            {section.subtitle && (
              <p className="text-blue-100/70 text-xs mt-0.5 truncate">{section.subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleShowAll && section.videos.length > 0 && (
              <button
                type="button"
                onClick={onToggleShowAll}
                className="px-2.5 sm:px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium text-blue-100/85 hover:text-white bg-white/5 hover:bg-white/10 border border-blue-200/15 transition-colors whitespace-nowrap"
              >
                {showAll ? 'Collapse' : 'See All'}
              </button>
            )}
            {!showAll && section.videos.length > 0 && (
              <div className="hidden sm:flex items-center gap-1">
                <button
                  type="button"
                  aria-label={`Scroll ${section.title} left`}
                  onClick={() => scrollByAmount('left')}
                  className="w-8 h-8 rounded-lg border border-blue-200/15 bg-white/5 text-blue-100/85 hover:bg-white/10 transition-colors inline-flex items-center justify-center"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Scroll ${section.title} right`}
                  onClick={() => scrollByAmount('right')}
                  className="w-8 h-8 rounded-lg border border-blue-200/15 bg-white/5 text-blue-100/85 hover:bg-white/10 transition-colors inline-flex items-center justify-center"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {loading && section.videos.length === 0 ? (
          <div className="flex gap-3 sm:gap-4 overflow-x-hidden">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="w-[66vw] min-w-[205px] max-w-[252px] sm:w-[252px] shrink-0 glass-surface rounded-2xl overflow-hidden animate-pulse"
              >
                <div className="aspect-video bg-blue-200/10" />
                <div className="p-3 sm:p-3.5 space-y-2">
                  <div className="h-4 bg-blue-200/10 rounded w-5/6" />
                  <div className="h-3 bg-blue-200/10 rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : showAll ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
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
            className="flex gap-3 sm:gap-4 overflow-x-auto pb-1 snap-x snap-mandatory scrollbar-hide"
          >
            {section.videos.map((video) => (
              <div
                key={`${section.id}-${video.id}`}
                className="w-[66vw] min-w-[205px] max-w-[252px] sm:w-[252px] snap-start shrink-0"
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
      </div>
    </section>
  );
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

export const HomePage: React.FC = () => {
  const initialCacheRef = useRef<HomeStoredCache | null>(readInitialHomeCache());
  const initialTaste = useMemo(() => getTasteProfile(), []);

  const [tasteProfile, setTasteProfile] = useState<TasteProfile>(initialTaste);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(
    !initialTaste.hasCompletedOnboarding
  );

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

  // Period-end Wrapped state (only surfaced at month-end / year-end)
  const [unlockedWrapped, setUnlockedWrapped] = useState<{
    report: WrappedReport;
    alreadyViewed: boolean;
  } | null>(() => getUnlockedPeriodWrapped());
  const [activeWrappedModal, setActiveWrappedModal] = useState<WrappedReport | null>(null);

  const { playVideo } = usePlayer();
  const { favorites, loading: favoritesLoading, addFavorite, removeFavorite, isFavorite } = useFavorites();
  const { recentlyPlayed, loading: recentLoading } = useRecentlyPlayed();
  const { playlists, addToPlaylist, createPlaylist } = usePlaylists();

  const abortControllerRef = useRef<AbortController | null>(null);
  const lastPersonalizedKeyRef = useRef<string>('');
  const loadHomeSectionsRef = useRef<
    (options?: {
      nextProfile?: TasteProfile;
      refreshRecommendedOnly?: boolean;
      forceSpinner?: boolean;
    }) => Promise<void>
  >(async () => {});

  const sections = useMemo<HomeSection[]>(() => {
    const recentReason = recentlyPlayed
      .slice(0, 2)
      .map((v) => compactTitle(v.title))
      .join(' · ');

    const list: HomeSection[] = [
      {
        id: 'for-you',
        title: 'For You',
        subtitle: recommendationLabel || undefined,
        icon: <Sparkles className="w-4 h-4 text-blue-200" />,
        videos: recommendedVideos,
        backdropArt: 'midnightCollage',
        backdropPosition: 'center 24%',
      },
    ];

    if (artistMixVideos.length > 0 && artistMixLabel) {
      list.push({
        id: 'artist-mix',
        title: `Inspired by ${artistMixLabel}`,
        subtitle: 'Tailored from your artist taste',
        icon: <UserCheck className="w-4 h-4 text-emerald-300" />,
        videos: artistMixVideos,
        backdropArt: 'denimStars',
        backdropPosition: 'center center',
      });
    }

    if (becausePlayedVideos.length > 0) {
      list.push({
        id: 'because-played',
        title: 'Because You Played',
        subtitle: recentReason || undefined,
        icon: <Music2 className="w-4 h-4 text-sky-200" />,
        videos: becausePlayedVideos,
        backdropArt: 'vinylSpin',
        backdropPosition: 'center center',
      });
    }

    list.push(
      {
        id: 'trending',
        title: 'Trending',
        icon: <Flame className="w-4 h-4 text-amber-300" />,
        videos: trendingVideos,
        backdropArt: 'cobaltHalftone',
        backdropPosition: 'center center',
      },
      {
        id: 'latest',
        title: 'New Releases',
        icon: <Compass className="w-4 h-4 text-cyan-200" />,
        videos: latestVideos,
        backdropArt: 'libertyGuitar',
        backdropTreatment: 'duotone-dark',
        backdropPosition: 'center 28%',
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
    recentlyPlayed,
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
      void loadHomeSectionsRef.current({ refreshRecommendedOnly: true, nextProfile: latestProfile });
    };

    window.addEventListener('7k-taste-updated', onTasteSync);
    return () => {
      abortControllerRef.current?.abort();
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
    const seedVideos = dedupeVideos([...recentlyPlayed.slice(0, 2), ...favorites.slice(0, 1)]).slice(0, 2);
    if (seedVideos.length === 0) return [] as YouTubeVideo[];

    const related = await Promise.all(
      seedVideos.map((video) => youtubeApi.getRelatedVideos(video.id, Math.min(8, batchSize)).catch(() => []))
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

        const rankedRec = rankAndFilterTracks(recommended, activeProfile, recentIds).slice(0, batchSize);
        const rankedArtistMix = rankAndFilterTracks(artistMix, activeProfile, recentIds).slice(0, batchSize);
        const rankedBecause = rankAndFilterTracks(becausePlayed, activeProfile, recentIds).slice(0, batchSize);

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
          ? youtubeApi.searchMusicVideos(plan.spotlightArtistQuery, batchSize, undefined, controller.signal).catch(() => [])
          : Promise.resolve([]),
        buildBecausePlayedVideos(batchSize),
      ]);

      if (controller.signal.aborted) return;

      const rankedRec = rankAndFilterTracks(feed.recommended || [], activeProfile, recentIds).slice(0, batchSize);
      const rankedTrending = (feed.trending || []).filter((v) => !isTrackHidden(v, activeProfile));
      const rankedLatest = (feed.latest || []).filter((v) => !isTrackHidden(v, activeProfile));
      const rankedBecause = rankAndFilterTracks(becausePlayed, activeProfile, recentIds).slice(0, batchSize);
      const rankedArtist = rankAndFilterTracks(artistMix, activeProfile, recentIds).slice(0, batchSize);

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
    const nextProfile = resetHiddenTracks();
    setTasteProfile(nextProfile);
    void loadHomeSections({ nextProfile, forceSpinner: true });
  };

  const handleOpenWrapped = () => {
    if (!unlockedWrapped) return;
    setActiveWrappedModal(unlockedWrapped.report);
    markWrappedPeriodViewed(unlockedWrapped.report.periodKey);
    setUnlockedWrapped((prev) => (prev ? { ...prev, alreadyViewed: true } : null));
  };

  const heroQueue = useMemo(() => {
    if (recommendedVideos.length > 0) return recommendedVideos;
    if (artistMixVideos.length > 0) return artistMixVideos;
    return trendingVideos;
  }, [recommendedVideos, artistMixVideos, trendingVideos]);

  const dataSaverActive = isLightNetworkArtworkMode();

  const handlePlayHeroMix = () => {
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
      : 'Curated Midnight & Daily Soundwaves';

  return (
    <div className="app-page px-3.5 sm:px-6 pt-4 md:pt-7">
      <div className="max-w-7xl mx-auto min-w-0">
        {/* Clean, minimal Home header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 mb-5 sm:mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Discover</h1>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowOnboarding(true)}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 min-h-[40px] rounded-xl glass-surface text-xs font-medium text-blue-100 hover:text-white transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Refine Taste</span>
            </button>

            <button
              type="button"
              onClick={() => void loadHomeSections({ forceSpinner: false })}
              aria-label="Refresh feed"
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 min-h-[40px] rounded-xl glass-surface text-xs font-medium text-blue-100 hover:text-white transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            {tasteProfile.notInterestedIds.length > 0 && (
              <button
                type="button"
                onClick={handleResetNotInterested}
                className="px-3 sm:px-3.5 py-2 min-h-[40px] rounded-xl glass-surface text-xs font-medium text-blue-100 hover:text-white transition-colors whitespace-nowrap"
              >
                Reset Hidden
              </button>
            )}
          </div>
        </div>

        {/* Atmospheric Editorial Hero Artwork Showcase */}
        <section
          aria-label="Featured taste mix"
          className="relative overflow-hidden rounded-3xl glass-surface border border-blue-200/18 mb-7 sm:mb-9"
        >
          {!dataSaverActive && (
            <OptimizedArtwork
              art="cobaltHalftone"
              priority
              className="absolute inset-0 w-full h-full opacity-25 pointer-events-none select-none"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#050a18]/96 via-[#08122b]/86 to-[#071128]/72" />

          <div className="relative z-[1] grid grid-cols-1 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] items-stretch gap-5 sm:gap-7 p-4 sm:p-6 lg:p-7">
            {/* Editorial Copy & Primary Action */}
            <div className="flex flex-col justify-between gap-4 min-w-0">
              <div className="space-y-2.5 min-w-0">
                <p className="text-xs font-medium text-blue-200/85 truncate">
                  7K Soundwaves · {heroArtistSummary}
                </p>
                <h2 className="text-2xl sm:text-3xl lg:text-[2.35rem] font-bold text-white leading-[1.12] tracking-tight max-w-xl">
                  Midnight records &amp; tracks tuned to your ear
                </h2>
                <p className="text-xs sm:text-sm text-blue-100/72 max-w-md leading-relaxed">
                  {recommendationLabel || 'Built from your favorite artists, recent sessions, and quiet late-night listens.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handlePlayHeroMix}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs sm:text-sm font-bold transition-colors shadow-[0_0_24px_rgba(168,192,255,0.3)] whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-slate-950" />
                  <span>{heroQueue.length > 0 ? 'Play Your Mix' : 'Pick Your Taste'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowOnboarding(true)}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-blue-200/20 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-medium text-blue-50 transition-colors whitespace-nowrap"
                >
                  <span>Edit Artists</span>
                </button>
              </div>
            </div>

            {/* Curated Art Collage Grid */}
            <button
              type="button"
              onClick={handlePlayHeroMix}
              aria-label="Play featured mix"
              className="group relative text-left rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
            >
              {dataSaverActive ? (
                <div className="h-44 sm:h-52 lg:h-full min-h-[176px] rounded-2xl overflow-hidden border border-blue-200/20 relative">
                  <OptimizedArtwork
                    art="vinylSpin"
                    priority
                    className="w-full h-full"
                    imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent flex items-end p-4">
                    <span className="text-xs font-semibold text-white">
                      {heroQueue[0]?.title || 'Start Your Mix'}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-12 gap-2.5 sm:gap-3 h-48 sm:h-56 lg:h-[264px]">
                  {/* Focal Hero Panel */}
                  <div className="col-span-6 h-full rounded-2xl overflow-hidden border border-blue-200/20 relative">
                    <OptimizedArtwork
                      art="denimStars"
                      priority
                      className="w-full h-full"
                      imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#040814]/85 via-transparent to-transparent flex items-end p-3 sm:p-3.5">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-blue-200/85">Up Next in Mix</p>
                        <p className="text-xs sm:text-sm font-semibold text-white truncate">
                          {heroQueue[0]?.title || 'Midnight Sessions'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Center Dual Stack */}
                  <div className="col-span-3 h-full flex flex-col gap-2.5 sm:gap-3">
                    <div className="flex-1 min-h-0 rounded-2xl overflow-hidden border border-blue-200/20">
                      <OptimizedArtwork
                        art="vinylSpin"
                        priority
                        className="w-full h-full"
                        imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    </div>
                    <div className="flex-1 min-h-0 rounded-2xl overflow-hidden border border-blue-200/20">
                      <OptimizedArtwork
                        art="midnightCollage"
                        priority
                        objectPosition="center 18%"
                        className="w-full h-full"
                        imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    </div>
                  </div>

                  {/* Right Gallery Strip */}
                  <div className="col-span-3 h-full flex flex-col gap-2.5 sm:gap-3">
                    <div className="flex-1 min-h-0 rounded-2xl overflow-hidden border border-blue-200/20">
                      <OptimizedArtwork
                        art="bluesTrio"
                        treatment="duotone-dark"
                        priority
                        className="w-full h-full"
                        imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    </div>
                    <div className="flex-1 min-h-0 rounded-2xl overflow-hidden border border-blue-200/20">
                      <OptimizedArtwork
                        art="libertyGuitar"
                        treatment="framed-print"
                        priority
                        className="w-full h-full"
                        imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    </div>
                  </div>
                </div>
              )}
            </button>
          </div>
        </section>

        {/* Celebratory Period-End Wrapped Reveal (Only shown when Month-End or Year-End unlocks) */}
        {unlockedWrapped && (
          <div className="relative overflow-hidden mb-6 sm:mb-7 glass-surface rounded-3xl p-4 sm:p-5 border border-cyan-300/30 flex flex-wrap items-center justify-between gap-4 motion-fade-up">
            <SectionBackdrop
              art="ipodWheel"
              imageOpacityClass="opacity-25"
              scrimClassName="bg-gradient-to-r from-[#07142e]/92 via-[#091c40]/80 to-[#081533]/88"
            />
            <div className="relative z-[1] flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-cyan-300/20 border border-cyan-200/30 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5 text-cyan-200" />
              </div>
              <div className="min-w-0">
                <p className="text-sm sm:text-base font-bold text-white truncate">
                  {unlockedWrapped.report.periodLabel} Wrapped is Ready
                </p>
                <p className="text-xs text-blue-100/75 truncate">
                  {unlockedWrapped.report.totalMinutes} min listened
                  {unlockedWrapped.report.topArtist
                    ? ` · Top artist: ${unlockedWrapped.report.topArtist.name}`
                    : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleOpenWrapped}
              className="relative z-[1] min-h-[42px] px-4 rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
            >
              {unlockedWrapped.alreadyViewed ? 'Replay Story' : 'Open Wrapped'}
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
