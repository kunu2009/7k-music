import { DiscoverArtist, DiscoverSong, TasteProfile, YouTubeVideo } from '@/types';

const TASTE_PROFILE_KEY = '7k-taste-profile-v1';
const LEGACY_PREFS_KEY = 'home-preferences-v1';
const LEGACY_HIDDEN_KEY = 'home-not-interested-v1';

const MAX_ARTIST_WEIGHTS = 60;
const MAX_GENRE_WEIGHTS = 30;
const MAX_HIDDEN_IDS = 100;
const MAX_HIDDEN_CHANNELS = 60;

export function normalizeTextKey(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function extractPrimaryArtistName(channelTitle: string): string {
  return channelTitle
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\s*official(\s+channel)?$/i, '')
    .replace(/vevo$/i, '')
    .trim() || channelTitle.trim();
}

export function isDataSaverEnabled(): boolean {
  try {
    return localStorage.getItem('player.dataSaver') === 'true';
  } catch {
    return false;
  }
}

export function getOptimizedThumbnail(
  video: YouTubeVideo | null | undefined,
  preferred: 'compact' | 'card' | 'hero' = 'card'
): string {
  if (!video) return '';
  const dataSaver = isDataSaverEnabled();
  if (dataSaver || preferred === 'compact') {
    return video.thumbnails.default || video.thumbnails.medium || video.thumbnails.high || '';
  }
  if (preferred === 'hero') {
    return video.thumbnails.high || video.thumbnails.medium || video.thumbnails.default || '';
  }
  return video.thumbnails.medium || video.thumbnails.high || video.thumbnails.default || '';
}

function createEmptyProfile(): TasteProfile {
  let legacyGenres: string[] = [];
  let legacyArtists: DiscoverArtist[] = [];
  let legacySongs: DiscoverSong[] = [];
  let hiddenIds: string[] = [];
  let hiddenChannels: string[] = [];
  let hadLegacy = false;

  try {
    const rawPrefs = localStorage.getItem(LEGACY_PREFS_KEY);
    if (rawPrefs) {
      const parsed = JSON.parse(rawPrefs) as {
        genres?: string[];
        artists?: string[];
        songs?: string[];
      };
      if (Array.isArray(parsed.genres) && parsed.genres.length > 0) {
        legacyGenres = parsed.genres.slice(0, 20);
        hadLegacy = true;
      }
      if (Array.isArray(parsed.artists) && parsed.artists.length > 0) {
        legacyArtists = parsed.artists.slice(0, 20).map((name) => ({
          id: `art-${normalizeTextKey(name).replace(/[^a-z0-9]+/g, '-')}`,
          name,
          genre: legacyGenres[0] || 'Music',
          artwork: '',
        }));
        hadLegacy = true;
      }
      if (Array.isArray(parsed.songs) && parsed.songs.length > 0) {
        legacySongs = parsed.songs.slice(0, 20).map((title) => ({
          id: `song-${normalizeTextKey(title).replace(/[^a-z0-9]+/g, '-')}`,
          title,
          artist: legacyArtists[0]?.name || 'Various Artists',
          genre: legacyGenres[0] || 'Music',
          artwork: '',
        }));
        hadLegacy = true;
      }
    }

    const rawHidden = localStorage.getItem(LEGACY_HIDDEN_KEY);
    if (rawHidden) {
      const parsedHidden = JSON.parse(rawHidden) as {
        videoIds?: string[];
        channels?: string[];
      };
      if (Array.isArray(parsedHidden.videoIds)) {
        hiddenIds = parsedHidden.videoIds.slice(0, MAX_HIDDEN_IDS);
      }
      if (Array.isArray(parsedHidden.channels)) {
        hiddenChannels = parsedHidden.channels.slice(0, MAX_HIDDEN_CHANNELS);
      }
    }
  } catch {
    // ignore migration issues
  }

  const artistWeights: Record<string, number> = {};
  for (const artist of legacyArtists) {
    artistWeights[artist.name] = 8;
  }
  const genreWeights: Record<string, number> = {};
  for (const genre of legacyGenres) {
    genreWeights[genre] = 8;
  }

  return {
    hasCompletedOnboarding: hadLegacy,
    selectedGenres: legacyGenres,
    seedArtists: legacyArtists,
    seedSongs: legacySongs,
    artistWeights,
    genreWeights,
    notInterestedIds: hiddenIds,
    notInterestedChannels: hiddenChannels,
    updatedAt: Date.now(),
  };
}

