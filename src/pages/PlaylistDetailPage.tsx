import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, Check, Download, Flame, GripVertical, Heart, Library, Play, Plus, Search, SkipForward, Square, Trash2, X } from 'lucide-react';
import { LoadingSpinner, EmptyState } from '@/components/common';
import { usePlayer } from '@/context/PlayerContext';
import { useFavorites, usePlaylists } from '@/hooks/useStorage';
import { Playlist, TopTrackEntry, YouTubeVideo } from '@/types';
import { youtubeApi } from '@/utils/youtube';
import { SectionBackdrop } from '@/components/SectionBackdrop';
import { ImportExportModal } from '@/components/ImportExportModal';
import { getTopTenTracks, TOP_TEN_PLAYLIST_ID } from '@/utils/wrappedStats';

export const PlaylistDetailPage: React.FC = () => {
  const navigate = useNavigate();
  const { playlistId } = useParams<{ playlistId: string }>();
  const { playVideo, addToQueue, addToQueueNext } = usePlayer();
  const { playlists, loading, removeFromPlaylist, removeManyFromPlaylist, replacePlaylistVideos, reorderPlaylistVideos } = usePlaylists();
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
    if (!normalizedQuery) {
      return orderedVideos;
    }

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
    if (!isSelectMode) {
      setSelectedVideoIds([]);
    }
  }, [isSelectMode]);

  useEffect(() => {
    if (!undoBulkRemove) {
      return;
    }

    const timeout = window.setTimeout(() => {
      setUndoBulkRemove(null);
    }, 5000);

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
    if (isSelectMode) {
      return;
    }
    playVideo(video, orderedVideos);
  };

  const handlePlayAll = () => {
    if (!playlist || orderedVideos.length === 0) return;
    playVideo(orderedVideos[0], orderedVideos);
  };

  const handleRemoveVideo = async (videoId: string) => {
    if (!playlist) return;
    await removeFromPlaylist(playlist.id, videoId);
  };

  const handleToggleFavorite = async (video: YouTubeVideo) => {
    if (isSelectMode) {
      return;
    }
    if (isFavorite(video.id)) {
      await removeFavorite(video.id);
      return;
    }
    await addFavorite(video);
  };

  const handlePlayNext = (video: YouTubeVideo) => {
    if (isSelectMode) {
      return;
    }
    addToQueueNext(video);
  };

  const handleAddToQueue = (video: YouTubeVideo) => {
    if (isSelectMode) {
      return;
    }
    addToQueue(video);
  };

  const moveVideoByStep = async (videoId: string, step: -1 | 1) => {
    if (isSelectMode || isFiltering) {
      return;
    }

    const fromIndex = orderedVideos.findIndex((video) => video.id === videoId);
    if (fromIndex < 0) return;

    const toIndex = fromIndex + step;
    if (toIndex < 0 || toIndex >= orderedVideos.length) return;

    const reordered = moveVideo(orderedVideos, fromIndex, toIndex);
    await persistVideoOrder(reordered);
  };

  const handleDragStart = (videoId: string) => {
    if (isSelectMode || isFiltering) {
      return;
    }
    setDraggingId(videoId);
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>, videoId: string) => {
    if (isSelectMode || isFiltering) {
      return;
    }
    event.preventDefault();
    if (draggingId && draggingId !== videoId) {
      setDragOverId(videoId);
    }
  };

  const handleDrop = async (event: React.DragEvent<HTMLDivElement>, dropId: string) => {
    if (isSelectMode || isFiltering) {
      return;
    }
    event.preventDefault();
    if (!draggingId || draggingId === dropId) {
      setDragOverId(null);
      setDraggingId(null);
      return;
    }

    const fromIndex = orderedVideos.findIndex((video) => video.id === draggingId);
    const toIndex = orderedVideos.findIndex((video) => video.id === dropId);
    if (fromIndex < 0 || toIndex < 0) {
      setDragOverId(null);
      setDraggingId(null);
      return;
    }

    const reordered = moveVideo(orderedVideos, fromIndex, toIndex);
    setDragOverId(null);
    setDraggingId(null);
    await persistVideoOrder(reordered);
  };

  const handleDragEnd = () => {
    setDragOverId(null);
    setDraggingId(null);
  };

  const toggleSelectedVideo = (videoId: string) => {
    setSelectedVideoIds((prev) => {
      if (prev.includes(videoId)) {
        return prev.filter((id) => id !== videoId);
      }
      return [...prev, videoId];
    });
  };

  const toggleSelectAll = () => {
    setSelectedVideoIds((prev) => {
      const visibleIds = filteredVideos.map((video) => video.id);
      const allVisibleSelected = visibleIds.every((id) => prev.includes(id));
      if (allVisibleSelected) {
        return prev.filter((id) => !visibleIds.includes(id));
      }

      const next = new Set(prev);
      for (const id of visibleIds) {
        next.add(id);
      }
      return Array.from(next);
    });
  };

  const handleRemoveSelected = async () => {
    if (!playlist || selectedVideoIds.length === 0) {
      return;
    }

    const selectedCount = selectedVideoIds.length;
    const confirmed = confirm(`Remove ${selectedCount} selected ${selectedCount === 1 ? 'song' : 'songs'} from this playlist?`);
    if (!confirmed) {
      return;
    }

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
    if (!playlist || !undoBulkRemove || undoBulkRemove.playlistId !== playlist.id) {
      return;
    }

    await replacePlaylistVideos(playlist.id, undoBulkRemove.previousVideos);
    setOrderedVideos(undoBulkRemove.previousVideos);
    setUndoBulkRemove(null);
  };

  if (loading && !isTopTenPlaylist) {
    return (
      <div className="app-page">
        <div className="container mx-auto px-4">
          <LoadingSpinner size="lg" text="Loading playlist..." />
        </div>
      </div>
    );
  }

  if (!playlist) {
    return (
      <div className="app-page">
        <div className="container mx-auto px-4">
          <button
            onClick={() => navigate('/playlists')}
            className="mb-6 inline-flex items-center gap-2 px-4 py-2 pill-action"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Playlists
          </button>
          <EmptyState
            icon={<Library className="w-16 h-16" />}
            title="Playlist not found"
            description="This playlist may have been removed."
            action={{
              label: 'Go to Playlists',
              onClick: () => navigate('/playlists'),
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="app-page px-3.5 sm:px-6 pt-4 md:pt-7">
      <div className="max-w-7xl mx-auto min-w-0">
        <button
          onClick={() => navigate('/my-music')}
          className="mb-5 inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-xl glass-surface text-xs font-medium text-blue-100 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Library
        </button>

        <section className="relative overflow-hidden rounded-3xl border border-blue-200/16 bg-[#071026]/55 p-5 sm:p-6 mb-5 shadow-[0_12px_32px_rgba(2,6,18,0.38)]">
          <SectionBackdrop
            art="midnightCollage"
            priority
            objectPosition="center 22%"
            imageOpacityClass="opacity-[0.30]"
            scrimClassName="bg-gradient-to-r from-[#050b1b]/95 via-[#07122c]/80 to-[#07122d]/72"
          />

          <div className="relative z-[1] flex flex-wrap items-start sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1">
                {isTopTenPlaylist && <Flame className="w-6 h-6 text-emerald-300 shrink-0" />}
                <h1 className="text-2xl sm:text-3xl font-bold text-white truncate">{playlist.name}</h1>
              </div>
              <p className="text-blue-100/75 text-xs sm:text-sm tabular-nums">
                {isTopTenPlaylist
                  ? `${orderedVideos.length} ${orderedVideos.length === 1 ? 'track' : 'tracks'} · Ranked live by play count`
                  : `${orderedVideos.length} ${orderedVideos.length === 1 ? 'track' : 'tracks'}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isSelectMode ? (
                <>
                  <button
                    onClick={() => setShowExportModal(true)}
                    disabled={orderedVideos.length === 0}
                    className="px-3.5 py-2 min-h-[40px] rounded-xl glass-surface text-xs font-medium text-blue-100 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    Export
                  </button>
                  {!isTopTenPlaylist && (
                    <button
                      onClick={() => setIsSelectMode(true)}
                      disabled={orderedVideos.length === 0}
                      className="px-3.5 py-2 min-h-[40px] rounded-xl glass-surface text-xs font-medium text-blue-100 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2 transition-colors"
                    >
                      <Square className="w-4 h-4" />
                      Select
                    </button>
                  )}
                  <button
                    onClick={handlePlayAll}
                    disabled={orderedVideos.length === 0}
                    className="px-4 py-2 min-h-[40px] rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2 transition-colors"
                  >
                    <Play className="w-4 h-4 fill-slate-950" />
                    Play All
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={toggleSelectAll}
                    className="px-3.5 py-2 min-h-[40px] rounded-xl glass-surface text-xs font-medium text-blue-100 hover:text-white inline-flex items-center gap-2 transition-colors"
                  >
                    {selectedVideoIds.length === orderedVideos.length ? <Check className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                    {selectedVideoIds.length === orderedVideos.length ? 'Clear All' : 'Select All'}
                  </button>
                  <button
                    onClick={() => void handleRemoveSelected()}
                    disabled={selectedVideoIds.length === 0}
                    className="px-3.5 py-2 min-h-[40px] bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-2"
                  >
                    <Trash2 className="w-4 h-4" />
                    Remove ({selectedVideoIds.length})
                  </button>
                  <button
                    onClick={() => setIsSelectMode(false)}
                    className="px-3.5 py-2 min-h-[40px] rounded-xl glass-surface text-xs font-medium text-blue-100 hover:text-white inline-flex items-center gap-2 transition-colors"
                  >
                    <X className="w-4 h-4" />
                    Cancel
                  </button>
                </>
              )}
            </div>
          </div>
        </section>

        <div className="mb-5">
          <div className="relative">
            <Search className="w-4 h-4 text-blue-100/65 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search tracks in this playlist"
              className="w-full glass-surface rounded-2xl pl-10 pr-10 py-2.5 text-base sm:text-sm text-white placeholder:text-blue-100/50 outline-none focus:border-blue-200/60"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-blue-100/70 hover:text-white"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {isFiltering && (
            <p className="text-xs text-blue-100/75 mt-2 tabular-nums">
              {filteredVideos.length} matching {filteredVideos.length === 1 ? 'track' : 'tracks'}
            </p>
          )}
        </div>

        {orderedVideos.length === 0 ? (
          <EmptyState
            icon={isTopTenPlaylist ? <Flame className="w-14 h-14" /> : <Library className="w-14 h-14" />}
            title={isTopTenPlaylist ? 'Your Top 10 chart is empty' : 'No tracks in this playlist'}
            description={
              isTopTenPlaylist
                ? 'Play songs across 7K Music and your most-played tracks will automatically climb here.'
                : 'Add songs from home or search to start building this playlist.'
            }
          />
        ) : (
          <div className="space-y-3">
            {filteredVideos.map((video) => {
              const index = orderedVideos.findIndex((item) => item.id === video.id);
              const topEntry = isTopTenPlaylist ? topEntryById.get(video.id) : undefined;
              const listenedMins = topEntry ? Math.floor(topEntry.seconds / 60) : 0;
              return (
              <div
                key={video.id}
                draggable={!isTopTenPlaylist && !isFiltering}
                onDragStart={() => handleDragStart(video.id)}
                onDragOver={(event) => handleDragOver(event, video.id)}
                onDrop={(event) => {
                  void handleDrop(event, video.id);
                }}
                onDragEnd={handleDragEnd}
                className={`glass-surface rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 transition-colors min-w-0 ${
                  dragOverId === video.id ? 'ring-2 ring-blue-200/70' : ''
                } ${draggingId === video.id ? 'opacity-60' : ''} ${selectedVideoIds.includes(video.id) ? 'ring-2 ring-white/70' : ''}`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {isTopTenPlaylist ? (
                    <div
                      className={`w-8 sm:w-10 text-center font-bold tabular-nums shrink-0 ${
                        index === 0
                          ? 'text-lg sm:text-xl text-emerald-300'
                          : index < 3
                            ? 'text-base sm:text-lg text-blue-200'
                            : 'text-sm text-blue-100/70'
                      }`}
                    >
                      #{index + 1}
                    </div>
                  ) : isSelectMode ? (
                    <button
                      onClick={() => toggleSelectedVideo(video.id)}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 transition-colors shrink-0"
                      aria-label={selectedVideoIds.includes(video.id) ? `Deselect ${video.title}` : `Select ${video.title}`}
                    >
                      {selectedVideoIds.includes(video.id) ? (
                        <Check className="w-4 h-4 text-white" />
                      ) : (
                        <Square className="w-4 h-4 text-white" />
                      )}
                    </button>
                  ) : (
                    <div className="hidden sm:flex flex-col items-center text-blue-100/60 shrink-0">
                      <GripVertical className="w-4 h-4" />
                      <span className="text-[10px] uppercase tracking-wide">{isFiltering ? 'View' : 'Drag'}</span>
                    </div>
                  )}

                  <button
                    onClick={() => handlePlayVideo(video)}
                    disabled={isSelectMode}
                    className="relative shrink-0 rounded-xl overflow-hidden group"
                    aria-label={`Play ${video.title}`}
                  >
                    <img
                      src={video.thumbnails.medium}
                      alt={video.title}
                      className="w-24 sm:w-32 aspect-video object-cover"
                      loading="lazy"
                    />
                    <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                      <Play className="w-6 h-6 text-white opacity-0 group-hover:opacity-100 transition-opacity fill-white" />
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    {!isTopTenPlaylist && (
                      <p className="text-[11px] text-blue-100/55 tabular-nums mb-0.5">#{index + 1}</p>
                    )}
                    <h3 className="text-white text-sm sm:text-base font-semibold line-clamp-2">{video.title}</h3>
                    <p className="text-xs text-blue-100/70 truncate mt-0.5 tabular-nums">
                      {video.channelTitle}
                      {video.duration ? ` · ${youtubeApi.formatDuration(video.duration)}` : ''}
                      {topEntry
                        ? ` · ${topEntry.plays} ${topEntry.plays === 1 ? 'play' : 'plays'}${
                            listenedMins >= 1 ? ` · ${listenedMins}m` : ''
                          }`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-1 border-t border-white/5 pt-2 sm:border-t-0 sm:pt-0 shrink-0">
                  {!isTopTenPlaylist && (
                    <>
                      <button
                        onClick={() => void moveVideoByStep(video.id, -1)}
                        disabled={isSelectMode || isFiltering || index === 0}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                        aria-label={`Move ${video.title} up`}
                      >
                        <ArrowUp className="w-4 h-4 text-blue-100" />
                      </button>
                      <button
                        onClick={() => void moveVideoByStep(video.id, 1)}
                        disabled={isSelectMode || isFiltering || index === orderedVideos.length - 1}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                        aria-label={`Move ${video.title} down`}
                      >
                        <ArrowDown className="w-4 h-4 text-blue-100" />
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => void handleToggleFavorite(video)}
                    disabled={isSelectMode}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 transition-colors"
                    aria-label={isFavorite(video.id) ? 'Remove from favorites' : 'Add to favorites'}
                  >
                    <Heart className={`w-4 h-4 ${isFavorite(video.id) ? 'text-rose-400 fill-rose-400' : 'text-blue-100'}`} />
                  </button>
                  {!isTopTenPlaylist && (
                    <button
                      onClick={() => void handleRemoveVideo(video.id)}
                      disabled={isSelectMode}
                      className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl hover:bg-rose-500/20 text-blue-100 hover:text-rose-300 transition-colors"
                      aria-label={`Remove ${video.title} from playlist`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    onClick={() => handlePlayNext(video)}
                    disabled={isSelectMode}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                    aria-label={`Play ${video.title} next`}
                  >
                    <SkipForward className="w-4 h-4 text-blue-100" />
                  </button>
                  <button
                    onClick={() => handleAddToQueue(video)}
                    disabled={isSelectMode}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                    aria-label={`Add ${video.title} to queue`}
                  >
                    <Plus className="w-4 h-4 text-blue-100" />
                  </button>
                </div>
              </div>
            );
            })}
          </div>
        )}
      </div>

      {undoBulkRemove && undoBulkRemove.playlistId === playlist.id && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 w-full max-w-md">
          <div className="bg-black/90 border border-white/15 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-white shadow-2xl">
            <p className="text-sm">
              Removed {undoBulkRemove.removedCount} {undoBulkRemove.removedCount === 1 ? 'song' : 'songs'}
            </p>
            <button
              onClick={() => void handleUndoBulkRemove()}
              className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition-colors text-sm font-semibold"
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
