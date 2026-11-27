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
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
} from 'lucide-react';

const HOME_CACHE_KEY = 'home-page-cache-v4';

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
    <section className="mb-8 sm:mb-9 min-w-0">
      <div className="flex items-center justify-between gap-2 sm:gap-3 mb-3.5 min-w-0">
        <div className="min-w-0 flex-1">
          <h2 className="text-white text-lg sm:text-xl font-semibold flex items-center gap-2 min-w-0">
            <span className="shrink-0">{section.icon}</span>
            <span className="truncate">{section.title}</span>
          </h2>
          {section.subtitle && (
            <p className="text-blue-100/60 text-xs mt-0.5 truncate">{section.subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onToggleShowAll && section.videos.length > 0 && (
            <button
              type="button"
              onClick={onToggleShowAll}
              className="px-2.5 sm:px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium text-blue-100/80 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap"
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
                className="w-8 h-8 rounded-lg border border-blue-200/15 text-blue-100/80 hover:bg-white/10 transition-colors inline-flex items-center justify-center"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label={`Scroll ${section.title} right`}
                onClick={() => scrollByAmount('right')}
                className="w-8 h-8 rounded-lg border border-blue-200/15 text-blue-100/80 hover:bg-white/10 transition-colors inline-flex items-center justify-center"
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
          className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-hide"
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
      },
    ];

    if (artistMixVideos.length > 0 && artistMixLabel) {
      list.push({
        id: 'artist-mix',
        title: `Inspired by ${artistMixLabel}`,
        subtitle: 'Tailored from your artist taste',
        icon: <UserCheck className="w-4 h-4 text-emerald-300" />,
        videos: artistMixVideos,
      });
    }

    if (becausePlayedVideos.length > 0) {
      list.push({
        id: 'because-played',
        title: 'Because You Played',
        subtitle: recentReason || undefined,
        icon: <Music2 className="w-4 h-4 text-sky-200" />,
        videos: becausePlayedVideos,
      });
    }

    list.push(
      {
        id: 'trending',
        title: 'Trending',
        icon: <Flame className="w-4 h-4 text-amber-300" />,
        videos: trendingVideos,
      },
      {
        id: 'latest',
        title: 'New Releases',
        icon: <Compass className="w-4 h-4 text-cyan-200" />,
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

  return (
    <div className="app-page px-3.5 sm:px-6 pt-4 md:pt-7">
      <div className="max-w-7xl mx-auto min-w-0">
        {/* Clean, minimal Home header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 mb-6 sm:mb-7">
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

        {/* Celebratory Period-End Wrapped Reveal (Only shown when Month-End or Year-End unlocks) */}
        {unlockedWrapped && (
          <div className="mb-6 glass-surface rounded-2xl p-4 sm:p-5 border border-cyan-300/30 bg-gradient-to-r from-blue-500/15 via-cyan-500/10 to-indigo-500/15 flex flex-wrap items-center justify-between gap-4 motion-fade-up">
            <div className="flex items-center gap-3 min-w-0">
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
              className="min-h-[42px] px-4 rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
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
