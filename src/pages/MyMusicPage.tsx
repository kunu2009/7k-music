import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpDown, Clock, Flame, Heart, Play, Plus, Trash2 } from 'lucide-react';
import { useFavorites, usePlaylists, useRecentlyPlayed } from '@/hooks/useStorage';
import { TopTrackEntry, YouTubeVideo } from '@/types';
import { usePlayer } from '@/context/PlayerContext';
import { VideoCard } from '@/components/VideoCard';
import { EmptyState } from '@/components/common';
import { PlaylistPickerModal } from '@/components/PlaylistPickerModal';
import { ImportExportModal } from '@/components/ImportExportModal';
import { OptimizedArtwork } from '@/components/OptimizedArtwork';
import { SectionBackdrop } from '@/components/SectionBackdrop';
import { ArtworkKey } from '@/utils/artwork';
import { getTopTenTracks, TOP_TEN_PLAYLIST_ID } from '@/utils/wrappedStats';

type LibraryTab = 'playlists' | 'favorites' | 'recent';
const PLAYLIST_FALLBACK_ARTS: ArtworkKey[] = ['ipodWheel', 'vinylSpin', 'snoopyListen', 'cobaltHalftone'];

export function MyMusicPage() {
  const navigate = useNavigate();
  const { playlists, createPlaylist, deletePlaylist, addToPlaylist } = usePlaylists();
  const { favorites, addFavorite, removeFavorite, isFavorite } = useFavorites();
  const { recentlyPlayed } = useRecentlyPlayed();
  const { playVideo } = usePlayer();

  const [activeTab, setActiveTab] = useState<LibraryTab>('playlists');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showImportExport, setShowImportExport] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [selectedVideoForPlaylist, setSelectedVideoForPlaylist] = useState<YouTubeVideo | null>(null);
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

  const handlePlayPlaylist = (videos: YouTubeVideo[]) => {
    if (videos.length > 0) {
      playVideo(videos[0], videos);
    }
  };

  const handleCreatePlaylist = async () => {
    if (!newPlaylistName.trim()) return;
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
    <div className="app-page px-3.5 sm:px-6 pt-4 md:pt-7">
      <div className="max-w-7xl mx-auto min-w-0 space-y-5 sm:space-y-6">
        {/* Header & Segmented Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Library</h1>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl glass-surface max-w-full overflow-x-auto scrollbar-hide">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-2.5 sm:px-3.5 py-1.5 min-h-[36px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap tabular-nums shrink-0 ${
                    activeTab === tab.id
                      ? 'bg-blue-100 text-slate-950 font-semibold'
                      : 'text-blue-100/75 hover:text-white'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              ))}
            </div>

            {activeTab === 'playlists' && (
              <>
                <button
                  type="button"
                  onClick={() => setShowImportExport(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl glass-surface hover:bg-white/15 text-blue-100 hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  <ArrowUpDown className="w-4 h-4" />
                  <span>Import / Export</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[40px] rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>New</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Cozy Listening Corner Artwork Banner */}
        <section className="relative overflow-hidden glass-surface rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 border border-blue-200/18">
          <SectionBackdrop
            art="snoopyListen"
            priority
            objectPosition="center 38%"
            imageOpacityClass="opacity-[0.34]"
            scrimClassName="bg-gradient-to-r from-[#050b1b]/94 via-[#091536]/78 to-[#07122b]/86"
          />
          <div className="relative z-[1] flex items-center gap-3.5 min-w-0">
            <OptimizedArtwork
              art="snoopyListen"
              priority
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl border border-blue-200/25 shrink-0 shadow-lg"
            />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-white truncate">
                Your Listening Room
              </h2>
              <p className="text-xs text-blue-100/75 tabular-nums mt-0.5 truncate">
                {playlists.length} playlists · {favorites.length} favorites · {recentlyPlayed.length} recent
              </p>
            </div>
          </div>

          {(favorites.length > 0 || recentlyPlayed.length > 0) && (
            <button
              type="button"
              onClick={() => {
                const list = favorites.length > 0 ? favorites : recentlyPlayed;
                if (list.length > 0) playVideo(list[0], list);
              }}
              className="relative z-[1] inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 fill-slate-950" />
              <span>{favorites.length > 0 ? 'Play Favorites' : 'Replay Recent'}</span>
            </button>
          )}
        </section>

        {/* Playlists Tab */}
        {activeTab === 'playlists' && (
          <section className="relative overflow-hidden rounded-3xl border border-blue-200/16 bg-[#071026]/55 p-4 sm:p-6">
            <SectionBackdrop
              art="ipodWheel"
              imageOpacityClass="opacity-[0.22]"
              scrimClassName="bg-gradient-to-br from-[#050b1b]/92 via-[#07112a]/80 to-[#050b1c]/90"
            />
            <div className="relative z-[1]">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
                {/* Auto-Ranked Smart Top 10 Playlist */}
                <div
                  onClick={() => navigate(`/playlists/${TOP_TEN_PLAYLIST_ID}`)}
                  className="glass-surface rounded-2xl p-3.5 sm:p-4 cursor-pointer interactive-lift flex items-center gap-3 sm:gap-4 group min-w-0 border border-emerald-300/25"
                >
                  <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden bg-emerald-500/15 flex items-center justify-center shrink-0">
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
                    <span className="absolute bottom-1 right-1 w-5 h-5 rounded-md bg-slate-950/85 text-emerald-300 inline-flex items-center justify-center">
                      <Flame className="w-3 h-3" />
                    </span>
                  </div>

                  <div className="flex-1 min-w-0">
                    <h3 className="text-white font-semibold text-base truncate">Top 10</h3>
                    <p className="text-emerald-200/80 text-xs tabular-nums mt-0.5 truncate">
                      {topTenEntries.length > 0
                        ? `Auto-ranked · ${topTenEntries.length} ${topTenEntries.length === 1 ? 'track' : 'tracks'} · #1 (${topTenEntries[0].plays} ${topTenEntries[0].plays === 1 ? 'play' : 'plays'})`
                        : 'Auto-ranked · Play songs to build chart'}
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
                      className="min-h-[40px] min-w-[40px] rounded-xl bg-emerald-300 hover:bg-white text-slate-950 inline-flex items-center justify-center transition-colors shrink-0"
                    >
                      <Play className="w-4 h-4 fill-slate-950 ml-0.5" />
                    </button>
                  )}
                </div>

                {playlists.map((playlist, idx) => (
                  <div
                    key={playlist.id}
                    onClick={() => navigate(`/playlists/${playlist.id}`)}
                    className="glass-surface rounded-2xl p-3.5 sm:p-4 cursor-pointer interactive-lift flex items-center gap-3 sm:gap-4 group min-w-0"
                  >
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden bg-blue-500/15 flex items-center justify-center shrink-0">
                      {playlist.videos[0]?.thumbnails.medium ? (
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
                      <h3 className="text-white font-semibold text-base truncate">{playlist.name}</h3>
                      <p className="text-blue-100/65 text-xs tabular-nums mt-0.5">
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
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-blue-100 hover:bg-white text-slate-950 inline-flex items-center justify-center transition-colors"
                        >
                          <Play className="w-4 h-4 fill-slate-950 ml-0.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deletePlaylist(playlist.id);
                        }}
                        aria-label={`Delete ${playlist.name}`}
                        className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-rose-500/20 text-blue-100/65 hover:text-rose-300 inline-flex items-center justify-center transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Favorites Tab */}
        {activeTab === 'favorites' && (
          <section className="relative overflow-hidden rounded-3xl border border-blue-200/16 bg-[#071026]/55 p-4 sm:p-6">
            <SectionBackdrop
              art="vinylSpin"
              imageOpacityClass="opacity-[0.24]"
              scrimClassName="bg-gradient-to-br from-[#050b1b]/92 via-[#07112a]/80 to-[#050b1c]/90"
            />
            <div className="relative z-[1]">
              {favorites.length === 0 ? (
                <EmptyState
                  icon={<Heart className="w-11 h-11" />}
                  title="No favorites yet"
                  description="Tap the heart icon on any track to save it here."
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
                  {favorites.map((video) => (
                    <VideoCard
                      key={video.id}
                      video={video}
                      onPlay={(v) => playVideo(v, favorites)}
                      onFavorite={handleFavorite}
                      isFavorite={isFavorite(video.id)}
                      onAddToPlaylist={(v) => setSelectedVideoForPlaylist(v)}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Recent Tab */}
        {activeTab === 'recent' && (
          <section className="relative overflow-hidden rounded-3xl border border-blue-200/16 bg-[#071026]/55 p-4 sm:p-6">
            <SectionBackdrop
              art="midnightCollage"
              objectPosition="center 22%"
              imageOpacityClass="opacity-[0.24]"
              scrimClassName="bg-gradient-to-br from-[#050b1b]/92 via-[#07112a]/80 to-[#050b1c]/90"
            />
            <div className="relative z-[1]">
              {recentlyPlayed.length === 0 ? (
                <EmptyState
                  icon={<Clock className="w-11 h-11" />}
                  title="No listening history yet"
                  description="Tracks you play appear here for quick replay."
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
                  {recentlyPlayed.map((video) => (
                    <VideoCard
                      key={video.id}
                      video={video}
                      onPlay={(v) => playVideo(v, recentlyPlayed)}
                      onFavorite={handleFavorite}
                      isFavorite={isFavorite(video.id)}
                      onAddToPlaylist={(v) => setSelectedVideoForPlaylist(v)}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Create Playlist Modal */}
        {showCreateModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="glass-surface rounded-2xl p-6 max-w-sm w-full space-y-4">
              <h3 className="text-white text-lg font-semibold">New Playlist</h3>
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleCreatePlaylist();
                }}
                placeholder="Playlist name"
                autoFocus
                className="w-full bg-white/10 border border-blue-200/20 text-white placeholder-blue-100/45 px-3.5 py-2.5 rounded-xl outline-none focus:border-blue-300 text-base sm:text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setNewPlaylistName('');
                  }}
                  className="px-4 py-2 min-h-[40px] rounded-xl text-xs font-medium text-blue-100/80 hover:bg-white/10 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleCreatePlaylist()}
                  className="px-4 py-2 min-h-[40px] rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs font-semibold transition-colors"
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
