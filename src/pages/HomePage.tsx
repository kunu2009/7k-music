import React, { useEffect, useMemo, useRef, useState } from 'react';
import { VideoCard } from '@/components/VideoCard';
import { EmptyState } from '@/components/common';
import { YouTubeVideo } from '@/types';
import { youtubeApi } from '@/utils/youtube';
import { usePlayer } from '@/context/PlayerContext';
import { useFavorites, usePlaylists, useRecentlyPlayed } from '@/hooks/useStorage';
import { PlaylistPickerModal } from '@/components/PlaylistPickerModal';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Flame,
  Music2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';

const HOME_CACHE_KEY = 'home-page-cache-v3';
const HOME_PREFERENCES_KEY = 'home-preferences-v1';
const HOME_NOT_INTERESTED_KEY = 'home-not-interested-v1';

const HOME_GENRES = [
  'Pop',
  'Hip-Hop',
  'Afrobeats',
  'EDM',
  'Lo-fi',
  'Rock',
  'Indie',
  'Punjabi',
  'K-Pop',
  'Classical',
];

const HOME_ARTISTS = [
  'Arijit Singh',
  'Bad Bunny',
  'Billie Eilish',
  'Drake',
  'Dua Lipa',
  'Ed Sheeran',
  'Karan Aujla',
  'Shreya Ghoshal',
  'The Weeknd',
  'Travis Scott',
];

const HOME_SONGS = [
  'Blinding Lights',
  'Kesariya',
  'Levitating',
  'Perfect',
  'Shape of You',
  'Tere Vaaste',
  'The Box',
  'Unholy',
  'Water',
  'Wavy',
];

interface HomePreferences {
  genres: string[];
  artists: string[];
  songs: string[];
}

interface HomeSection {
  id: string;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  videos: YouTubeVideo[];
}

interface HomeNotInterested {
  videoIds: string[];
  channels: string[];
}

function dedupeVideos(videos: YouTubeVideo[]) {
  const seen = new Set<string>();
  return videos.filter((video) => {
    if (seen.has(video.id)) return false;
    seen.add(video.id);
    return true;
  });
}

function topN(values: string[], count: number) {
  const frequency = new Map<string, number>();
  values
    .map((item) => item.trim())
    .filter(Boolean)
    .forEach((item) => {
      frequency.set(item, (frequency.get(item) || 0) + 1);
    });

  return [...frequency.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([item]) => item);
}

function compactTitle(title: string) {
  return title.split(/[-|•]/)[0]?.trim() || title.trim();
}

function normalizeChannel(channelTitle: string) {
  return channelTitle.toLowerCase().replace(/\s+/g, ' ').trim();
}

function isHiddenVideo(video: YouTubeVideo, rules: HomeNotInterested) {
  return rules.videoIds.includes(video.id) || rules.channels.includes(normalizeChannel(video.channelTitle));
}

function filterHiddenVideos(videos: YouTubeVideo[], rules: HomeNotInterested) {
  return videos.filter((video) => !isHiddenVideo(video, rules));
}

function PreferenceChip({
  label,
  selected,
  onToggle,
}: {
  label: string;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`px-3.5 py-2 rounded-xl text-xs font-medium transition-colors border whitespace-nowrap ${
        selected
          ? 'bg-blue-100 text-slate-950 border-blue-100'
          : 'bg-white/5 text-blue-100/85 border-blue-200/15 hover:bg-white/10'
      }`}
    >
      {label}
    </button>
  );
}

