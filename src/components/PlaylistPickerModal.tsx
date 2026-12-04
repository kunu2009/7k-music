import React, { useMemo, useState } from 'react';
import { Playlist } from '@/types';
import { X, Library, Plus } from 'lucide-react';

interface PlaylistPickerModalProps {
  isOpen: boolean;
  playlists: Playlist[];
  onClose: () => void;
  onSelectPlaylist: (playlistId: string) => Promise<void>;
  onCreateAndAdd: (playlistName: string) => Promise<void>;
}

export const PlaylistPickerModal: React.FC<PlaylistPickerModalProps> = ({
  isOpen,
  playlists,
  onClose,
  onSelectPlaylist,
  onCreateAndAdd,
}) => {
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const sortedPlaylists = useMemo(
    () => [...playlists].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [playlists],
  );

  if (!isOpen) return null;

  const handleSelect = async (playlistId: string) => {
    setIsSubmitting(true);
    try {
      await onSelectPlaylist(playlistId);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreate = async () => {
    if (!newPlaylistName.trim()) return;

    setIsSubmitting(true);
    try {
      await onCreateAndAdd(newPlaylistName.trim());
      setNewPlaylistName('');
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center z-[70] p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#0b101d] border border-white/15 p-5 max-h-[82vh] overflow-hidden flex flex-col shadow-2xl"
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-white/20 mx-auto mb-3" />

        <div className="flex items-center justify-between mb-4">
          <h3 className="text-white text-lg font-semibold">Add to Playlist</h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center hover:bg-white/10 rounded-full transition-colors text-white/75"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mb-4 flex gap-2">
          <input
            type="text"
            value={newPlaylistName}
            onChange={(e) => setNewPlaylistName(e.target.value)}
            placeholder="New playlist name…"
            className="flex-1 bg-white/[0.06] border border-white/12 text-white placeholder-white/45 px-3.5 py-2.5 rounded-xl outline-none focus:border-white/35 text-sm"
            onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
            disabled={isSubmitting}
          />
          <button
            type="button"
            onClick={handleCreate}
            disabled={!newPlaylistName.trim() || isSubmitting}
            className="px-4 py-2.5 min-h-[42px] rounded-xl theme-primary-btn text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" />
            <span>Create</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
          {sortedPlaylists.length === 0 ? (
            <div className="text-center py-8">
              <Library className="w-9 h-9 text-white/30 mx-auto mb-2" />
              <p className="text-white/60 text-sm">No playlists yet</p>
            </div>
          ) : (
            sortedPlaylists.map((playlist) => (
              <button
                key={playlist.id}
                type="button"
                onClick={() => handleSelect(playlist.id)}
                disabled={isSubmitting}
                className="w-full text-left px-3.5 py-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.06] transition-colors disabled:opacity-50 flex items-center justify-between gap-3"
              >
                <span className="text-white font-medium text-sm truncate">{playlist.name}</span>
                <span className="text-white/50 text-xs tabular-nums shrink-0">
                  {playlist.videos.length} {playlist.videos.length === 1 ? 'track' : 'tracks'}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
