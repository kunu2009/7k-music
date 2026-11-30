import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  Music2,
  Pause,
  Play,
  Search,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { DiscoverArtist, DiscoverSong, TasteProfile } from '@/types';
import { applySeedSelection, discoverApi, normalizeTextKey } from '@/utils/personalization';
import { useAuthSync } from '@/context/AuthSyncContext';
import { OptimizedArtwork } from '@/components/OptimizedArtwork';

const GENRE_FILTERS = [
  'All',
  'Pop',
  'Hip-Hop',
  'R&B',
  'Afrobeats',
  'Indie',
  'EDM',
  'Punjabi',
  'K-Pop',
  'Rock',
  'Lo-fi',
];

interface TasteOnboardingProps {
  open: boolean;
  isFirstRun: boolean;
  initialProfile: TasteProfile;
  onComplete: (updatedProfile: TasteProfile) => void;
  onSkip: () => void;
}

export const TasteOnboarding: React.FC<TasteOnboardingProps> = ({
  open,
  isFirstRun,
  initialProfile,
  onComplete,
  onSkip,
}) => {
  const { user, signInWithGoogle } = useAuthSync();

  const [selectedGenres, setSelectedGenres] = useState<string[]>(initialProfile.selectedGenres);
  const [selectedArtists, setSelectedArtists] = useState<DiscoverArtist[]>(initialProfile.seedArtists);
  const [selectedSongs, setSelectedSongs] = useState<DiscoverSong[]>(initialProfile.seedSongs);

  const [activeGenre, setActiveGenre] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [artistPool, setArtistPool] = useState<DiscoverArtist[]>([]);
  const [songPool, setSongPool] = useState<DiscoverSong[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [expandingMessage, setExpandingMessage] = useState<string | null>(null);
  const [previewPlayingId, setPreviewPlayingId] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const searchDebounceRef = useRef<number | null>(null);

  // Sync draft state whenever modal opens
  useEffect(() => {
    if (!open) return;
    setSelectedGenres(initialProfile.selectedGenres);
    setSelectedArtists(initialProfile.seedArtists);
    setSelectedSongs(initialProfile.seedSongs);
  }, [open, initialProfile]);

  // Stop audio preview when closing
  useEffect(() => {
    if (!open && audioRef.current) {
      audioRef.current.pause();
      setPreviewPlayingId(null);
    }
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, [open]);

  const mergeIntoPools = useCallback(
    (incomingArtists: DiscoverArtist[], incomingSongs: DiscoverSong[], prepend = false) => {
      setArtistPool((prev) => {
        const map = new Map<string, DiscoverArtist>();
        const ordered = prepend ? [...incomingArtists, ...prev] : [...prev, ...incomingArtists];
        for (const a of ordered) {
          const key = normalizeTextKey(a.name);
          if (!map.has(key)) map.set(key, a);
        }
        return [...map.values()].slice(0, 64);
      });

      setSongPool((prev) => {
        const map = new Map<string, DiscoverSong>();
        const ordered = prepend ? [...incomingSongs, ...prev] : [...prev, ...incomingSongs];
        for (const s of ordered) {
          const key = `${normalizeTextKey(s.title)}::${normalizeTextKey(s.artist)}`;
          if (!map.has(key)) map.set(key, s);
        }
        return [...map.values()].slice(0, 72);
      });
    },
    []
  );

  // Initial catalog load & genre switching
  useEffect(() => {
    if (!open) return;
    if (searchQuery.trim().length >= 2) return;

    let cancelled = false;
    setLoadingCatalog(true);
    void discoverApi
      .getCatalog(activeGenre === 'All' ? 'all' : activeGenre)
      .then((res) => {
        if (cancelled) return;
        mergeIntoPools(res.artists, res.songs, activeGenre !== 'All');
      })
      .catch((err) => {
        console.warn('Discover catalog error:', err);
      })
      .finally(() => {
        if (!cancelled) setLoadingCatalog(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, activeGenre, searchQuery, mergeIntoPools]);

  // Live search inside Taste Picker
  useEffect(() => {
    if (!open) return;
    const clean = searchQuery.trim();
    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current);
    }

    if (clean.length < 2) return;

    searchDebounceRef.current = window.setTimeout(() => {
      setLoadingCatalog(true);
      void discoverApi
        .search(clean)
        .then((res) => {
          mergeIntoPools(res.artists, res.songs, true);
        })
        .catch((err) => console.warn('Discover search error:', err))
        .finally(() => setLoadingCatalog(false));
    }, 300);

    return () => {
      if (searchDebounceRef.current) {
        window.clearTimeout(searchDebounceRef.current);
      }
    };
  }, [open, searchQuery, mergeIntoPools]);

  const selectedArtistKeys = useMemo(
    () => new Set(selectedArtists.map((a) => normalizeTextKey(a.name))),
    [selectedArtists]
  );

  const selectedSongKeys = useMemo(
    () => new Set(selectedSongs.map((s) => `${normalizeTextKey(s.title)}::${normalizeTextKey(s.artist)}`)),
    [selectedSongs]
  );

  const triggerEndlessExpansion = useCallback(
    async (params: { type: 'artist' | 'song'; name: string; artist?: string; genre?: string }) => {
      setExpandingMessage(`Finding more like ${params.name}…`);
      try {
        const exclude = [
          ...artistPool.map((a) => a.name),
          ...songPool.map((s) => s.title),
        ].slice(0, 35);

        const res = await discoverApi.expand({ ...params, exclude });
        mergeIntoPools(res.artists, res.songs, false);
        if (res.artists.length > 0 || res.songs.length > 0) {
          setExpandingMessage(`Added fresh picks inspired by ${params.name}`);
          window.setTimeout(() => {
            setExpandingMessage((prev) =>
              prev?.includes(params.name) ? null : prev
            );
          }, 2600);
        } else {
          setExpandingMessage(null);
        }
      } catch {
        setExpandingMessage(null);
      }
    },
    [artistPool, songPool, mergeIntoPools]
  );

  const handleToggleArtist = (artist: DiscoverArtist) => {
    const key = normalizeTextKey(artist.name);
    const exists = selectedArtistKeys.has(key);
    if (exists) {
      setSelectedArtists((prev) => prev.filter((a) => normalizeTextKey(a.name) !== key));
      return;
    }

    setSelectedArtists((prev) => [...prev, artist]);
    void triggerEndlessExpansion({
      type: 'artist',
      name: artist.name,
      genre: artist.genre,
    });
  };

  const handleToggleSong = (song: DiscoverSong) => {
    const key = `${normalizeTextKey(song.title)}::${normalizeTextKey(song.artist)}`;
    const exists = selectedSongKeys.has(key);
    if (exists) {
      setSelectedSongs((prev) =>
        prev.filter((s) => `${normalizeTextKey(s.title)}::${normalizeTextKey(s.artist)}` !== key)
      );
      return;
    }

    setSelectedSongs((prev) => [...prev, song]);
    void triggerEndlessExpansion({
      type: 'song',
      name: song.title,
      artist: song.artist,
      genre: song.genre,
    });
  };

  const handleToggleGenre = (genre: string) => {
    setActiveGenre(genre);
    if (genre === 'All') return;
    setSelectedGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
    );
  };

  const toggleAudioPreview = (e: React.MouseEvent, song: DiscoverSong) => {
    e.stopPropagation();
    if (!song.previewUrl) return;

    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.addEventListener('ended', () => setPreviewPlayingId(null));
    }

    if (previewPlayingId === song.id) {
      audioRef.current.pause();
      setPreviewPlayingId(null);
      return;
    }

    audioRef.current.src = song.previewUrl;
    audioRef.current
      .play()
      .then(() => setPreviewPlayingId(song.id))
      .catch(() => setPreviewPlayingId(null));
  };

  const handleSubmit = () => {
    const updated = applySeedSelection(initialProfile, {
      selectedGenres,
      seedArtists: selectedArtists,
      seedSongs: selectedSongs,
      completed: true,
    });
    onComplete(updated);
  };

  const handleSkipOnboarding = () => {
    const updated = applySeedSelection(initialProfile, {
      selectedGenres,
      seedArtists: selectedArtists,
      seedSongs: selectedSongs,
      completed: true,
    });
    onComplete(updated);
    onSkip();
  };

  if (!open) return null;

  const totalPicked = selectedArtists.length + selectedSongs.length + selectedGenres.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Personalize your music taste"
      className="fixed inset-0 z-[70] bg-[#040813]/95 backdrop-blur-md flex flex-col overflow-hidden"
    >
      {/* Top Bar */}
      <header className="relative overflow-hidden shrink-0 border-b border-blue-200/12 bg-[#070d1f]/90 px-4 sm:px-8 py-4 safe-pad-top">
        <OptimizedArtwork
          art="cobaltHalftone"
          priority
          className="pointer-events-none absolute inset-y-0 right-0 w-1/2 opacity-20"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070d1f] via-[#070d1f]/88 to-[#070d1f]/65" />
        <div className="relative z-[1] max-w-6xl mx-auto flex items-start sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-blue-200 text-xs font-semibold uppercase tracking-wider mb-1">
              <img
                src="/7kmusic.png"
                alt="7K Music"
                className="w-5 h-5 rounded-md object-cover ring-1 ring-blue-200/30 shrink-0"
              />
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isFirstRun ? 'Welcome to 7K Music' : 'Refine Your Feed'}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-white leading-tight">
              Pick artists & songs you love
            </h2>
            <p className="text-xs sm:text-sm text-blue-100/65 mt-0.5">
              Each pick unfolds more similar artists and songs endlessly until you&apos;re ready.
            </p>
          </div>

          <button
            type="button"
            onClick={isFirstRun ? handleSkipOnboarding : onSkip}
            aria-label={isFirstRun ? 'Skip onboarding' : 'Close taste editor'}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl glass-surface text-blue-100/80 hover:text-white transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Artist / Song Search + Genre Pills */}
        <div className="relative z-[1] max-w-6xl mx-auto mt-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-blue-200/60 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search any artist or song to add..."
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-white/5 border border-blue-200/18 text-sm text-white placeholder:text-blue-100/45 focus:outline-none focus:border-blue-300/60 transition-colors"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide">
            {GENRE_FILTERS.map((genre) => {
              const activeFilter = activeGenre === genre;
              const picked = selectedGenres.includes(genre);
              return (
                <button
                  key={genre}
                  type="button"
                  onClick={() => handleToggleGenre(genre)}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    activeFilter || picked
                      ? 'bg-blue-100 text-slate-950 border-blue-100'
                      : 'bg-white/5 text-blue-100/80 border-blue-200/15 hover:bg-white/10'
                  }`}
                >
                  {picked && <Check className="w-3 h-3" />}
                  <span>{genre}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Scrollable Endless Discovery Canvas */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-8 py-5">
        <div className="max-w-6xl mx-auto space-y-7 pb-6">
          {/* Dynamic ripple status */}
          {(expandingMessage || loadingCatalog) && (
            <div className="flex items-center gap-2 text-xs text-blue-200/90 bg-blue-400/10 border border-blue-300/20 rounded-xl px-3.5 py-2 w-fit">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>{expandingMessage || 'Loading curated artists & songs…'}</span>
            </div>
          )}

          {/* Selected Seeds Strip (visible once >=1 selected) */}
          {(selectedArtists.length > 0 || selectedSongs.length > 0) && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-100/60">
                  Your Taste Seeds ({selectedArtists.length} artists · {selectedSongs.length} songs)
                </h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedArtists.map((artist) => (
                  <button
                    key={`seed-art-${artist.name}`}
                    type="button"
                    onClick={() => handleToggleArtist(artist)}
                    className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 min-h-[36px] rounded-xl bg-blue-400/20 border border-blue-300/35 text-xs font-medium text-white hover:bg-blue-400/30 transition-colors"
                  >
                    {artist.artwork ? (
                      <img
                        src={artist.artwork}
                        alt={artist.name}
                        className="w-5 h-5 rounded-full object-cover"
                      />
                    ) : (
                      <UserPlus className="w-3.5 h-3.5 text-blue-200" />
                    )}
                    <span className="truncate max-w-[140px]">{artist.name}</span>
                    <X className="w-3 h-3 text-blue-100/75" />
                  </button>
                ))}
                {selectedSongs.map((song) => (
                  <button
                    key={`seed-song-${song.title}-${song.artist}`}
                    type="button"
                    onClick={() => handleToggleSong(song)}
                    className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 min-h-[36px] rounded-xl bg-cyan-400/15 border border-cyan-300/35 text-xs font-medium text-white hover:bg-cyan-400/25 transition-colors"
                  >
                    {song.artwork ? (
                      <img
                        src={song.artwork}
                        alt={song.title}
                        className="w-5 h-5 rounded object-cover"
                      />
                    ) : (
                      <Music2 className="w-3.5 h-3.5 text-cyan-200" />
                    )}
                    <span className="truncate max-w-[160px]">{song.title}</span>
                    <X className="w-3 h-3 text-cyan-100/75" />
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Artists Section */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base sm:text-lg font-semibold text-white">Artists</h3>
              <span className="text-xs text-blue-100/55">Tap to select & unfold similar artists</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
              {artistPool.map((artist) => {
                const picked = selectedArtistKeys.has(normalizeTextKey(artist.name));
                return (
                  <button
                    key={artist.id}
                    type="button"
                    onClick={() => handleToggleArtist(artist)}
                    className={`group rounded-2xl p-3 border text-center transition-all flex flex-col items-center gap-2.5 min-h-[144px] ${
                      picked
                        ? 'bg-blue-400/20 border-blue-300/75 shadow-[0_0_24px_rgba(123,168,255,0.22)]'
                        : 'glass-surface hover:border-blue-200/35'
                    }`}
                  >
                    <div className="relative w-20 h-20 rounded-full overflow-hidden bg-slate-900/70 shrink-0">
                      {artist.artwork ? (
                        <img
                          src={artist.artwork}
                          alt={artist.name}
                          loading="lazy"
                          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-blue-500/20">
                          <Music2 className="w-7 h-7 text-blue-200" />
                        </div>
                      )}
                      {picked && (
                        <span className="absolute inset-0 bg-slate-950/45 flex items-center justify-center">
                          <span className="w-8 h-8 rounded-full bg-blue-100 text-slate-950 flex items-center justify-center shadow">
                            <Check className="w-4 h-4 stroke-[3]" />
                          </span>
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 w-full">
                      <p className="text-xs sm:text-sm font-semibold text-white truncate">
                        {artist.name}
                      </p>
                      <p className="text-[11px] text-blue-100/60 truncate mt-0.5">
                        {artist.genre}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Songs Section */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base sm:text-lg font-semibold text-white">Songs</h3>
              <span className="text-xs text-blue-100/55">Preview 30s or tap to tune recommendations</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {songPool.map((song) => {
                const songKey = `${normalizeTextKey(song.title)}::${normalizeTextKey(song.artist)}`;
                const picked = selectedSongKeys.has(songKey);
                const isPreviewing = previewPlayingId === song.id;

                return (
                  <div
                    key={song.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleToggleSong(song)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleToggleSong(song);
                      }
                    }}
                    className={`rounded-2xl p-2.5 border flex items-center gap-3 cursor-pointer transition-all min-h-[68px] ${
                      picked
                        ? 'bg-cyan-400/18 border-cyan-300/70'
                        : 'glass-surface hover:border-blue-200/35'
                    }`}
                  >
                    <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-slate-900/70 shrink-0">
                      {song.artwork ? (
                        <img
                          src={song.artwork}
                          alt={song.title}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Music2 className="w-5 h-5 text-blue-200" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white truncate">{song.title}</p>
                      <p className="text-xs text-blue-100/65 truncate">{song.artist}</p>
                    </div>

                    {song.previewUrl && (
                      <button
                        type="button"
                        onClick={(e) => toggleAudioPreview(e, song)}
                        aria-label={isPreviewing ? 'Pause preview' : `Preview ${song.title}`}
                        className="min-h-[40px] min-w-[40px] rounded-xl bg-white/8 hover:bg-white/15 inline-flex items-center justify-center text-blue-100 shrink-0 transition-colors"
                      >
                        {isPreviewing ? (
                          <Pause className="w-4 h-4 text-cyan-300" />
                        ) : (
                          <Play className="w-4 h-4 ml-0.5" />
                        )}
                      </button>
                    )}

                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                        picked
                          ? 'bg-cyan-200 text-slate-950 border-cyan-200'
                          : 'border-blue-200/25 text-transparent'
                      }`}
                    >
                      <Check className="w-4 h-4 stroke-[3]" />
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* Sticky Thumb-Zone Action Footer */}
      <footer className="shrink-0 border-t border-blue-200/15 bg-[#070d1f]/95 px-4 sm:px-8 py-3.5 safe-pad-bottom">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="text-xs text-blue-100/75">
              <span className="font-semibold text-white">{totalPicked}</span>{' '}
              {totalPicked === 1 ? 'taste signal picked' : 'taste signals picked'}
            </div>

            {!user && (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="text-xs text-blue-300 hover:text-white underline underline-offset-2 transition-colors whitespace-nowrap"
              >
                Have a Google backup? Sign in
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={isFirstRun ? handleSkipOnboarding : onSkip}
              className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-medium text-blue-100/80 hover:bg-white/10 transition-colors"
            >
              {isFirstRun ? 'Skip for now' : 'Cancel'}
            </button>

            <button
              type="button"
              onClick={handleSubmit}
              className="min-h-[44px] px-5 sm:px-6 rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs sm:text-sm font-bold transition-colors shadow-[0_0_24px_rgba(168,192,255,0.3)]"
            >
              {totalPicked > 0 ? 'Start Listening' : 'Explore Feed'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