function TasteModal({
  open,
  loading,
  draft,
  onToggleGenre,
  onToggleArtist,
  onToggleSong,
  onClose,
  onSave,
}: {
  open: boolean;
  loading: boolean;
  draft: HomePreferences;
  onToggleGenre: (genre: string) => void;
  onToggleArtist: (artist: string) => void;
  onToggleSong: (song: string) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm px-4 py-8 overflow-y-auto flex items-start md:items-center justify-center">
      <div className="w-full max-w-2xl glass-surface rounded-3xl p-6 md:p-7 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-blue-200" />
            <h3 className="text-xl font-bold text-white">Taste Profile</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close taste profile"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 text-blue-100/75"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-5">
          <section>
            <h4 className="text-xs font-semibold text-blue-100/70 mb-2.5">Genres</h4>
            <div className="flex flex-wrap gap-2">
              {HOME_GENRES.map((genre) => (
                <PreferenceChip
                  key={genre}
                  label={genre}
                  selected={draft.genres.includes(genre)}
                  onToggle={() => onToggleGenre(genre)}
                />
              ))}
            </div>
          </section>

          <section>
            <h4 className="text-xs font-semibold text-blue-100/70 mb-2.5">Artists</h4>
            <div className="flex flex-wrap gap-2">
              {HOME_ARTISTS.map((artist) => (
                <PreferenceChip
                  key={artist}
                  label={artist}
                  selected={draft.artists.includes(artist)}
                  onToggle={() => onToggleArtist(artist)}
                />
              ))}
            </div>
          </section>

          <section>
            <h4 className="text-xs font-semibold text-blue-100/70 mb-2.5">Songs</h4>
            <div className="flex flex-wrap gap-2">
              {HOME_SONGS.map((song) => (
                <PreferenceChip
                  key={song}
                  label={song}
                  selected={draft.songs.includes(song)}
                  onToggle={() => onToggleSong(song)}
                />
              ))}
            </div>
          </section>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 rounded-xl text-sm text-blue-100/80 hover:bg-white/10 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={loading}
            className="px-5 py-2 rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {loading ? 'Updating…' : 'Apply'}
          </button>
        </div>
      </div>
    </div>
  );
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

interface HomeStoredCache {
  trending?: YouTubeVideo[];
  latest?: YouTubeVideo[];
  becausePlayed?: YouTubeVideo[];
  recommended?: YouTubeVideo[];
  cachedAt?: number;
}

function readInitialNotInterested(): HomeNotInterested {
  try {
    const raw = localStorage.getItem(HOME_NOT_INTERESTED_KEY);
    if (!raw) return { videoIds: [], channels: [] };
    const parsed = JSON.parse(raw) as HomeNotInterested;
    if (Array.isArray(parsed.videoIds) && Array.isArray(parsed.channels)) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return { videoIds: [], channels: [] };
}

function readInitialPreferences(): HomePreferences | null {
  try {
    const raw = localStorage.getItem(HOME_PREFERENCES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HomePreferences;
    if (
      Array.isArray(parsed.genres) &&
      Array.isArray(parsed.artists) &&
      Array.isArray(parsed.songs)
    ) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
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
  const initialRulesRef = useRef<HomeNotInterested>(readInitialNotInterested());
  const initialCacheRef = useRef<HomeStoredCache | null>(readInitialHomeCache());
  const initialPrefsRef = useRef<HomePreferences | null>(readInitialPreferences());

  const [trendingVideos, setTrendingVideos] = useState<YouTubeVideo[]>(() =>
    filterHiddenVideos(initialCacheRef.current?.trending || [], initialRulesRef.current)
  );
  const [latestVideos, setLatestVideos] = useState<YouTubeVideo[]>(() =>
    filterHiddenVideos(initialCacheRef.current?.latest || [], initialRulesRef.current)
  );
  const [becausePlayedVideos, setBecausePlayedVideos] = useState<YouTubeVideo[]>(() =>
    filterHiddenVideos(initialCacheRef.current?.becausePlayed || [], initialRulesRef.current)
  );
  const [recommendedVideos, setRecommendedVideos] = useState<YouTubeVideo[]>(() =>
    filterHiddenVideos(initialCacheRef.current?.recommended || [], initialRulesRef.current)
  );
  const [recommendationLabel, setRecommendationLabel] = useState<string>('');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const [preferences, setPreferences] = useState<HomePreferences | null>(initialPrefsRef.current);
  const [draftPreferences, setDraftPreferences] = useState<HomePreferences>(
    initialPrefsRef.current || {
      genres: [],
      artists: [],
      songs: [],
    }
  );
  const [showTasteModal, setShowTasteModal] = useState(false);
  const [selectedVideoForPlaylist, setSelectedVideoForPlaylist] = useState<YouTubeVideo | null>(null);
  const [notInterested, setNotInterested] = useState<HomeNotInterested>(initialRulesRef.current);
  const [loading, setLoading] = useState<boolean>(!initialCacheRef.current);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { playVideo } = usePlayer();
  const { favorites, loading: favoritesLoading, addFavorite, removeFavorite, isFavorite } = useFavorites();
  const { recentlyPlayed, loading: recentLoading } = useRecentlyPlayed();
  const { playlists, addToPlaylist, createPlaylist } = usePlaylists();

  const abortControllerRef = useRef<AbortController | null>(null);
  const lastPersonalizedKeyRef = useRef<string>('');
  const loadHomeSectionsRef = useRef<
    (options?: {
      nextPreferences?: HomePreferences | null;
      refreshRecommendedOnly?: boolean;
      forceSpinner?: boolean;
    }) => Promise<void>
  >(async () => {});

  const sections = useMemo<HomeSection[]>(() => {
    const recentReason = topN(
      recentlyPlayed.slice(0, 6).map((video) => compactTitle(video.title)),
      2
    ).join(' · ');

    const list: HomeSection[] = [
      {
        id: 'for-you',
        title: 'For You',
        subtitle: recommendationLabel || undefined,
        icon: <Sparkles className="w-4 h-4 text-blue-200" />,
        videos: recommendedVideos,
      },
    ];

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

    return () => {
      abortControllerRef.current?.abort();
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

  const getRecommendationSignals = (activePreferences: HomePreferences | null) => {
    const preferenceSignals = [
      ...(activePreferences?.genres || []),
      ...(activePreferences?.artists || []),
      ...(activePreferences?.songs || []),
    ];

    const favoriteSignals = [
      ...favorites.slice(0, 6).map((video) => video.channelTitle),
      ...favorites.slice(0, 6).map((video) => compactTitle(video.title)),
    ];

    const recentSignals = [
      ...recentlyPlayed.slice(0, 6).map((video) => video.channelTitle),
      ...recentlyPlayed.slice(0, 6).map((video) => compactTitle(video.title)),
    ];

    const weighted = [
      ...preferenceSignals,
      ...preferenceSignals,
      ...favoriteSignals,
      ...recentSignals,
    ];

    return {
      topSignals: topN(weighted, 4),
      explainability: topN([...preferenceSignals, ...favoriteSignals, ...recentSignals], 2).join(' · '),
    };
  };

  const buildRecommendedQuery = (activePreferences: HomePreferences | null) => {
    const { topSignals } = getRecommendationSignals(activePreferences);
    if (topSignals.length > 0) {
      return `${topSignals.join(' ')} official music`;
    }
    return 'best music mix 2026 official';
  };

  const buildBecausePlayedVideos = async () => {
    const seedVideos = dedupeVideos([...recentlyPlayed.slice(0, 2), ...favorites.slice(0, 1)]).slice(0, 2);
    if (seedVideos.length === 0) return [] as YouTubeVideo[];

    const related = await Promise.all(
      seedVideos.map((video) => youtubeApi.getRelatedVideos(video.id, 8).catch(() => []))
    );
    const seedIds = new Set(seedVideos.map((video) => video.id));
    return dedupeVideos(related.flat())
      .filter((video) => !seedIds.has(video.id))
      .slice(0, 12);
  };

  const loadHomeSections = async (options?: {
    nextPreferences?: HomePreferences | null;
    refreshRecommendedOnly?: boolean;
    forceSpinner?: boolean;
  }) => {
    const activePreferences = options?.nextPreferences !== undefined ? options.nextPreferences : preferences;
    const refreshRecommendedOnly = !!options?.refreshRecommendedOnly;
    const { explainability } = getRecommendationSignals(activePreferences);
    const activeRules = notInterested;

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
      setRecommendationLabel(explainability);

      if (refreshRecommendedOnly) {
        const [recommended, becausePlayed] = await Promise.all([
          youtubeApi.searchMusicVideos(buildRecommendedQuery(activePreferences), 12),
          buildBecausePlayedVideos(),
        ]);
        const normalizedRecommended = dedupeVideos(recommended).slice(0, 12);
        const filteredRec = filterHiddenVideos(normalizedRecommended, activeRules);
        const filteredPlayed = filterHiddenVideos(becausePlayed, activeRules);
        if (filteredRec.length > 0) {
          setRecommendedVideos(filteredRec);
        }
        if (filteredPlayed.length > 0) {
          setBecausePlayedVideos(filteredPlayed);
        }
        return;
      }

      const [feed, becausePlayed] = await Promise.all([
        youtubeApi.getHomeFeed(buildRecommendedQuery(activePreferences), 12, controller.signal),
        buildBecausePlayedVideos(),
      ]);

      if (controller.signal.aborted) return;

      const normalizedRecommended = dedupeVideos(feed.recommended || []).slice(0, 12);
      const normalizedTrending = dedupeVideos(feed.trending || []);
      const normalizedLatest = dedupeVideos(feed.latest || []);

      setTrendingVideos(filterHiddenVideos(normalizedTrending, activeRules));
      setLatestVideos(filterHiddenVideos(normalizedLatest, activeRules));
      setBecausePlayedVideos(filterHiddenVideos(becausePlayed, activeRules));
      setRecommendedVideos(filterHiddenVideos(normalizedRecommended, activeRules));

      if (normalizedTrending.length > 0 || normalizedRecommended.length > 0) {
        localStorage.setItem(
          HOME_CACHE_KEY,
          JSON.stringify({
            trending: normalizedTrending,
            latest: normalizedLatest,
            becausePlayed,
            recommended: normalizedRecommended,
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
    const next: HomeNotInterested = {
      videoIds: [...new Set([...notInterested.videoIds, video.id])],
      channels: [...new Set([...notInterested.channels, normalizeChannel(video.channelTitle)])],
    };

    setNotInterested(next);
    localStorage.setItem(HOME_NOT_INTERESTED_KEY, JSON.stringify(next));

    setTrendingVideos((prev) => prev.filter((item) => !isHiddenVideo(item, next)));
    setLatestVideos((prev) => prev.filter((item) => !isHiddenVideo(item, next)));
    setBecausePlayedVideos((prev) => prev.filter((item) => !isHiddenVideo(item, next)));
    setRecommendedVideos((prev) => prev.filter((item) => !isHiddenVideo(item, next)));
  };

  const handleResetNotInterested = () => {
    setNotInterested({ videoIds: [], channels: [] });
    localStorage.removeItem(HOME_NOT_INTERESTED_KEY);
    void loadHomeSections({ forceSpinner: true });
  };

  const togglePreference = (list: string[], item: string) =>
    list.includes(item) ? list.filter((value) => value !== item) : [...list, item];

  const handleSavePreferences = async () => {
    localStorage.setItem(HOME_PREFERENCES_KEY, JSON.stringify(draftPreferences));
    setPreferences(draftPreferences);
    setShowTasteModal(false);
    await loadHomeSections({ nextPreferences: draftPreferences, forceSpinner: false });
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
              onClick={() => setShowTasteModal(true)}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 min-h-[40px] rounded-xl glass-surface text-xs font-medium text-blue-100 hover:text-white transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Taste</span>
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

            {notInterested.videoIds.length > 0 && (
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

        <TasteModal
          open={showTasteModal}
          loading={refreshing}
          draft={draftPreferences}
          onToggleGenre={(genre) =>
            setDraftPreferences((prev) => ({
              ...prev,
              genres: togglePreference(prev.genres, genre),
            }))
          }
          onToggleArtist={(artist) =>
            setDraftPreferences((prev) => ({
              ...prev,
              artists: togglePreference(prev.artists, artist),
            }))
          }
          onToggleSong={(song) =>
            setDraftPreferences((prev) => ({
              ...prev,
              songs: togglePreference(prev.songs, song),
            }))
          }
          onClose={() => setShowTasteModal(false)}
          onSave={handleSavePreferences}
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
