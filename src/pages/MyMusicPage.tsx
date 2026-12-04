import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpDown, Clock, Flame, Heart, Play, Plus, Search, Trash2, X } from 'lucide-react';
import { useFavorites, usePlaylists, useRecentlyPlayed } from '@/hooks/useStorage';
import { TopTrackEntry, YouTubeVideo } from '@/types';
import { usePlayer } from '@/context/PlayerContext';
import { VideoCard } from '@/components/VideoCard';
import { EmptyState } from '@/components/common';
import { PlaylistPickerModal } from '@/components/PlaylistPickerModal';
import { ImportExportModal } from '@/components/ImportExportModal';
import { OptimizedArtwork } from '@/components/OptimizedArtwork';
import { ArtworkKey } from '@/utils/artwork';
import { getTopTenTracks, TOP_TEN_PLAYLIST_ID } from '@/utils/wrappedStats';
import { triggerHaptic } from '@/utils/feedback';

type LibraryTab = 'playlists' | 'favorites' | 'recent';
const PLAYLIST_FALLBACK_ARTS: ArtworkKey[] = [
  'ipodWheel',
  'vinylSpin',
  'snoopyListen',
  'cobaltHalftone',
];

export function MyMusicPage() {
  const navigate = useNavigate();
  const { playlists, createPlaylist, deletePlaylist, addToPlaylist } = usePlaylists();
  const { favorites, addFavorite, removeFavorite, isFavorite } = useFavorites();
  const { recentlyPlayed } = useRecentlyPlayed();
  const { playVideo } = usePlayer();

  const [activeTab, setActiveTab] = useState<LibraryTab>('playlists');
  const [filterQuery, setFilterQuery] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showImportExport, setShowImportExport] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [selectedVideoForPlaylist, setSelectedVideoForPlaylist] = useState<YouTubeVideo | null>(
    null
  );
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

  const topTenVideos = topTenEntries.map((entry) => entry.video);

  const tabs: Array<{ id: LibraryTab; label: string; count: number }> = [
    { id: 'playlists', label: 'Playlists', count: playlists.length + 1 },
    { id: 'favorites', label: 'Favorites', count: favorites.length },
    { id: 'recent', label: 'Recent', count: recentlyPlayed.length },
  ];

  const normalizedFilter = filterQuery.trim().toLowerCase();

  const filteredPlaylists = useMemo(
    () =>
      normalizedFilter
        ? playlists.filter((p) => p.name.toLowerCase().includes(normalizedFilter))
        : playlists,
    [playlists, normalizedFilter]
  );

  const filteredFavorites = useMemo(
    () =>
      normalizedFilter
        ? favorites.filter(
            (v) =>
              v.title.toLowerCase().includes(normalizedFilter) ||
              v.channelTitle.toLowerCase().includes(normalizedFilter)
          )
        : favorites,
    [favorites, normalizedFilter]
  );

  const filteredRecent = useMemo(
    () =>
      normalizedFilter
        ? recentlyPlayed.filter(
            (v) =>
              v.title.toLowerCase().includes(normalizedFilter) ||
              v.channelTitle.toLowerCase().includes(normalizedFilter)
          )
        : recentlyPlayed,
    [recentlyPlayed, normalizedFilter]
  );

  const handlePlayPlaylist = (videos: YouTubeVideo[]) => {
    if (videos.length > 0) {
      triggerHaptic('medium');
      playVideo(videos[0], videos);
    }
  };

  const handleCreatePlaylist = async () => {
    if (!newPlaylistName.trim()) return;
    triggerHaptic('light');
    await createPlaylist(newPlaylistName.trim());
    setNewPlaylistName('');
    setShowCreateModal(false);
  };

  const handleFavorite = async (video: YouTubeVideo) => {
    if (isFavorite(video.id)) {
      await removeFavorite(video.id);
    } else {
      await addFavorite(video);
    }
  };

  return (
    <div className="app-page px-4 sm:px-6 pt-4 md:pt-7">
      <div className="max-w-7xl mx-auto min-w-0 space-y-6">
        {/* Clean Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Library
            </h1>
            <p className="text-xs text-white/50 tabular-nums mt-0.5">
              {playlists.length} playlists · {favorites.length} liked · {recentlyPlayed.length} recent
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setShowImportExport(true);
              }}
              aria-label="Import or Export playlists"
              className="h-10 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white/85 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <ArrowUpDown className="w-3.5 h-3.5" style={{ color: 'var(--theme-primary)' }} />
              <span className="hidden sm:inline">Import / Export</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setShowCreateModal(true);
              }}
              className="theme-primary-btn h-10 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition-transform whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>New</span>
            </button>
          </div>
        </div>

        {/* Segmented Tabs + Quick Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-white/[0.06] self-start max-w-full overflow-x-auto scrollbar-hide">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveTab(tab.id);
                  }}
                  className={`px-3.5 py-1.5 min-h-[36px] rounded-full text-xs font-semibold transition-all whitespace-nowrap tabular-nums shrink-0 ${
                    active ? 'theme-chip-active' : 'text-white/65 hover:text-white'
                  }`}
                >
                  {tab.label} · {tab.count}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64 flex items-center rounded-full bg-white/[0.06] border border-white/10 focus-within:border-[rgba(var(--theme-primary-rgb),0.55)] transition-colors">
            <Search className="w-3.5 h-3.5 text-white/50 ml-3.5 shrink-0" />
            <input
              type="search"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder={`Filter ${activeTab}…`}
              aria-label="Filter library"
              className="flex-1 min-w-0 bg-transparent text-white placeholder-white/45 py-2 px-2.5 outline-none text-sm"
            />
            {filterQuery && (
              <button
                type="button"
                onClick={() => setFilterQuery('')}
                aria-label="Clear filter"
                className="w-9 h-9 inline-flex items-center justify-center text-white/55 hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Playlists Grid (Minimalist Artwork Collages) */}
        {activeTab === 'playlists' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
            {/* Smart Top 10 Chart Card */}
            {(!normalizedFilter || 'top 10'.includes(normalizedFilter)) && (
              <div
                onClick={() => {
                  triggerHaptic('light');
                  navigate(`/playlists/${TOP_TEN_PLAYLIST_ID}`);
                }}
                className="group relative flex items-center gap-3.5 p-3 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] active:scale-[0.98] transition-all cursor-pointer min-w-0"
                style={{
                  boxShadow: 'inset 0 0 0 1px rgba(var(--theme-primary-rgb), 0.28)',
                }}
              >
                <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-white/10 shrink-0">
                  {topTenEntries[0]?.video.thumbnails.medium ? (
                    <img
                      src={topTenEntries[0].video.thumbnails.medium}
                      alt="Top 10"
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <OptimizedArtwork art="vinylSpin" className="w-full h-full" />
                  )}
                  <span
                    className="absolute bottom-1 right-1 w-5 h-5 rounded-md bg-black/80 inline-flex items-center justify-center"
                    style={{ color: 'var(--theme-primary)' }}
                  >
                    <Flame className="w-3 h-3" />
                  </span>
                </div>

                <div className="flex-1 min-w-0">
                  <h3 className="font-display text-white font-bold text-base truncate">Top 10</h3>
                  <p className="text-xs text-white/60 tabular-nums mt-0.5 truncate">
                    {topTenEntries.length > 0
                      ? `${topTenEntries.length} tracks · ${topTenEntries[0].plays} plays`
                      : 'Play tracks to rank'}
                  </p>
                </div>

                {topTenVideos.length > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePlayPlaylist(topTenVideos);
                    }}
                    aria-label="Play Top 10"
                    className="theme-primary-btn w-10 h-10 rounded-full inline-flex items-center justify-center shrink-0 active:scale-90 transition-transform"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                )}
              </div>
            )}

            {filteredPlaylists.map((playlist, idx) => {
              const collageTracks = playlist.videos.slice(0, 4);
              return (
                <div
                  key={playlist.id}
                  onClick={() => {
                    triggerHaptic('light');
                    navigate(`/playlists/${playlist.id}`);
                  }}
                  className="group flex items-center gap-3.5 p-3 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] active:scale-[0.98] transition-all cursor-pointer min-w-0"
                >
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-white/10 shrink-0">
                    {collageTracks.length >= 4 ? (
                      <div className="grid grid-cols-2 grid-rows-2 w-full h-full">
                        {collageTracks.map((v) => (
                          <img
                            key={v.id}
                            src={
                              v.thumbnails.medium ||
                              `/api/youtube?action=cover&id=${encodeURIComponent(v.id)}`
                            }
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ))}
                      </div>
                    ) : playlist.videos[0]?.thumbnails.medium ? (
                      <img
                        src={playlist.videos[0].thumbnails.medium}
                        alt={playlist.name}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <OptimizedArtwork
                        art={PLAYLIST_FALLBACK_ARTS[idx % PLAYLIST_FALLBACK_ARTS.length]}
                        className="w-full h-full"
                      />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <h3 className="font-display text-white font-semibold text-base truncate">
                      {playlist.name}
                    </h3>
                    <p className="text-xs text-white/55 tabular-nums mt-0.5">
                      {playlist.videos.length} {playlist.videos.length === 1 ? 'track' : 'tracks'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {playlist.videos.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePlayPlaylist(playlist.videos);
                        }}
                        aria-label={`Play ${playlist.name}`}
                        className="theme-primary-btn w-10 h-10 rounded-full inline-flex items-center justify-center active:scale-90 transition-transform"
                      >
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerHaptic('light');
                        void deletePlaylist(playlist.id);
                      }}
                      aria-label={`Delete ${playlist.name}`}
                      className="w-10 h-10 rounded-full hover:bg-rose-500/20 text-white/45 hover:text-rose-300 inline-flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Favorites Tab */}
        {activeTab === 'favorites' &&
          (filteredFavorites.length === 0 ? (
            <EmptyState
              icon={<Heart className="w-11 h-11" />}
              title={normalizedFilter ? 'No matching favorites' : 'No favorites yet'}
              description="Tap the heart icon on any track to save it here."
            />
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-white/55 tabular-nums">
                  {filteredFavorites.length} liked tracks
                </span>
                <button
                  type="button"
                  onClick={() => handlePlayPlaylist(filteredFavorites)}
                  className="theme-primary-btn h-9 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Play All</span>
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-4">
                {filteredFavorites.map((video) => (
                  <VideoCard
                    key={video.id}
                    video={video}
                    onPlay={(v) => playVideo(v, filteredFavorites)}
                    onFavorite={handleFavorite}
                    isFavorite={isFavorite(video.id)}
                    onAddToPlaylist={(v) => setSelectedVideoForPlaylist(v)}
                  />
                ))}
              </div>
            </div>
          ))}

        {/* Recent Tab */}
        {activeTab === 'recent' &&
          (filteredRecent.length === 0 ? (
            <EmptyState
              icon={<Clock className="w-11 h-11" />}
              title={normalizedFilter ? 'No matching history' : 'No listening history yet'}
              description="Tracks you play appear here."
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-4">
              {filteredRecent.map((video) => (
                <VideoCard
                  key={video.id}
                  video={video}
                  onPlay={(v) => playVideo(v, filteredRecent)}
                  onFavorite={handleFavorite}
                  isFavorite={isFavorite(video.id)}
                  onAddToPlaylist={(v) => setSelectedVideoForPlaylist(v)}
                />
              ))}
            </div>
          ))}

        {/* Create Playlist Modal */}
        {showCreateModal && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="glass-surface rounded-2xl p-6 max-w-sm w-full space-y-4">
              <h3 className="font-display text-white text-lg font-bold">New Playlist</h3>
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleCreatePlaylist();
                }}
                placeholder="Playlist name"
                autoFocus
                className="w-full bg-white/[0.08] border border-white/15 text-white placeholder-white/40 px-3.5 py-2.5 rounded-xl outline-none focus:border-[rgba(var(--theme-primary-rgb),0.6)] text-base sm:text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setNewPlaylistName('');
                  }}
                  className="px-4 py-2 min-h-[40px] rounded-full text-xs font-medium text-white/75 hover:bg-white/10 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleCreatePlaylist()}
                  className="theme-primary-btn px-5 py-2 min-h-[40px] rounded-full text-xs font-bold transition-transform active:scale-95"
                >
                  Create
                </button>
              </div>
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

        <ImportExportModal
          isOpen={showImportExport}
          initialTab="import"
          onClose={() => setShowImportExport(false)}
        />
      </div>
    </div>
  );
}
