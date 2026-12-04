import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Download,
  Flame,
  Heart,
  Library,
  Play,
  Plus,
  Search,
  SkipForward,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { LoadingSpinner, EmptyState } from '@/components/common';
import { usePlayer } from '@/context/PlayerContext';
import { useFavorites, usePlaylists } from '@/hooks/useStorage';
import { Playlist, TopTrackEntry, YouTubeVideo } from '@/types';
import { youtubeApi } from '@/utils/youtube';
import { ImportExportModal } from '@/components/ImportExportModal';
import { OptimizedArtwork } from '@/components/OptimizedArtwork';
import { getTopTenTracks, TOP_TEN_PLAYLIST_ID } from '@/utils/wrappedStats';
import { triggerHaptic } from '@/utils/feedback';

export const PlaylistDetailPage: React.FC = () => {
  const navigate = useNavigate();
  const { playlistId } = useParams<{ playlistId: string }>();
  const { currentVideo, playVideo, addToQueue, addToQueueNext } = usePlayer();
  const {
    playlists,
    loading,
    removeFromPlaylist,
    removeManyFromPlaylist,
    replacePlaylistVideos,
    reorderPlaylistVideos,
  } = usePlaylists();
  const { isFavorite, addFavorite, removeFavorite } = useFavorites();
  const [orderedVideos, setOrderedVideos] = useState<YouTubeVideo[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedVideoIds, setSelectedVideoIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [showExportModal, setShowExportModal] = useState(false);
  const [undoBulkRemove, setUndoBulkRemove] = useState<{
    playlistId: string;
    previousVideos: YouTubeVideo[];
    removedCount: number;
  } | null>(null);

  const [topTenEntries, setTopTenEntries] = useState<TopTrackEntry[]>(() => getTopTenTracks());

  useEffect(() => {
    const refreshTopTen = () => setTopTenEntries(getTopTenTracks());
    window.addEventListener('7k-top-ten-updated', refreshTopTen);
    window.addEventListener('7k-library-synced', refreshTopTen);
    return () => {
      window.removeEventListener('7k-top-ten-updated', refreshTopTen);
      window.removeEventListener('7k-library-synced', refreshTopTen);
    };
  }, []);

  const isTopTenPlaylist = playlistId === TOP_TEN_PLAYLIST_ID;
  const topEntryById = useMemo(
    () => new Map(topTenEntries.map((entry) => [entry.video.id, entry])),
    [topTenEntries]
  );

  const playlist: Playlist | undefined = useMemo(() => {
    if (isTopTenPlaylist) {
      return {
        id: TOP_TEN_PLAYLIST_ID,
        name: 'Top 10',
        videos: topTenEntries.map((entry) => entry.video),
        createdAt: '',
        updatedAt: '',
      };
    }
    return playlists.find((item) => item.id === playlistId);
  }, [isTopTenPlaylist, topTenEntries, playlists, playlistId]);

  const isFiltering = searchQuery.trim().length > 0;

  const filteredVideos = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    if (!normalizedQuery) return orderedVideos;
    return orderedVideos.filter((video) => {
      const title = video.title.toLowerCase();
      const channel = video.channelTitle.toLowerCase();
      return title.includes(normalizedQuery) || channel.includes(normalizedQuery);
    });
  }, [orderedVideos, searchQuery]);

  useEffect(() => {
    setOrderedVideos(playlist?.videos ?? []);
  }, [playlist]);

  useEffect(() => {
    if (!isSelectMode) setSelectedVideoIds([]);
  }, [isSelectMode]);

  useEffect(() => {
    if (!undoBulkRemove) return;
    const timeout = window.setTimeout(() => setUndoBulkRemove(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [undoBulkRemove]);

  const moveVideo = (items: YouTubeVideo[], fromIndex: number, toIndex: number): YouTubeVideo[] => {
    const reordered = [...items];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    return reordered;
  };

  const persistVideoOrder = async (videos: YouTubeVideo[]) => {
    if (!playlist) return;
    setOrderedVideos(videos);
    await reorderPlaylistVideos(playlist.id, videos.map((video) => video.id));
  };

  const handlePlayVideo = (video: YouTubeVideo) => {
    if (isSelectMode) return;
    triggerHaptic('light');
    playVideo(video, orderedVideos);
  };

  const handlePlayAll = () => {
    if (!playlist || orderedVideos.length === 0) return;
    triggerHaptic('medium');
    playVideo(orderedVideos[0], orderedVideos);
  };

  const handleRemoveVideo = async (videoId: string) => {
    if (!playlist) return;
    triggerHaptic('light');
    await removeFromPlaylist(playlist.id, videoId);
  };

  const handleToggleFavorite = async (video: YouTubeVideo) => {
    if (isSelectMode) return;
    if (isFavorite(video.id)) {
      await removeFavorite(video.id);
    } else {
      await addFavorite(video);
    }
  };

  const moveVideoByStep = async (videoId: string, step: -1 | 1) => {
    if (isSelectMode || isFiltering) return;
    const fromIndex = orderedVideos.findIndex((video) => video.id === videoId);
    if (fromIndex < 0) return;
    const toIndex = fromIndex + step;
    if (toIndex < 0 || toIndex >= orderedVideos.length) return;
    await persistVideoOrder(moveVideo(orderedVideos, fromIndex, toIndex));
  };

  const handleDragStart = (videoId: string) => {
    if (!isSelectMode && !isFiltering) setDraggingId(videoId);
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>, videoId: string) => {
    if (isSelectMode || isFiltering) return;
    event.preventDefault();
    if (draggingId && draggingId !== videoId) setDragOverId(videoId);
  };

  const handleDrop = async (event: React.DragEvent<HTMLDivElement>, dropId: string) => {
    if (isSelectMode || isFiltering) return;
    event.preventDefault();
    if (!draggingId || draggingId === dropId) {
      setDragOverId(null);
      setDraggingId(null);
      return;
    }
    const fromIndex = orderedVideos.findIndex((video) => video.id === draggingId);
    const toIndex = orderedVideos.findIndex((video) => video.id === dropId);
    setDragOverId(null);
    setDraggingId(null);
    if (fromIndex < 0 || toIndex < 0) return;
    await persistVideoOrder(moveVideo(orderedVideos, fromIndex, toIndex));
  };

  const handleDragEnd = () => {
    setDragOverId(null);
    setDraggingId(null);
  };

  const toggleSelectedVideo = (videoId: string) => {
    setSelectedVideoIds((prev) =>
      prev.includes(videoId) ? prev.filter((id) => id !== videoId) : [...prev, videoId]
    );
  };

  const toggleSelectAll = () => {
    setSelectedVideoIds((prev) => {
      const visibleIds = filteredVideos.map((video) => video.id);
      const allVisibleSelected = visibleIds.every((id) => prev.includes(id));
      if (allVisibleSelected) return prev.filter((id) => !visibleIds.includes(id));
      return Array.from(new Set([...prev, ...visibleIds]));
    });
  };

  const handleRemoveSelected = async () => {
    if (!playlist || selectedVideoIds.length === 0) return;
    const selectedCount = selectedVideoIds.length;
    const previousVideos = [...orderedVideos];
    await removeManyFromPlaylist(playlist.id, selectedVideoIds);
    setUndoBulkRemove({
      playlistId: playlist.id,
      previousVideos,
      removedCount: selectedCount,
    });
    setSelectedVideoIds([]);
    setIsSelectMode(false);
  };

  const handleUndoBulkRemove = async () => {
    if (!playlist || !undoBulkRemove || undoBulkRemove.playlistId !== playlist.id) return;
    await replacePlaylistVideos(playlist.id, undoBulkRemove.previousVideos);
    setOrderedVideos(undoBulkRemove.previousVideos);
    setUndoBulkRemove(null);
  };

  if (loading && !isTopTenPlaylist) {
    return (
      <div className="app-page px-4">
        <LoadingSpinner size="lg" text="Loading playlist…" />
      </div>
    );
  }

  if (!playlist) {
    return (
      <div className="app-page px-4 pt-6">
        <div className="max-w-3xl mx-auto">
          <EmptyState
            icon={<Library className="w-12 h-12" />}
            title="Playlist not found"
            description="This playlist may have been removed."
            action={{
              label: 'Back to Library',
              onClick: () => navigate('/my-music'),
            }}
          />
        </div>
      </div>
    );
  }

  const coverTrack = orderedVideos[0];
  const heroThumb = coverTrack
    ? coverTrack.thumbnails.high ||
      coverTrack.thumbnails.medium ||
      `/api/youtube?action=cover&id=${encodeURIComponent(coverTrack.id)}`
    : null;

  return (
    <div className="app-page px-4 sm:px-6 pt-4 md:pt-7">
      <div className="max-w-6xl mx-auto min-w-0 space-y-6">
        {/* Hero Header */}
        <section className="relative overflow-hidden rounded-3xl p-5 sm:p-7 min-h-[168px] flex flex-col justify-between gap-4">
          {heroThumb ? (
            <img
              src={heroThumb}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-35 blur-md scale-110 pointer-events-none"
            />
          ) : (
            <OptimizedArtwork
              art="midnightCollage"
              priority
              className="absolute inset-0 w-full h-full opacity-35 pointer-events-none"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070b14] via-[#070b14]/75 to-[#070b14]/45" />

          <div className="relative z-[1] flex items-center justify-between">
            <button
              type="button"
              onClick={() => navigate('/my-music')}
              aria-label="Back to Library"
              className="w-10 h-10 rounded-full bg-white/[0.10] hover:bg-white/[0.18] inline-flex items-center justify-center text-white transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2">
              {!isSelectMode ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowExportModal(true)}
                    disabled={orderedVideos.length === 0}
                    className="h-10 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-white/90 disabled:opacity-45 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Export</span>
                  </button>
                  {!isTopTenPlaylist && (
                    <button
                      type="button"
                      onClick={() => setIsSelectMode(true)}
                      disabled={orderedVideos.length === 0}
                      className="h-10 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-white/90 disabled:opacity-45 inline-flex items-center gap-1.5"
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>Select</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handlePlayAll}
                    disabled={orderedVideos.length === 0}
                    className="theme-primary-btn h-10 px-4 rounded-full text-xs font-bold disabled:opacity-45 inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Play All</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    className="h-10 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-white inline-flex items-center gap-1.5"
                  >
                    {selectedVideoIds.length === orderedVideos.length ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Square className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {selectedVideoIds.length === orderedVideos.length ? 'Clear' : 'All'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRemoveSelected()}
                    disabled={selectedVideoIds.length === 0}
                    className="h-10 px-4 rounded-full bg-rose-500 hover:bg-rose-400 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove ({selectedVideoIds.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSelectMode(false)}
                    aria-label="Cancel selection"
                    className="w-10 h-10 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white inline-flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="relative z-[1] min-w-0 pt-2">
            <div className="flex items-center gap-2">
              {isTopTenPlaylist && (
                <Flame className="w-5 h-5 shrink-0" style={{ color: 'var(--theme-primary)' }} />
              )}
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white truncate">
                {playlist.name}
              </h1>
            </div>
            <p className="text-white/60 text-xs sm:text-sm tabular-nums mt-0.5">
              {orderedVideos.length} {orderedVideos.length === 1 ? 'track' : 'tracks'}
              {isTopTenPlaylist ? ' · Ranked by plays' : ''}
            </p>
          </div>
        </section>

        {/* Filter Bar */}
        {orderedVideos.length > 0 && (
          <div className="relative flex items-center rounded-full bg-white/[0.06] border border-white/10 focus-within:border-[rgba(var(--theme-primary-rgb),0.55)] transition-colors">
            <Search className="w-4 h-4 text-white/45 ml-4 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Filter tracks…"
              className="flex-1 bg-transparent px-3 py-2.5 text-sm text-white placeholder:text-white/40 outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="w-10 h-10 inline-flex items-center justify-center text-white/55 hover:text-white"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {orderedVideos.length === 0 ? (
          <EmptyState
            icon={isTopTenPlaylist ? <Flame className="w-12 h-12" /> : <Library className="w-12 h-12" />}
            title={isTopTenPlaylist ? 'Top 10 is empty' : 'Playlist is empty'}
            description={
              isTopTenPlaylist
                ? 'Tracks you listen to will rank here automatically.'
                : 'Add songs from Home or Explore.'
            }
          />
        ) : (
          <div className="space-y-2">
            {filteredVideos.map((video) => {
              const index = orderedVideos.findIndex((item) => item.id === video.id);
              const topEntry = isTopTenPlaylist ? topEntryById.get(video.id) : undefined;
              const isPlayingTrack = currentVideo?.id === video.id;

              return (
                <div
                  key={video.id}
                  draggable={!isTopTenPlaylist && !isFiltering}
                  onDragStart={() => handleDragStart(video.id)}
                  onDragOver={(event) => handleDragOver(event, video.id)}
                  onDrop={(event) => void handleDrop(event, video.id)}
                  onDragEnd={handleDragEnd}
                  className={`group flex items-center gap-3 p-2.5 sm:p-3 rounded-2xl transition-colors min-w-0 ${
                    isPlayingTrack ? 'bg-white/[0.10]' : 'bg-white/[0.04] hover:bg-white/[0.08]'
                  } ${dragOverId === video.id ? 'ring-2 ring-white/50' : ''} ${
                    draggingId === video.id ? 'opacity-50' : ''
                  } ${selectedVideoIds.includes(video.id) ? 'ring-2 ring-white/70' : ''}`}
                >
                  {isSelectMode ? (
                    <button
                      type="button"
                      onClick={() => toggleSelectedVideo(video.id)}
                      className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 shrink-0"
                      aria-label={
                        selectedVideoIds.includes(video.id)
                          ? `Deselect ${video.title}`
                          : `Select ${video.title}`
                      }
                    >
                      {selectedVideoIds.includes(video.id) ? (
                        <Check className="w-4 h-4 text-white" />
                      ) : (
                        <Square className="w-4 h-4 text-white/60" />
                      )}
                    </button>
                  ) : (
                    <span
                      className="w-7 text-center font-mono text-xs font-bold tabular-nums shrink-0"
                      style={{
                        color:
                          isPlayingTrack || (isTopTenPlaylist && index < 3)
                            ? 'var(--theme-primary)'
                            : 'rgba(255, 255, 255, 0.45)',
                      }}
                    >
                      {index + 1}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => handlePlayVideo(video)}
                    disabled={isSelectMode}
                    className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-white/10"
                    aria-label={`Play ${video.title}`}
                  >
                    <img
                      src={
                        video.thumbnails.medium ||
                        `/api/youtube?action=cover&id=${encodeURIComponent(video.id)}`
                      }
                      alt={video.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  </button>

                  <div
                    onClick={() => handlePlayVideo(video)}
                    className="min-w-0 flex-1 cursor-pointer"
                  >
                    <h3
                      className="text-sm font-semibold truncate"
                      style={{ color: isPlayingTrack ? 'var(--theme-primary)' : '#ffffff' }}
                    >
                      {video.title}
                    </h3>
                    <p className="text-xs text-white/55 truncate tabular-nums mt-0.5">
                      {video.channelTitle}
                      {video.duration ? ` · ${youtubeApi.formatDuration(video.duration)}` : ''}
                      {topEntry ? ` · ${topEntry.plays} plays` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {!isTopTenPlaylist && (
                      <div className="hidden sm:flex items-center">
                        <button
                          type="button"
                          onClick={() => void moveVideoByStep(video.id, -1)}
                          disabled={isSelectMode || isFiltering || index === 0}
                          className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-white/10 text-white/60 disabled:opacity-30"
                          aria-label={`Move ${video.title} up`}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void moveVideoByStep(video.id, 1)}
                          disabled={isSelectMode || isFiltering || index === orderedVideos.length - 1}
                          className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-white/10 text-white/60 disabled:opacity-30"
                          aria-label={`Move ${video.title} down`}
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleToggleFavorite(video)}
                      disabled={isSelectMode}
                      className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-white/10"
                      aria-label={isFavorite(video.id) ? 'Remove favorite' : 'Add favorite'}
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          isFavorite(video.id) ? 'text-rose-400 fill-rose-400' : 'text-white/60'
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => !isSelectMode && addToQueueNext(video)}
                      disabled={isSelectMode}
                      className="hidden sm:inline-flex w-9 h-9 items-center justify-center rounded-full hover:bg-white/10 text-white/60"
                      aria-label={`Play ${video.title} next`}
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => !isSelectMode && addToQueue(video)}
                      disabled={isSelectMode}
                      className="hidden sm:inline-flex w-9 h-9 items-center justify-center rounded-full hover:bg-white/10 text-white/60"
                      aria-label={`Add ${video.title} to queue`}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    {!isTopTenPlaylist && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveVideo(video.id)}
                        disabled={isSelectMode}
                        className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-rose-500/20 text-white/55 hover:text-rose-300"
                        aria-label={`Remove ${video.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {undoBulkRemove && undoBulkRemove.playlistId === playlist.id && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 w-full max-w-sm">
          <div className="bg-black/90 border border-white/15 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-white shadow-2xl">
            <p className="text-xs sm:text-sm">Removed {undoBulkRemove.removedCount} tracks</p>
            <button
              type="button"
              onClick={() => void handleUndoBulkRemove()}
              className="px-3 py-1 rounded-full text-xs font-bold"
              style={{ color: 'var(--theme-primary)' }}
            >
              Undo
            </button>
          </div>
        </div>
      )}

      <ImportExportModal
        isOpen={showExportModal}
        initialTab="export"
        initialPlaylistId={playlist.id}
        onClose={() => setShowExportModal(false)}
      />
    </div>
  );
};
