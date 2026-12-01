import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePlaylists } from '@/hooks/useStorage';
import { usePlayer } from '@/context/PlayerContext';
import { LoadingSpinner } from '@/components/common';
import { ArrowDown, ArrowUp, ArrowUpDown, Copy, Flame, GripVertical, Library, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { Playlist, TopTrackEntry } from '@/types';
import { SectionBackdrop } from '@/components/SectionBackdrop';
import { ImportExportModal } from '@/components/ImportExportModal';
import { getTopTenTracks, TOP_TEN_PLAYLIST_ID } from '@/utils/wrappedStats';

export const PlaylistsPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    playlists,
    loading,
    createPlaylist,
    deletePlaylist,
    renamePlaylist,
    duplicatePlaylist,
    reorderPlaylists,
  } = usePlaylists();
  const { playVideo } = usePlayer();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [importExportTab, setImportExportTab] = useState<'import' | 'export' | null>(null);
  const [playlistName, setPlaylistName] = useState('');
  const [orderedPlaylists, setOrderedPlaylists] = useState<Playlist[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [topTenEntries, setTopTenEntries] = useState<TopTrackEntry[]>(() => getTopTenTracks());

  useEffect(() => {
    setOrderedPlaylists(playlists);
  }, [playlists]);

  useEffect(() => {
    const refreshTopTen = () => setTopTenEntries(getTopTenTracks());
    window.addEventListener('7k-top-ten-updated', refreshTopTen);
    window.addEventListener('7k-library-synced', refreshTopTen);
    return () => {
      window.removeEventListener('7k-top-ten-updated', refreshTopTen);
      window.removeEventListener('7k-library-synced', refreshTopTen);
    };
  }, []);

  const handleCreatePlaylist = async () => {
    if (playlistName.trim()) {
      await createPlaylist(playlistName.trim());
      setPlaylistName('');
      setShowCreateModal(false);
    }
  };

  const handleDeletePlaylist = async (id: string) => {
    if (confirm('Are you sure you want to delete this playlist?')) {
      await deletePlaylist(id);
    }
  };

  const handleRenamePlaylist = async (playlist: Playlist) => {
    const nextName = prompt('Rename playlist', playlist.name)?.trim();
    if (!nextName || nextName === playlist.name) {
      return;
    }
    await renamePlaylist(playlist.id, nextName);
  };

  const handleDuplicatePlaylist = async (playlistId: string) => {
    await duplicatePlaylist(playlistId);
  };

  const movePlaylist = (items: Playlist[], fromIndex: number, toIndex: number): Playlist[] => {
    const reordered = [...items];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    return reordered;
  };

  const persistReorder = async (reordered: Playlist[]) => {
    setOrderedPlaylists(reordered);
    await reorderPlaylists(reordered.map((playlist) => playlist.id));
  };

  const movePlaylistByStep = async (playlistId: string, step: -1 | 1) => {
    const fromIndex = orderedPlaylists.findIndex((playlist) => playlist.id === playlistId);
    if (fromIndex < 0) return;

    const toIndex = fromIndex + step;
    if (toIndex < 0 || toIndex >= orderedPlaylists.length) return;

    const reordered = movePlaylist(orderedPlaylists, fromIndex, toIndex);
    await persistReorder(reordered);
  };

  const handleDragStart = (playlistId: string) => {
    setDraggingId(playlistId);
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>, playlistId: string) => {
    event.preventDefault();
    if (draggingId && draggingId !== playlistId) {
      setDragOverId(playlistId);
    }
  };

  const handleDrop = async (event: React.DragEvent<HTMLDivElement>, dropId: string) => {
    event.preventDefault();
    if (!draggingId || draggingId === dropId) {
      setDragOverId(null);
      return;
    }

    const fromIndex = orderedPlaylists.findIndex((playlist) => playlist.id === draggingId);
    const toIndex = orderedPlaylists.findIndex((playlist) => playlist.id === dropId);
    if (fromIndex === -1 || toIndex === -1) {
      setDragOverId(null);
      setDraggingId(null);
      return;
    }

    const reordered = movePlaylist(orderedPlaylists, fromIndex, toIndex);
    setDragOverId(null);
    setDraggingId(null);
    await persistReorder(reordered);
  };

  const handleDragEnd = () => {
    setDragOverId(null);
    setDraggingId(null);
  };

  return (
    <div className="app-page px-3.5 sm:px-6 pt-4 md:pt-7">
      <div className="max-w-7xl mx-auto min-w-0 space-y-6">
        {/* Header */}
        <section className="relative overflow-hidden rounded-3xl border border-blue-200/16 bg-[#071026]/55 p-5 sm:p-6 shadow-[0_12px_32px_rgba(2,6,18,0.38)]">
          <SectionBackdrop
            art="ipodWheel"
            priority
            imageOpacityClass="opacity-[0.30]"
            scrimClassName="bg-gradient-to-r from-[#050b1b]/95 via-[#07122c]/80 to-[#07122d]/72"
          />
          <div className="relative z-[1] flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 mb-1">
                <Library className="w-6 h-6 text-blue-200 shrink-0" />
                <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Your Playlists</h1>
              </div>
              <p className="text-blue-100/75 text-xs sm:text-sm">
                Create and organize your music collections
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setImportExportTab('import')}
                className="px-3.5 py-2 min-h-[40px] rounded-xl glass-surface hover:bg-white/15 text-blue-100 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ArrowUpDown className="w-4 h-4" />
                <span>Import / Export</span>
              </button>

              <button
                onClick={() => setShowCreateModal(true)}
                className="px-3.5 py-2 min-h-[40px] rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Create Playlist
              </button>
            </div>
          </div>
        </section>

        {/* Content */}
        {loading ? (
          <LoadingSpinner size="lg" text="Loading playlists..." />
        ) : (
          <section className="relative overflow-hidden rounded-3xl border border-blue-200/16 bg-[#071026]/55 p-4 sm:p-6">
            <SectionBackdrop
              art="midnightCollage"
              objectPosition="center 22%"
              imageOpacityClass="opacity-[0.22]"
              scrimClassName="bg-gradient-to-br from-[#050b1b]/92 via-[#07112a]/80 to-[#050b1c]/90"
            />
            <div className="relative z-[1] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {/* Smart Auto-Ranked Top 10 Card */}
              <div
                onClick={() => navigate(`/playlists/${TOP_TEN_PLAYLIST_ID}`)}
                className="glass-surface rounded-2xl p-4 sm:p-5 transition-colors cursor-pointer group interactive-lift min-w-0 border border-emerald-300/25"
              >
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 shrink-0">
                    <Flame className="w-9 h-9 text-emerald-300" />
                    <span className="text-[11px] uppercase tracking-wider font-semibold text-emerald-200/80">
                      Auto-Ranked
                    </span>
                  </div>
                  {topTenEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const videos = topTenEntries.map((item) => item.video);
                        if (videos.length > 0) playVideo(videos[0], videos);
                      }}
                      aria-label="Play Top 10"
                      className="min-h-[38px] min-w-[38px] rounded-xl bg-emerald-300 hover:bg-white text-slate-950 inline-flex items-center justify-center transition-colors"
                    >
                      <Play className="w-4 h-4 fill-slate-950 ml-0.5" />
                    </button>
                  )}
                </div>
                <h3 className="text-white font-semibold text-base sm:text-lg mb-1 truncate">
                  Top 10
                </h3>
                <p className="text-emerald-100/75 text-xs sm:text-sm tabular-nums truncate">
                  {topTenEntries.length > 0
                    ? `${topTenEntries.length} tracks · #1: ${topTenEntries[0].video.title} (${topTenEntries[0].plays} plays)`
                    : 'Play songs to rank your top 10'}
                </p>
              </div>

            {orderedPlaylists.map((playlist) => (
              <div
                key={playlist.id}
                draggable
                onDragStart={() => handleDragStart(playlist.id)}
                onDragOver={(event) => handleDragOver(event, playlist.id)}
                onDrop={(event) => {
                  void handleDrop(event, playlist.id);
                }}
                onDragEnd={handleDragEnd}
                onClick={() => navigate(`/playlists/${playlist.id}`)}
                className={`glass-surface rounded-2xl p-4 sm:p-5 transition-colors cursor-grab active:cursor-grabbing group interactive-lift min-w-0 ${
                  dragOverId === playlist.id ? 'ring-2 ring-blue-200/70' : ''
                } ${draggingId === playlist.id ? 'opacity-60' : ''}`}
              >
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 shrink-0">
                    <Library className="w-9 h-9 text-blue-200" />
                    <div className="hidden sm:flex text-blue-100/60 group-hover:text-blue-100 transition-colors items-center gap-1 text-[11px] uppercase tracking-wide">
                      <GripVertical className="w-4 h-4" />
                      Drag
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void movePlaylistByStep(playlist.id, -1);
                      }}
                      disabled={orderedPlaylists[0]?.id === playlist.id}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl transition-colors hover:bg-blue-500/25 disabled:opacity-35 disabled:cursor-not-allowed"
                      aria-label="Move playlist up"
                    >
                      <ArrowUp className="w-4 h-4 text-white" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void movePlaylistByStep(playlist.id, 1);
                      }}
                      disabled={orderedPlaylists[orderedPlaylists.length - 1]?.id === playlist.id}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl transition-colors hover:bg-blue-500/25 disabled:opacity-35 disabled:cursor-not-allowed"
                      aria-label="Move playlist down"
                    >
                      <ArrowDown className="w-4 h-4 text-white" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleRenamePlaylist(playlist);
                      }}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center hover:bg-blue-500/25 rounded-xl transition-colors"
                      aria-label="Rename playlist"
                    >
                      <Pencil className="w-4 h-4 text-white" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDuplicatePlaylist(playlist.id);
                      }}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center hover:bg-blue-500/25 rounded-xl transition-colors"
                      aria-label="Duplicate playlist"
                    >
                      <Copy className="w-4 h-4 text-white" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeletePlaylist(playlist.id);
                      }}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center hover:bg-rose-500/25 rounded-xl transition-colors"
                      aria-label="Delete playlist"
                    >
                      <Trash2 className="w-4 h-4 text-white" />
                    </button>
                  </div>
                </div>
                <h3 className="text-white font-semibold text-base sm:text-lg mb-1 truncate">
                  {playlist.name}
                </h3>
                <p className="text-blue-100/70 text-xs sm:text-sm tabular-nums">
                  {playlist.videos.length} {playlist.videos.length === 1 ? 'track' : 'tracks'}
                </p>
              </div>
            ))}
            </div>
          </section>
        )}

        {/* Create Playlist Modal */}
        {showCreateModal && (
          <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="glass-surface rounded-2xl p-6 max-w-md w-full space-y-4">
              <h3 className="text-white text-xl font-bold">Create Playlist</h3>
              <input
                type="text"
                value={playlistName}
                onChange={(e) => setPlaylistName(e.target.value)}
                placeholder="Playlist name..."
                className="w-full bg-white/10 border border-blue-200/20 text-white px-4 py-2.5 rounded-xl text-base sm:text-sm outline-none focus:border-blue-300"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleCreatePlaylist();
                }}
              />
              <div className="flex gap-3">
                <button
                  onClick={handleCreatePlaylist}
                  className="flex-1 px-4 py-2.5 min-h-[40px] rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs font-semibold transition-colors"
                >
                  Create
                </button>
                <button
                  onClick={() => {
                    setShowCreateModal(false);
                    setPlaylistName('');
                  }}
                  className="flex-1 px-4 py-2.5 min-h-[40px] border border-blue-100/35 text-blue-100/85 hover:bg-blue-500/20 text-xs font-medium rounded-xl transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <ImportExportModal
        isOpen={importExportTab !== null}
        initialTab={importExportTab ?? 'import'}
        onClose={() => setImportExportTab(null)}
      />
    </div>
  );
};
