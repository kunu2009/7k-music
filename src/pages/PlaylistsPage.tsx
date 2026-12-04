import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePlaylists } from '@/hooks/useStorage';
import { usePlayer } from '@/context/PlayerContext';
import { LoadingSpinner } from '@/components/common';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Copy,
  Flame,
  Pencil,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { Playlist, TopTrackEntry } from '@/types';
import { ImportExportModal } from '@/components/ImportExportModal';
import { OptimizedArtwork } from '@/components/OptimizedArtwork';
import { ArtworkKey } from '@/utils/artwork';
import { getTopTenTracks, TOP_TEN_PLAYLIST_ID } from '@/utils/wrappedStats';
import { triggerHaptic } from '@/utils/feedback';

const FALLBACK_ARTS: ArtworkKey[] = ['ipodWheel', 'vinylSpin', 'snoopyListen', 'cobaltHalftone'];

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
  const [renamingPlaylist, setRenamingPlaylist] = useState<Playlist | null>(null);
  const [renameValue, setRenameValue] = useState('');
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

  const handleConfirmRename = async () => {
    if (!renamingPlaylist) return;
    const nextName = renameValue.trim();
    if (nextName && nextName !== renamingPlaylist.name) {
      await renamePlaylist(renamingPlaylist.id, nextName);
    }
    setRenamingPlaylist(null);
    setRenameValue('');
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

  const handleDragStart = (playlistId: string) => setDraggingId(playlistId);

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
    <div className="app-page px-4 sm:px-6 pt-4 md:pt-7">
      <div className="max-w-7xl mx-auto min-w-0 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Playlists
            </h1>
            <p className="text-white/55 text-xs sm:text-sm mt-0.5 tabular-nums">
              {orderedPlaylists.length + 1} collections
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setImportExportTab('import')}
              className="px-3.5 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white/85 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <ArrowUpDown className="w-3.5 h-3.5" style={{ color: 'var(--theme-primary)' }} />
              <span>Import / Export</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="theme-primary-btn px-4 h-10 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>New</span>
            </button>
          </div>
        </div>

        {loading ? (
          <LoadingSpinner size="lg" text="Loading playlists…" />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
            {/* Smart Auto-Ranked Top 10 Card */}
            <div
              onClick={() => navigate(`/playlists/${TOP_TEN_PLAYLIST_ID}`)}
              className="rounded-2xl p-4 bg-white/[0.05] hover:bg-white/[0.10] transition-all cursor-pointer group min-w-0"
              style={{ boxShadow: 'inset 0 0 0 1px rgba(var(--theme-primary-rgb), 0.28)' }}
            >
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Flame className="w-5 h-5" style={{ color: 'var(--theme-primary)' }} />
                  <span
                    className="text-xs font-semibold"
                    style={{ color: 'var(--theme-primary)' }}
                  >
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
                    className="theme-primary-btn w-9 h-9 rounded-full inline-flex items-center justify-center"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                )}
              </div>
              <h3 className="font-display text-white font-bold text-base truncate">Top 10</h3>
              <p className="text-white/55 text-xs tabular-nums truncate mt-0.5">
                {topTenEntries.length > 0
                  ? `${topTenEntries.length} tracks · #1 ${topTenEntries[0].video.title}`
                  : 'Play songs to rank your top 10'}
              </p>
            </div>

            {orderedPlaylists.map((playlist, idx) => (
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
                className={`rounded-2xl p-4 bg-white/[0.05] hover:bg-white/[0.10] transition-all cursor-grab active:cursor-grabbing group min-w-0 ${
                  dragOverId === playlist.id ? 'ring-2 ring-white/50' : ''
                } ${draggingId === playlist.id ? 'opacity-60' : ''}`}
              >
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-white/10 shrink-0">
                    {playlist.videos[0]?.thumbnails.medium ? (
                      <img
                        src={playlist.videos[0].thumbnails.medium}
                        alt={playlist.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <OptimizedArtwork
                        art={FALLBACK_ARTS[idx % FALLBACK_ARTS.length]}
                        className="w-full h-full"
                      />
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void movePlaylistByStep(playlist.id, -1);
                      }}
                      disabled={orderedPlaylists[0]?.id === playlist.id}
                      className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-white/10 disabled:opacity-35"
                      aria-label="Move playlist up"
                    >
                      <ArrowUp className="w-4 h-4 text-white/80" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void movePlaylistByStep(playlist.id, 1);
                      }}
                      disabled={orderedPlaylists[orderedPlaylists.length - 1]?.id === playlist.id}
                      className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-white/10 disabled:opacity-35"
                      aria-label="Move playlist down"
                    >
                      <ArrowDown className="w-4 h-4 text-white/80" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenamingPlaylist(playlist);
                        setRenameValue(playlist.name);
                      }}
                      className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-white/10"
                      aria-label="Rename playlist"
                    >
                      <Pencil className="w-4 h-4 text-white/80" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void duplicatePlaylist(playlist.id);
                      }}
                      className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-white/10"
                      aria-label="Duplicate playlist"
                    >
                      <Copy className="w-4 h-4 text-white/80" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerHaptic('light');
                        void deletePlaylist(playlist.id);
                      }}
                      className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-rose-500/20 text-white/75 hover:text-rose-300"
                      aria-label="Delete playlist"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <h3 className="font-display text-white font-semibold text-base truncate">
                  {playlist.name}
                </h3>
                <p className="text-white/55 text-xs tabular-nums mt-0.5">
                  {playlist.videos.length} {playlist.videos.length === 1 ? 'track' : 'tracks'}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Create Playlist Modal */}
        {showCreateModal && (
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="glass-surface rounded-2xl p-6 max-w-sm w-full space-y-4">
              <h3 className="font-display text-white text-lg font-bold">New Playlist</h3>
              <input
                type="text"
                value={playlistName}
                onChange={(e) => setPlaylistName(e.target.value)}
                placeholder="Playlist name…"
                className="w-full bg-white/[0.08] border border-white/15 text-white px-4 py-2.5 rounded-xl text-base sm:text-sm outline-none focus:border-[rgba(var(--theme-primary-rgb),0.6)]"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleCreatePlaylist();
                }}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setPlaylistName('');
                  }}
                  className="px-4 py-2 min-h-[40px] rounded-full text-xs font-medium text-white/75 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleCreatePlaylist()}
                  className="theme-primary-btn px-5 py-2 min-h-[40px] rounded-full text-xs font-bold"
                >
                  Create
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Rename Playlist Modal */}
        {renamingPlaylist && (
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="glass-surface rounded-2xl p-6 max-w-sm w-full space-y-4">
              <h3 className="font-display text-white text-lg font-bold">Rename Playlist</h3>
              <input
                type="text"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                placeholder="Playlist name…"
                className="w-full bg-white/[0.08] border border-white/15 text-white px-4 py-2.5 rounded-xl text-base sm:text-sm outline-none focus:border-[rgba(var(--theme-primary-rgb),0.6)]"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleConfirmRename();
                }}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRenamingPlaylist(null);
                    setRenameValue('');
                  }}
                  className="px-4 py-2 min-h-[40px] rounded-full text-xs font-medium text-white/75 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmRename()}
                  className="theme-primary-btn px-5 py-2 min-h-[40px] rounded-full text-xs font-bold"
                >
                  Save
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