function capWeights(weights: Record<string, number>, maxKeys: number): Record<string, number> {
  const entries = Object.entries(weights)
    .filter(([key, score]) => key.trim().length > 0 && Number.isFinite(score))
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, maxKeys);
  return Object.fromEntries(entries);
}

export function emitSyncDirty() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('7k-sync-dirty'));
  }
}

export function emitTasteUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('7k-taste-updated'));
  }
}

export function getTasteProfile(): TasteProfile {
  try {
    const raw = localStorage.getItem(TASTE_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TasteProfile>;
      return {
        hasCompletedOnboarding: !!parsed.hasCompletedOnboarding,
        selectedGenres: Array.isArray(parsed.selectedGenres) ? parsed.selectedGenres : [],
        seedArtists: Array.isArray(parsed.seedArtists) ? parsed.seedArtists : [],
        seedSongs: Array.isArray(parsed.seedSongs) ? parsed.seedSongs : [],
        artistWeights: parsed.artistWeights && typeof parsed.artistWeights === 'object' ? parsed.artistWeights : {},
        genreWeights: parsed.genreWeights && typeof parsed.genreWeights === 'object' ? parsed.genreWeights : {},
        notInterestedIds: Array.isArray(parsed.notInterestedIds) ? parsed.notInterestedIds : [],
        notInterestedChannels: Array.isArray(parsed.notInterestedChannels) ? parsed.notInterestedChannels : [],
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
    }
  } catch {
    // fallback to clean/migrated profile
  }

  const initial = createEmptyProfile();
  try {
    localStorage.setItem(TASTE_PROFILE_KEY, JSON.stringify(initial));
  } catch {
    // ignore storage errors
  }
  return initial;
}

export function saveTasteProfile(nextProfile: TasteProfile, options?: { markCloudDirty?: boolean; emitEvent?: boolean }): TasteProfile {
  const sanitized: TasteProfile = {
    hasCompletedOnboarding: !!nextProfile.hasCompletedOnboarding,
    selectedGenres: [...new Set(nextProfile.selectedGenres)].slice(0, 30),
    seedArtists: nextProfile.seedArtists.slice(0, 40),
    seedSongs: nextProfile.seedSongs.slice(0, 50),
    artistWeights: capWeights(nextProfile.artistWeights, MAX_ARTIST_WEIGHTS),
    genreWeights: capWeights(nextProfile.genreWeights, MAX_GENRE_WEIGHTS),
    notInterestedIds: [...new Set(nextProfile.notInterestedIds)].slice(-MAX_HIDDEN_IDS),
    notInterestedChannels: [...new Set(nextProfile.notInterestedChannels)].slice(-MAX_HIDDEN_CHANNELS),
    updatedAt: nextProfile.updatedAt || Date.now(),
  };

  try {
    localStorage.setItem(TASTE_PROFILE_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore quota errors
  }

  if (options?.emitEvent !== false) {
    emitTasteUpdated();
  }
  if (options?.markCloudDirty !== false) {
    emitSyncDirty();
  }

  return sanitized;
}

export function applySeedSelection(
  current: TasteProfile,
  selection: {
    selectedGenres: string[];
    seedArtists: DiscoverArtist[];
    seedSongs: DiscoverSong[];
    completed: boolean;
  }
): TasteProfile {
  const artistWeights = { ...current.artistWeights };
  const genreWeights = { ...current.genreWeights };

  for (const genre of selection.selectedGenres) {
    genreWeights[genre] = Math.max(genreWeights[genre] || 0, 10);
  }
  for (const artist of selection.seedArtists) {
    artistWeights[artist.name] = Math.max(artistWeights[artist.name] || 0, 12);
    if (artist.genre && artist.genre !== 'Music') {
      genreWeights[artist.genre] = Math.max(genreWeights[artist.genre] || 0, 7);
    }
  }
  for (const song of selection.seedSongs) {
    artistWeights[song.artist] = Math.max(artistWeights[song.artist] || 0, 9);
    if (song.genre && song.genre !== 'Music') {
      genreWeights[song.genre] = Math.max(genreWeights[song.genre] || 0, 6);
    }
  }

  return saveTasteProfile({
    ...current,
    hasCompletedOnboarding: selection.completed,
    selectedGenres: selection.selectedGenres,
    seedArtists: selection.seedArtists,
    seedSongs: selection.seedSongs,
    artistWeights,
    genreWeights,
    updatedAt: Date.now(),
  });
}

export type TrackSignalType = 'play' | 'complete' | 'favorite' | 'playlist' | 'skip' | 'not_interested';

export function recordTrackSignal(
  video: YouTubeVideo,
  signal: TrackSignalType,
  genreHint?: string
): TasteProfile {
  const profile = getTasteProfile();
  const artist = extractPrimaryArtistName(video.channelTitle);
  const deltaMap: Record<TrackSignalType, number> = {
    play: 1,
    complete: 3,
    favorite: 2,
    playlist: 2,
    skip: -2,
    not_interested: -10,
  };
  const delta = deltaMap[signal];
  const nextArtistWeights = { ...profile.artistWeights };
  const currentScore = nextArtistWeights[artist] || 0;
  nextArtistWeights[artist] = Math.max(-15, Math.min(60, currentScore + delta));

  const nextGenreWeights = { ...profile.genreWeights };
  if (genreHint && genreHint !== 'Music') {
    const gScore = nextGenreWeights[genreHint] || 0;
    nextGenreWeights[genreHint] = Math.max(-10, Math.min(50, gScore + (delta > 0 ? delta : -1)));
  }

  let nextHiddenIds = profile.notInterestedIds;
  let nextHiddenChannels = profile.notInterestedChannels;

  if (signal === 'not_interested') {
    nextHiddenIds = [...new Set([...profile.notInterestedIds, video.id])];
    nextHiddenChannels = [...new Set([...profile.notInterestedChannels, normalizeTextKey(video.channelTitle)])];
  }

  // Keep continuous telemetry purely local until cloud dirty flush
  return saveTasteProfile(
    {
      ...profile,
      artistWeights: nextArtistWeights,
      genreWeights: nextGenreWeights,
      notInterestedIds: nextHiddenIds,
      notInterestedChannels: nextHiddenChannels,
      updatedAt: Date.now(),
    },
    {
      markCloudDirty: signal === 'favorite' || signal === 'playlist' || signal === 'not_interested',
      emitEvent: signal === 'not_interested' || signal === 'favorite',
    }
  );
}

export function ingestTasteSignalsFromTracks(tracks: YouTubeVideo[]): TasteProfile {
  const profile = getTasteProfile();
  if (tracks.length === 0) return profile;

  const nextArtistWeights = { ...profile.artistWeights };
  const artistMap = new Map<string, DiscoverArtist>(
    profile.seedArtists.map((a) => [normalizeTextKey(a.name), a])
  );
  const songMap = new Map<string, DiscoverSong>(
    profile.seedSongs.map((s) => [`${normalizeTextKey(s.title)}::${normalizeTextKey(s.artist)}`, s])
  );

  for (const track of tracks.slice(0, 35)) {
    const artist = extractPrimaryArtistName(track.channelTitle);
    if (artist) {
      nextArtistWeights[artist] = Math.max(
        4,
        Math.min(60, (nextArtistWeights[artist] || 0) + 4)
      );
      const artKey = normalizeTextKey(artist);
      if (!artistMap.has(artKey) && artistMap.size < 40) {
        artistMap.set(artKey, {
          id: `imp-art-${artKey.replace(/[^a-z0-9]+/g, '-')}`,
          name: artist,
          genre: profile.selectedGenres[0] || 'Music',
          artwork: track.thumbnails?.medium || track.thumbnails?.default || '',
        });
      }
    }

    const songKey = `${normalizeTextKey(track.title)}::${normalizeTextKey(artist || 'Various')}`;
    if (!songMap.has(songKey) && songMap.size < 50) {
      songMap.set(songKey, {
        id: `imp-song-${track.id}`,
        title: track.title,
        artist: artist || track.channelTitle,
        genre: profile.selectedGenres[0] || 'Music',
        artwork: track.thumbnails?.medium || track.thumbnails?.default || '',
      });
    }
  }

  return saveTasteProfile(
    {
      ...profile,
      hasCompletedOnboarding: true,
      seedArtists: [...artistMap.values()].slice(0, 40),
      seedSongs: [...songMap.values()].slice(0, 50),
      artistWeights: nextArtistWeights,
      updatedAt: Date.now(),
    },
    { markCloudDirty: true, emitEvent: true }
  );
}

export function resetHiddenTracks(): TasteProfile {
  const profile = getTasteProfile();
  try {
    localStorage.removeItem(LEGACY_HIDDEN_KEY);
  } catch {
    // ignore
  }
  return saveTasteProfile({
    ...profile,
    notInterestedIds: [],
    notInterestedChannels: [],
    updatedAt: Date.now(),
  });
}

export function isTrackHidden(video: YouTubeVideo, profile: TasteProfile): boolean {
  if (profile.notInterestedIds.includes(video.id)) return true;
  const normChannel = normalizeTextKey(video.channelTitle);
  return profile.notInterestedChannels.includes(normChannel);
}

export function rankAndFilterTracks(
  videos: YouTubeVideo[],
  profile: TasteProfile,
  recentIds: Set<string> = new Set()
): YouTubeVideo[] {
  const seen = new Set<string>();
  const filtered: Array<{ video: YouTubeVideo; score: number }> = [];

  for (const video of videos) {
    if (seen.has(video.id) || isTrackHidden(video, profile)) continue;
    seen.add(video.id);

    const artist = extractPrimaryArtistName(video.channelTitle);
    const titleLower = video.title.toLowerCase();
    let score = profile.artistWeights[artist] || 0;

    for (const [weightArtist, w] of Object.entries(profile.artistWeights)) {
      if (w !== 0 && (artist.toLowerCase().includes(weightArtist.toLowerCase()) || titleLower.includes(weightArtist.toLowerCase()))) {
        score += w * 0.45;
      }
    }

    for (const seedSong of profile.seedSongs) {
      if (titleLower.includes(seedSong.title.toLowerCase())) {
        score += 4;
      }
    }

    if (recentIds.has(video.id)) {
      score -= 3;
    }

    filtered.push({ video, score });
  }

  return filtered
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.video);
}

export interface PersonalizedHomePlan {
  recommendedQuery: string;
  spotlightArtist: string | null;
  spotlightArtistQuery: string | null;
  spotlightGenre: string | null;
  spotlightGenreQuery: string | null;
  explainability: string;
}

export function buildPersonalizedHomePlan(
  profile: TasteProfile,
  favorites: YouTubeVideo[],
  recentlyPlayed: YouTubeVideo[]
): PersonalizedHomePlan {
  const artistScores = new Map<string, number>();

  for (const [artist, weight] of Object.entries(profile.artistWeights)) {
    if (weight > 0) artistScores.set(artist, (artistScores.get(artist) || 0) + weight);
  }
  for (const seedArtist of profile.seedArtists) {
    artistScores.set(seedArtist.name, (artistScores.get(seedArtist.name) || 0) + 10);
  }
  for (const fav of favorites.slice(0, 8)) {
    const artist = extractPrimaryArtistName(fav.channelTitle);
    artistScores.set(artist, (artistScores.get(artist) || 0) + 4);
  }
  for (const rec of recentlyPlayed.slice(0, 8)) {
    const artist = extractPrimaryArtistName(rec.channelTitle);
    artistScores.set(artist, (artistScores.get(artist) || 0) + 2);
  }

  const rankedArtists = [...artistScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);

  const genreScores = new Map<string, number>();
  for (const [genre, weight] of Object.entries(profile.genreWeights)) {
    if (weight > 0) genreScores.set(genre, (genreScores.get(genre) || 0) + weight);
  }
  for (const genre of profile.selectedGenres) {
    genreScores.set(genre, (genreScores.get(genre) || 0) + 9);
  }

  const rankedGenres = [...genreScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);

  const seedSongTitles = profile.seedSongs.slice(0, 2).map((s) => `${s.artist} ${s.title}`);
  const primaryTerms = [
    ...rankedArtists.slice(0, 2),
    ...rankedGenres.slice(0, 1),
    ...seedSongTitles.slice(0, 1),
  ].filter(Boolean);

  const recommendedQuery =
    primaryTerms.length > 0
      ? `${primaryTerms.join(' ')} song official audio`
      : 'top pop hit songs official audio';

  const spotlightArtist = rankedArtists[0] || null;
  const spotlightArtistQuery = spotlightArtist ? `${spotlightArtist} songs official audio` : null;

  const spotlightGenre = rankedGenres[0] || null;
  const spotlightGenreQuery = spotlightGenre ? `${spotlightGenre} top songs official audio` : null;

  const explainParts = [...rankedArtists.slice(0, 2), ...rankedGenres.slice(0, 1)].filter(Boolean);
  const explainability = explainParts.slice(0, 3).join(' · ');

  return {
    recommendedQuery,
    spotlightArtist,
    spotlightArtistQuery,
    spotlightGenre,
    spotlightGenreQuery,
    explainability,
  };
}

export function mergeTasteProfiles(local: TasteProfile, remote: Partial<TasteProfile>): TasteProfile {
  const remoteArtists = Array.isArray(remote.seedArtists) ? remote.seedArtists : [];
  const remoteSongs = Array.isArray(remote.seedSongs) ? remote.seedSongs : [];
  const artistMap = new Map<string, DiscoverArtist>();
  for (const a of [...remoteArtists, ...local.seedArtists]) {
    if (a?.name) artistMap.set(normalizeTextKey(a.name), a);
  }

  const songMap = new Map<string, DiscoverSong>();
  for (const s of [...remoteSongs, ...local.seedSongs]) {
    if (s?.title && s?.artist) songMap.set(`${normalizeTextKey(s.title)}::${normalizeTextKey(s.artist)}`, s);
  }

  const mergedArtistWeights: Record<string, number> = { ...(remote.artistWeights || {}) };
  for (const [k, v] of Object.entries(local.artistWeights)) {
    mergedArtistWeights[k] = Math.max(mergedArtistWeights[k] || 0, v);
  }

  const mergedGenreWeights: Record<string, number> = { ...(remote.genreWeights || {}) };
  for (const [k, v] of Object.entries(local.genreWeights)) {
    mergedGenreWeights[k] = Math.max(mergedGenreWeights[k] || 0, v);
  }

  return saveTasteProfile(
    {
      hasCompletedOnboarding: Boolean(local.hasCompletedOnboarding || remote.hasCompletedOnboarding),
      selectedGenres: [...new Set([...(remote.selectedGenres || []), ...local.selectedGenres])].slice(0, 30),
      seedArtists: [...artistMap.values()].slice(0, 40),
      seedSongs: [...songMap.values()].slice(0, 50),
      artistWeights: mergedArtistWeights,
      genreWeights: mergedGenreWeights,
      notInterestedIds: [...new Set([...(remote.notInterestedIds || []), ...local.notInterestedIds])],
      notInterestedChannels: [...new Set([...(remote.notInterestedChannels || []), ...local.notInterestedChannels])],
      updatedAt: Math.max(local.updatedAt || 0, typeof remote.updatedAt === 'number' ? remote.updatedAt : 0),
    },
    { markCloudDirty: false, emitEvent: true }
  );
}

const discoverMemoryCache = new Map<string, { expiresAt: number; data: unknown }>();

async function fetchDiscoverJson<T>(url: string, cacheKey: string, ttlMs = 1000 * 60 * 15): Promise<T> {
  const hit = discoverMemoryCache.get(cacheKey);
  if (hit && Date.now() <= hit.expiresAt) {
    return hit.data as T;
  }

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Discover request failed (${res.status})`);
  }
  const data = (await res.json()) as T;
  discoverMemoryCache.set(cacheKey, { expiresAt: Date.now() + ttlMs, data });
  return data;
}

export const discoverApi = {
  getCatalog(genre = 'all'): Promise<{ artists: DiscoverArtist[]; songs: DiscoverSong[] }> {
    const clean = genre.trim() || 'all';
    return fetchDiscoverJson(
      `/api/discover?action=catalog&genre=${encodeURIComponent(clean)}`,
      `catalog:${clean.toLowerCase()}`,
      1000 * 60 * 30
    );
  },

  search(query: string): Promise<{ artists: DiscoverArtist[]; songs: DiscoverSong[] }> {
    const clean = query.trim();
    if (!clean) return Promise.resolve({ artists: [], songs: [] });
    return fetchDiscoverJson(
      `/api/discover?action=search&q=${encodeURIComponent(clean)}`,
      `search:${clean.toLowerCase()}`,
      1000 * 60 * 10
    );
  },

  expand(params: {
    type: 'artist' | 'song';
    name: string;
    artist?: string;
    genre?: string;
    exclude?: string[];
  }): Promise<{ artists: DiscoverArtist[]; songs: DiscoverSong[] }> {
    const qs = new URLSearchParams({
      action: 'expand',
      type: params.type,
      name: params.name,
    });
    if (params.artist) qs.set('artist', params.artist);
    if (params.genre) qs.set('genre', params.genre);
    if (params.exclude && params.exclude.length > 0) {
      qs.set('exclude', params.exclude.slice(0, 35).join(','));
    }

    return fetchDiscoverJson(
      `/api/discover?${qs.toString()}`,
      `expand:${params.type}:${params.name.toLowerCase()}:${(params.genre || '').toLowerCase()}`,
      1000 * 60 * 20
    );
  },
};
