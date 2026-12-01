import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ClipboardCopy,
  Download,
  FileSpreadsheet,
  FileText,
  Link2,
  Music2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { Playlist } from '@/types';
import { useFavorites, usePlaylists } from '@/hooks/useStorage';
import {
  copyPlaylistTracklist,
  exportFullLibraryBackup,
  exportPlaylistAsCsv,
  exportPlaylistAsJson,
  exportPlaylistAsM3u,
  importFromFileOrText,
  importPlaylistByUrl,
  ImportedPlaylistBundle,
} from '@/utils/importExport';
import { ingestTasteSignalsFromTracks } from '@/utils/personalization';
import { emitAppNotice } from '@/utils/appNotice';
import { getTopTenTracks, TOP_TEN_PLAYLIST_ID } from '@/utils/wrappedStats';

interface ImportExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'import' | 'export';
  initialPlaylistId?: string;
}

export const ImportExportModal: React.FC<ImportExportModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'import',
  initialPlaylistId,
}) => {
  const { playlists, createPlaylistWithTracks } = usePlaylists();
  const { favorites, addFavorite } = useFavorites();

  const [tab, setTab] = useState<'import' | 'export'>(initialTab);
  const [importMode, setImportMode] = useState<'url' | 'file'>('url');
  const [urlInput, setUrlInput] = useState('');
  const [rawTextInput, setRawTextInput] = useState('');
  const [customName, setCustomName] = useState('');
  const [teachAlgorithm, setTeachAlgorithm] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);

  const [exportTargetId, setExportTargetId] = useState<string>('full-backup');
  const [copiedId, setCopiedId] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setStatusError(null);
    setStatusSuccess(null);
    if (initialPlaylistId) {
      setExportTargetId(initialPlaylistId);
    } else if (initialTab === 'export' && playlists.length > 0) {
      setExportTargetId(playlists[0].id);
    } else {
      setExportTargetId('full-backup');
    }
    // Only reset modal state when opening or changing requested initial target
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTab, initialPlaylistId]);

  if (!isOpen) return null;

  const commitImportedBundle = async (bundle: ImportedPlaylistBundle) => {
    const resolvedName = customName.trim() || bundle.name || 'Imported Playlist';
    let createdCount = 0;
    let playlistCount = 0;
    const collectedForTaste = [...bundle.tracks];

    if (bundle.tracks.length > 0) {
      await createPlaylistWithTracks(resolvedName, bundle.tracks);
      createdCount += bundle.tracks.length;
      playlistCount += 1;
    }

    if (bundle.extraPlaylists && bundle.extraPlaylists.length > 0) {
      for (const extra of bundle.extraPlaylists) {
        if (extra.videos.length > 0) {
          await createPlaylistWithTracks(extra.name, extra.videos);
          createdCount += extra.videos.length;
          playlistCount += 1;
          collectedForTaste.push(...extra.videos);
        }
      }
    }

    let restoredFavorites = 0;
    if (bundle.favorites && bundle.favorites.length > 0) {
      for (const fav of bundle.favorites.slice(0, 60)) {
        await addFavorite(fav);
        restoredFavorites += 1;
      }
      collectedForTaste.push(...bundle.favorites);
    }

    if (teachAlgorithm && collectedForTaste.length > 0) {
      ingestTasteSignalsFromTracks(collectedForTaste);
    }

    const unmatchedNote =
      bundle.unresolvedCount > 0 ? ` (${bundle.unresolvedCount} unmatched)` : '';
    const tasteNote =
      bundle.tasteProfile || (teachAlgorithm && collectedForTaste.length > 0)
        ? ' · Taste Profile updated'
        : '';

    let msg: string;
    if (playlistCount > 1) {
      msg = `Restored ${createdCount} songs across ${playlistCount} playlists${
        restoredFavorites > 0 ? ` and ${restoredFavorites} favorites` : ''
      }${tasteNote}.`;
    } else if (createdCount > 0) {
      msg = `Imported ${createdCount} songs into "${resolvedName}"${unmatchedNote}${
        restoredFavorites > 0 ? ` + ${restoredFavorites} favorites` : ''
      }${tasteNote}.`;
    } else if (bundle.tasteProfile || restoredFavorites > 0) {
      msg = `Restored${restoredFavorites > 0 ? ` ${restoredFavorites} favorites` : ' library backup'}${tasteNote}.`;
    } else {
      msg = `Imported "${resolvedName}".`;
    }

    setStatusSuccess(msg);
    emitAppNotice(msg);
    setUrlInput('');
    setRawTextInput('');
    setCustomName('');
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || busy) return;
    setBusy(true);
    setStatusError(null);
    setStatusSuccess(null);

    try {
      const bundle = await importPlaylistByUrl(urlInput);
      await commitImportedBundle(bundle);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to import playlist URL.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportTextOrFile = async (textOverride?: string, suggestedName?: string) => {
    const payload = (textOverride ?? rawTextInput).trim();
    if (!payload || busy) return;
    setBusy(true);
    setStatusError(null);
    setStatusSuccess(null);

    try {
      const bundle = await importFromFileOrText(
        payload,
        suggestedName || customName.trim() || 'Imported Playlist'
      );
      await commitImportedBundle(bundle);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to import tracks.');
    } finally {
      setBusy(false);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setRawTextInput(content.slice(0, 80000));
      if (!customName.trim() && baseName) {
        setCustomName(baseName);
      }
      await handleImportTextOrFile(content, baseName || 'Imported Playlist');
    } catch {
      setStatusError('Could not read the selected file.');
    } finally {
      e.target.value = '';
    }
  };

  const topTenVideos = getTopTenTracks().map((item) => item.video);
  const selectedPlaylistForExport: Playlist | null =
    exportTargetId === TOP_TEN_PLAYLIST_ID
      ? {
          id: TOP_TEN_PLAYLIST_ID,
          name: 'Top 10',
          videos: topTenVideos,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }
      : exportTargetId === 'favorites'
        ? {
            id: 'favorites',
            name: 'Liked Songs',
            videos: favorites,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }
        : playlists.find((p) => p.id === exportTargetId) || null;

  const handleCopyTracklist = async () => {
    if (!selectedPlaylistForExport || selectedPlaylistForExport.videos.length === 0) return;
    await copyPlaylistTracklist(selectedPlaylistForExport);
    setCopiedId(true);
    emitAppNotice(`Copied ${selectedPlaylistForExport.videos.length} tracks to clipboard`);
    window.setTimeout(() => setCopiedId(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3.5 sm:p-4">
      <div className="glass-surface rounded-3xl border border-blue-200/20 max-w-lg w-full max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-blue-200/12">
          <div className="flex items-center gap-2.5">
            <Music2 className="w-5 h-5 text-blue-200" />
            <h2 className="text-base sm:text-lg font-bold text-white">Import & Export Music</h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close import and export modal"
            className="w-9 h-9 rounded-full hover:bg-white/10 inline-flex items-center justify-center text-blue-100/75 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3 flex items-center gap-2 border-b border-blue-200/10 pb-3">
          <button
            type="button"
            onClick={() => {
              setTab('import');
              setStatusError(null);
            }}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'import'
                ? 'bg-blue-100 text-slate-950'
                : 'bg-white/5 text-blue-100/80 hover:bg-white/10'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Playlists & Taste</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('export');
              setStatusError(null);
            }}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'export'
                ? 'bg-blue-100 text-slate-950'
                : 'bg-white/5 text-blue-100/80 hover:bg-white/10'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export & Backup</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'import' ? (
            <>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/5 border border-blue-200/12 w-full">
                <button
                  type="button"
                  onClick={() => setImportMode('url')}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                    importMode === 'url'
                      ? 'bg-blue-400/25 text-white'
                      : 'text-blue-100/70 hover:text-white'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Spotify / YouTube URL</span>
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('file')}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                    importMode === 'file'
                      ? 'bg-blue-400/25 text-white'
                      : 'text-blue-100/70 hover:text-white'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>CSV / JSON / Song List</span>
                </button>
              </div>

              {importMode === 'url' ? (
                <form onSubmit={handleImportUrl} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-blue-100/80 mb-1.5">
                      Public Playlist or Album Link
                    </label>
                    <input
                      type="url"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="https://open.spotify.com/playlist/... or youtube.com/playlist?list=..."
                      className="w-full rounded-xl bg-white/8 border border-blue-200/20 px-3.5 py-2.5 text-sm text-white placeholder:text-blue-100/40 outline-none focus:border-blue-300"
                      required
                    />
                    <p className="text-[11px] text-blue-100/55 mt-1.5">
                      Supports Public Spotify playlists/albums, YouTube & YouTube Music playlists, and Apple Music playlists.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-blue-100/80 mb-1.5">
                      Playlist Name (optional)
                    </label>
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="Auto-detected from playlist link"
                      className="w-full rounded-xl bg-white/8 border border-blue-200/20 px-3.5 py-2 text-sm text-white placeholder:text-blue-100/40 outline-none focus:border-blue-300"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 rounded-xl border border-blue-200/12 bg-white/5 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={teachAlgorithm}
                      onChange={(e) => setTeachAlgorithm(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-blue-300 shrink-0"
                    />
                    <div className="text-xs leading-relaxed">
                      <span className="font-semibold text-white inline-flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5 text-blue-200" />
                        Personalize Home feed from these songs
                      </span>
                      <p className="text-blue-100/60 mt-0.5">
                        Adds imported artists and tracks to your Taste Profile automatically.
                      </p>
                    </div>
                  </label>

                  <button
                    type="submit"
                    disabled={busy || !urlInput.trim()}
                    className="w-full min-h-[44px] rounded-xl bg-blue-100 hover:bg-white text-slate-950 font-semibold text-sm transition-colors disabled:opacity-50"
                  >
                    {busy ? 'Matching songs…' : 'Fetch & Import Playlist'}
                  </button>
                </form>
              ) : (
                <div className="space-y-3">
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv,.json,.m3u,.m3u8,.txt"
                      onChange={(e) => void handleFilePick(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full py-3 px-4 rounded-xl border border-dashed border-blue-200/30 bg-white/5 hover:bg-white/10 text-xs font-medium text-blue-100 flex items-center justify-center gap-2 transition-colors"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Upload Exportify CSV, Google Takeout CSV, Spotify JSON, M3U, or 7K Backup</span>
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-blue-100/80 mb-1.5">
                      Or Paste Songs (one per line: Song - Artist)
                    </label>
                    <textarea
                      value={rawTextInput}
                      onChange={(e) => setRawTextInput(e.target.value)}
                      rows={4}
                      placeholder={'Blinding Lights - The Weeknd\nBirds of a Feather - Billie Eilish\nLevitating - Dua Lipa'}
                      className="w-full rounded-xl bg-white/8 border border-blue-200/20 px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder:text-blue-100/40 outline-none focus:border-blue-300"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-blue-100/80 mb-1.5">
                      Playlist Name
                    </label>
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="Imported Playlist"
                      className="w-full rounded-xl bg-white/8 border border-blue-200/20 px-3.5 py-2 text-sm text-white placeholder:text-blue-100/40 outline-none focus:border-blue-300"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 rounded-xl border border-blue-200/12 bg-white/5 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={teachAlgorithm}
                      onChange={(e) => setTeachAlgorithm(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-blue-300 shrink-0"
                    />
                    <span className="text-xs text-blue-100/80">
                      Also add imported artists & songs to my Home Taste Profile
                    </span>
                  </label>

                  <button
                    type="button"
                    disabled={busy || !rawTextInput.trim()}
                    onClick={() => void handleImportTextOrFile()}
                    className="w-full min-h-[44px] rounded-xl bg-blue-100 hover:bg-white text-slate-950 font-semibold text-sm transition-colors disabled:opacity-50"
                  >
                    {busy ? 'Importing & matching songs…' : 'Import Tracklist'}
                  </button>
                </div>
              )}

              {statusError && (
                <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/25 rounded-xl px-3.5 py-2.5">
                  {statusError}
                </p>
              )}
              {statusSuccess && (
                <p className="text-xs text-emerald-200 bg-emerald-500/15 border border-emerald-400/25 rounded-xl px-3.5 py-2.5">
                  {statusSuccess}
                </p>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-blue-100/80 mb-1.5">
                  What to Export
                </label>
                <select
                  value={exportTargetId}
                  onChange={(e) => setExportTargetId(e.target.value)}
                  className="w-full rounded-xl bg-[#0b142c] border border-blue-200/25 px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-300"
                >
                  <option value="full-backup">
                    Full 7K Backup (Taste Profile + {playlists.length} Playlists + {favorites.length} Favorites)
                  </option>
                  {topTenVideos.length > 0 && (
                    <option value={TOP_TEN_PLAYLIST_ID}>Top 10 ({topTenVideos.length} ranked tracks)</option>
                  )}
                  {favorites.length > 0 && (
                    <option value="favorites">Liked Songs ({favorites.length} tracks)</option>
                  )}
                  {playlists.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.name} ({pl.videos.length} tracks)
                    </option>
                  ))}
                </select>
              </div>

              {exportTargetId === 'full-backup' ? (
                <div className="space-y-3">
                  <p className="text-xs text-blue-100/75 leading-relaxed">
                    Download a complete portable JSON snapshot of your Taste Profile (seed artists, genre weights, liked tracks), Favorites, and Playlists to move across browsers or restore anytime.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      exportFullLibraryBackup({ playlists, favorites });
                      emitAppNotice('Full library & taste backup downloaded');
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-blue-100 hover:bg-white text-slate-950 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Full Backup (.json)</span>
                  </button>
                </div>
              ) : selectedPlaylistForExport ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={selectedPlaylistForExport.videos.length === 0}
                    onClick={() => {
                      exportPlaylistAsCsv(selectedPlaylistForExport);
                      emitAppNotice('Exported CSV for Spotify / TuneMyMusic');
                    }}
                    className="min-h-[44px] rounded-xl border border-blue-200/20 bg-white/8 hover:bg-white/15 px-3.5 py-2.5 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-300" />
                    <span>CSV (Spotify / Soundiiz)</span>
                  </button>

                  <button
                    type="button"
                    disabled={selectedPlaylistForExport.videos.length === 0}
                    onClick={() => {
                      exportPlaylistAsM3u(selectedPlaylistForExport);
                      emitAppNotice('Exported M3U playlist');
                    }}
                    className="min-h-[44px] rounded-xl border border-blue-200/20 bg-white/8 hover:bg-white/15 px-3.5 py-2.5 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
                  >
                    <FileText className="w-4 h-4 text-blue-200" />
                    <span>M3U Playlist (.m3u)</span>
                  </button>

                  <button
                    type="button"
                    disabled={selectedPlaylistForExport.videos.length === 0}
                    onClick={() => {
                      exportPlaylistAsJson(selectedPlaylistForExport);
                      emitAppNotice('Exported 7K playlist JSON');
                    }}
                    className="min-h-[44px] rounded-xl border border-blue-200/20 bg-white/8 hover:bg-white/15 px-3.5 py-2.5 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
                  >
                    <Download className="w-4 h-4 text-indigo-200" />
                    <span>7K JSON Backup</span>
                  </button>

                  <button
                    type="button"
                    disabled={selectedPlaylistForExport.videos.length === 0}
                    onClick={() => void handleCopyTracklist()}
                    className="min-h-[44px] rounded-xl border border-blue-200/20 bg-white/8 hover:bg-white/15 px-3.5 py-2.5 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
                  >
                    {copiedId ? (
                      <Check className="w-4 h-4 text-emerald-300" />
                    ) : (
                      <ClipboardCopy className="w-4 h-4 text-cyan-200" />
                    )}
                    <span>{copiedId ? 'Copied!' : 'Copy Song List'}</span>
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
