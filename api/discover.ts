import { Request, Response } from 'express';

export interface DiscoverArtist {
  id: string;
  name: string;
  genre: string;
  artwork: string;
  sampleTrack?: string;
}

export interface DiscoverSong {
  id: string;
  title: string;
  artist: string;
  genre: string;
  artwork: string;
  previewUrl?: string;
  durationSec?: number;
}

interface CatalogSeed {
  name: string;
  genre: string;
  sampleQuery: string;
}

const CURATED_ARTISTS: CatalogSeed[] = [
  { name: 'The Weeknd', genre: 'R&B', sampleQuery: 'The Weeknd Blinding Lights' },
  { name: 'Arijit Singh', genre: 'Punjabi & Hindi', sampleQuery: 'Arijit Singh Tum Hi Ho' },
  { name: 'Billie Eilish', genre: 'Indie', sampleQuery: 'Billie Eilish Birds of a Feather' },
  { name: 'Drake', genre: 'Hip-Hop', sampleQuery: 'Drake Gods Plan' },
  { name: 'Dua Lipa', genre: 'Pop', sampleQuery: 'Dua Lipa Levitating' },
  { name: 'Karan Aujla', genre: 'Punjabi & Hindi', sampleQuery: 'Karan Aujla Softly' },
  { name: 'Bad Bunny', genre: 'Latin', sampleQuery: 'Bad Bunny Titi Me Pregunto' },
  { name: 'Taylor Swift', genre: 'Pop', sampleQuery: 'Taylor Swift Cruel Summer' },
  { name: 'Kendrick Lamar', genre: 'Hip-Hop', sampleQuery: 'Kendrick Lamar Not Like Us' },
  { name: 'Burna Boy', genre: 'Afrobeats', sampleQuery: 'Burna Boy Last Last' },
  { name: 'NewJeans', genre: 'K-Pop', sampleQuery: 'NewJeans Super Shy' },
  { name: 'Daft Punk', genre: 'EDM', sampleQuery: 'Daft Punk Instant Crush' },
  { name: 'Shreya Ghoshal', genre: 'Punjabi & Hindi', sampleQuery: 'Shreya Ghoshal Tere Mast' },
  { name: 'Arctic Monkeys', genre: 'Rock', sampleQuery: 'Arctic Monkeys Do I Wanna Know' },
  { name: 'Fred again..', genre: 'EDM', sampleQuery: 'Fred again Delilah' },
  { name: 'Sabrina Carpenter', genre: 'Pop', sampleQuery: 'Sabrina Carpenter Espresso' },
  { name: 'Tems', genre: 'Afrobeats', sampleQuery: 'Tems Free Mind' },
  { name: 'Lana Del Rey', genre: 'Indie', sampleQuery: 'Lana Del Rey Summertime Sadness' },
  { name: 'Travis Scott', genre: 'Hip-Hop', sampleQuery: 'Travis Scott FEIN' },
  { name: 'SZA', genre: 'R&B', sampleQuery: 'SZA Kill Bill' },
];

const SIMILAR_ARTISTS_GRAPH: Record<string, string[]> = {
  'the weeknd': ['SZA', 'Frank Ocean', 'Brent Faiyaz', 'Metro Boomin', 'Bruno Mars', 'Post Malone'],
  'arijit singh': ['Shreya Ghoshal', 'Atif Aslam', 'Pritam', 'Vishal Mishra', 'Jubin Nautiyal', 'Armaan Malik'],
  'billie eilish': ['Lana Del Rey', 'Olivia Rodrigo', 'Lorde', 'Clairo', 'Gracie Abrams', 'Cigarettes After Sex'],
  'drake': ['Kendrick Lamar', 'Travis Scott', 'J. Cole', 'Future', '21 Savage', 'Metro Boomin'],
  'dua lipa': ['Sabrina Carpenter', 'Ariana Grande', 'Doja Cat', 'Calvin Harris', 'Miley Cyrus', 'Kylie Minogue'],
  'karan aujla': ['Diljit Dosanjh', 'AP Dhillon', 'Shubh', 'Sidhu Moose Wala', 'Guru Randhawa', 'Badshah'],
  'bad bunny': ['Feid', 'Karol G', 'Rauw Alejandro', 'J Balvin', 'Shakira', 'Peso Pluma'],
  'taylor swift': ['Sabrina Carpenter', 'Olivia Rodrigo', 'Gracie Abrams', 'Lana Del Rey', 'Ed Sheeran', 'Maisie Peters'],
  'kendrick lamar': ['J. Cole', 'Tyler, The Creator', 'Baby Keem', 'Drake', 'A$AP Rocky', 'Future'],
  'burna boy': ['Wizkid', 'Tems', 'Rema', 'Asake', 'Ayra Starr', 'Omah Lay'],
  'newjeans': ['BLACKPINK', 'LE SSERAFIM', 'aespa', 'IVE', 'BTS', 'SEVENTEEN'],
  'daft punk': ['Fred again..', 'Calvin Harris', 'Disclosure', 'Justice', 'Kaytranada', 'RUFUS DU SOL'],
  'shreya ghoshal': ['Arijit Singh', 'Sonu Nigam', 'Sunidhi Chauhan', 'Pritam', 'A.R. Rahman', 'Javed Ali'],
  'arctic monkeys': ['Tame Impala', 'The Strokes', 'The Neighbourhood', 'Cigarettes After Sex', 'Gorillaz', 'Glass Animals'],
  'fred again..': ['Disclosure', 'Peggy Gou', 'Kaytranada', 'Bicep', 'Calvin Harris', 'RUFUS DU SOL'],
  'sabrina carpenter': ['Chappell Roan', 'Dua Lipa', 'Olivia Rodrigo', 'Ariana Grande', 'Taylor Swift', 'Tate McRae'],
  'tems': ['Burna Boy', 'Wizkid', 'Ayra Starr', 'Rema', 'SZA', 'Asake'],
  'lana del rey': ['Billie Eilish', 'Mitski', 'Cigarettes After Sex', 'Arctic Monkeys', 'Lorde', 'Hozier'],
  'travis scott': ['Playboi Carti', 'Future', 'Metro Boomin', 'Don Toliver', 'Drake', '21 Savage'],
  'sza': ['The Weeknd', 'Frank Ocean', 'Summer Walker', 'Brent Faiyaz', 'Khalid', 'Tems'],
};

const GENRE_FALLBACK_ARTISTS: Record<string, string[]> = {
  pop: ['Taylor Swift', 'Dua Lipa', 'Sabrina Carpenter', 'Ariana Grande', 'Ed Sheeran', 'Bruno Mars'],
  'hip-hop': ['Kendrick Lamar', 'Drake', 'Travis Scott', 'J. Cole', 'Metro Boomin', 'Future'],
  hiphop: ['Kendrick Lamar', 'Drake', 'Travis Scott', 'J. Cole', 'Metro Boomin', 'Future'],
  'r&b': ['The Weeknd', 'SZA', 'Frank Ocean', 'Brent Faiyaz', 'Khalid', 'Daniel Caesar'],
  rnb: ['The Weeknd', 'SZA', 'Frank Ocean', 'Brent Faiyaz', 'Khalid', 'Daniel Caesar'],
  afrobeats: ['Burna Boy', 'Tems', 'Wizkid', 'Rema', 'Ayra Starr', 'Asake'],
  indie: ['Billie Eilish', 'Lana Del Rey', 'Tame Impala', 'Clairo', 'Arctic Monkeys', 'Mitski'],
  edm: ['Fred again..', 'Daft Punk', 'Calvin Harris', 'Disclosure', 'Peggy Gou', 'Kaytranada'],
  electronic: ['Fred again..', 'Daft Punk', 'Calvin Harris', 'Disclosure', 'Peggy Gou', 'Kaytranada'],
  punjabi: ['Karan Aujla', 'Diljit Dosanjh', 'AP Dhillon', 'Shubh', 'Arijit Singh', 'Shreya Ghoshal'],
  hindi: ['Arijit Singh', 'Shreya Ghoshal', 'Pritam', 'A.R. Rahman', 'Atif Aslam', 'Vishal Mishra'],
  bollywood: ['Arijit Singh', 'Shreya Ghoshal', 'Pritam', 'A.R. Rahman', 'Atif Aslam', 'Armaan Malik'],
  'k-pop': ['NewJeans', 'BLACKPINK', 'BTS', 'LE SSERAFIM', 'aespa', 'Stray Kids'],
  kpop: ['NewJeans', 'BLACKPINK', 'BTS', 'LE SSERAFIM', 'aespa', 'Stray Kids'],
  rock: ['Arctic Monkeys', 'The Strokes', 'Coldplay', 'Imagine Dragons', 'Linkin Park', 'Queen'],
  latin: ['Bad Bunny', 'Karol G', 'Feid', 'Rauw Alejandro', 'Shakira', 'Peso Pluma'],
  'lo-fi': ['Laufey', 'Nujabes', 'Joji', 'Clairo', 'Mac Miller', 'Men I Trust'],
  lofi: ['Laufey', 'Nujabes', 'Joji', 'Clairo', 'Mac Miller', 'Men I Trust'],
};

interface ITunesResult {
  wrapperType?: string;
  kind?: string;
  artistId?: number;
  artistName?: string;
  trackId?: number;
  trackName?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  artworkUrl60?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
}

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const discoverCache = new Map<string, CacheEntry<unknown>>();
const DISCOVER_TTL_MS = 1000 * 60 * 60 * 4; // 4 hours
const inFlightDiscover = new Map<string, Promise<unknown>>();

function getCached<T>(key: string): T | null {
  const hit = discoverCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    discoverCache.delete(key);
    return null;
  }
  return hit.data as T;
}

function setCached<T>(key: string, data: T, ttlMs = DISCOVER_TTL_MS): T {
  if (discoverCache.size > 300) {
    const first = discoverCache.keys().next().value;
    if (first) discoverCache.delete(first);
  }
  discoverCache.set(key, { expiresAt: Date.now() + ttlMs, data });
  return data;
}

function runDeduped<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlightDiscover.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = fn().finally(() => {
    inFlightDiscover.delete(key);
  });
  inFlightDiscover.set(key, promise);
  return promise;
}

function upgradeArtwork(url?: string, size = 240): string {
  if (!url) return '';
  return url.replace(/\/\d+x\d+bb\./, `/${size}x${size}bb.`);
}

async function fetchItunesSongs(term: string, limit = 10): Promise<ITunesResult[]> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
    term
  )}&media=music&entity=song&limit=${limit}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: ITunesResult[] };
    return Array.isArray(data.results) ? data.results : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function normalizeId(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
}

function mapResultsToArtistsAndSongs(
  results: ITunesResult[],
  defaultGenre = 'Music'
): { artists: DiscoverArtist[]; songs: DiscoverSong[] } {
  const artistsMap = new Map<string, DiscoverArtist>();
  const songsMap = new Map<string, DiscoverSong>();

  for (const r of results) {
    const artistName = (r.artistName || '').trim();
    const trackName = (r.trackName || '').trim();
    const genre = (r.primaryGenreName || defaultGenre).trim();
    const art = upgradeArtwork(r.artworkUrl100 || r.artworkUrl60, 240);

    if (artistName && art) {
      const aKey = artistName.toLowerCase();
      if (!artistsMap.has(aKey)) {
        artistsMap.set(aKey, {
          id: r.artistId ? `art-${r.artistId}` : `art-${normalizeId(artistName)}`,
          name: artistName,
          genre,
          artwork: art,
          sampleTrack: trackName || undefined,
        });
      }
    }

    if (trackName && artistName && art) {
      const sKey = `${trackName.toLowerCase()}::${artistName.toLowerCase()}`;
      if (!songsMap.has(sKey)) {
        songsMap.set(sKey, {
          id: r.trackId ? `song-${r.trackId}` : `song-${normalizeId(`${artistName}-${trackName}`)}`,
          title: trackName,
          artist: artistName,
          genre,
          artwork: art,
          previewUrl: r.previewUrl,
          durationSec: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : undefined,
        });
      }
    }
  }

  return {
    artists: [...artistsMap.values()],
    songs: [...songsMap.values()],
  };
}

export async function getInitialDiscoverCatalog(genre?: string): Promise<{
  artists: DiscoverArtist[];
  songs: DiscoverSong[];
}> {
  const cleanGenre = (genre || 'all').trim().toLowerCase();
  const cacheKey = `catalog:${cleanGenre}`;
  const cached = getCached<{ artists: DiscoverArtist[]; songs: DiscoverSong[] }>(cacheKey);
  if (cached) return cached;

  return runDeduped(cacheKey, async () => {
    const seedList =
      cleanGenre === 'all'
        ? CURATED_ARTISTS.slice(0, 12)
        : (GENRE_FALLBACK_ARTISTS[cleanGenre] || CURATED_ARTISTS.slice(0, 8).map((c) => c.name)).map(
            (name) => ({
              name,
              genre: genre || 'Music',
              sampleQuery: `${name} hits`,
            })
          );

    const batches = await Promise.all(
      seedList.map(async (seed) => {
        const rows = await fetchItunesSongs(seed.sampleQuery, 3);
        return { seed, rows };
      })
    );

    const artists: DiscoverArtist[] = [];
    const songs: DiscoverSong[] = [];
    const seenArtists = new Set<string>();
    const seenSongs = new Set<string>();

    for (const { seed, rows } of batches) {
      const exactRow =
        rows.find((r) => (r.artistName || '').toLowerCase().includes(seed.name.toLowerCase())) ||
        rows[0];
      if (exactRow) {
        const mapped = mapResultsToArtistsAndSongs([exactRow], seed.genre);
        const primaryArtist = mapped.artists[0];
        if (primaryArtist && !seenArtists.has(primaryArtist.name.toLowerCase())) {
          seenArtists.add(primaryArtist.name.toLowerCase());
          artists.push({
            ...primaryArtist,
            genre: seed.genre,
          });
        }
      }

      const mappedAll = mapResultsToArtistsAndSongs(rows, seed.genre);
      for (const s of mappedAll.songs.slice(0, 2)) {
        const key = `${s.title.toLowerCase()}::${s.artist.toLowerCase()}`;
        if (!seenSongs.has(key)) {
          seenSongs.add(key);
          songs.push(s);
        }
      }
    }

    return setCached(cacheKey, {
      artists: artists.slice(0, 16),
      songs: songs.slice(0, 18),
    });
  });
}

export async function searchDiscoverCatalog(query: string): Promise<{
  artists: DiscoverArtist[];
  songs: DiscoverSong[];
}> {
  const clean = query.trim();
  if (!clean) return { artists: [], songs: [] };

  const cacheKey = `search:${clean.toLowerCase()}`;
  const cached = getCached<{ artists: DiscoverArtist[]; songs: DiscoverSong[] }>(cacheKey);
  if (cached) return cached;

  return runDeduped(cacheKey, async () => {
    const rows = await fetchItunesSongs(clean, 24);
    const mapped = mapResultsToArtistsAndSongs(rows);
    return setCached(
      cacheKey,
      {
        artists: mapped.artists.slice(0, 10),
        songs: mapped.songs.slice(0, 16),
      },
      1000 * 60 * 30
    );
  });
}

function pickRelatedArtistNames(name: string, genre?: string): string[] {
  const normalized = name.trim().toLowerCase();
  const direct = SIMILAR_ARTISTS_GRAPH[normalized];
  if (direct) return direct;

  // Match partial name in graph
  for (const [key, list] of Object.entries(SIMILAR_ARTISTS_GRAPH)) {
    if (normalized.includes(key) || key.includes(normalized)) {
      return list;
    }
  }

  // Fallback by genre keywords
  const gLower = (genre || '').toLowerCase();
  for (const [gKey, gArtists] of Object.entries(GENRE_FALLBACK_ARTISTS)) {
    if (gLower.includes(gKey) || gKey.includes(gLower)) {
      return gArtists.filter((a) => a.toLowerCase() !== normalized);
    }
  }

  return ['The Weeknd', 'Dua Lipa', 'Kendrick Lamar', 'Arijit Singh', 'Billie Eilish', 'Burna Boy'].filter(
    (a) => a.toLowerCase() !== normalized
  );
}

export async function expandDiscoverTaste(params: {
  type: 'artist' | 'song';
  name: string;
  artist?: string;
  genre?: string;
  exclude?: string[];
}): Promise<{ artists: DiscoverArtist[]; songs: DiscoverSong[] }> {
  const seedArtist = (params.type === 'artist' ? params.name : params.artist || params.name).trim();
  const cleanGenre = (params.genre || '').trim();
  const excludeSet = new Set((params.exclude || []).map((v) => v.trim().toLowerCase()));
  excludeSet.add(seedArtist.toLowerCase());

  const cacheKey = `expand:${params.type}:${seedArtist.toLowerCase()}:${cleanGenre.toLowerCase()}`;
  let basePool = getCached<{ artists: DiscoverArtist[]; songs: DiscoverSong[] }>(cacheKey);

  if (!basePool) {
    basePool = await runDeduped(cacheKey, async () => {
      const relatedNames = pickRelatedArtistNames(seedArtist, cleanGenre).slice(0, 5);
      const queries = [
        fetchItunesSongs(seedArtist, 8),
        ...relatedNames.map((rel) => fetchItunesSongs(rel, 4)),
      ];
      if (cleanGenre && cleanGenre.toLowerCase() !== 'music') {
        queries.push(fetchItunesSongs(`${cleanGenre} top hits`, 8));
      }

      const batches = await Promise.all(queries);
      const seedSongsRows = batches[0] || [];
      const relatedRows = batches.slice(1).flat();

      const seedMapped = mapResultsToArtistsAndSongs(seedSongsRows, cleanGenre || 'Music');
      const relMapped = mapResultsToArtistsAndSongs(relatedRows, cleanGenre || 'Music');

      const combinedArtists = [...relMapped.artists, ...seedMapped.artists];
      const combinedSongs = [...seedMapped.songs.slice(0, 4), ...relMapped.songs];

      const dedupedArtists: DiscoverArtist[] = [];
      const seenA = new Set<string>();
      for (const a of combinedArtists) {
        const k = a.name.toLowerCase();
        if (!seenA.has(k)) {
          seenA.add(k);
          dedupedArtists.push(a);
        }
      }

      const dedupedSongs: DiscoverSong[] = [];
      const seenS = new Set<string>();
      for (const s of combinedSongs) {
        const k = `${s.title.toLowerCase()}::${s.artist.toLowerCase()}`;
        if (!seenS.has(k)) {
          seenS.add(k);
          dedupedSongs.push(s);
        }
      }

      return setCached(cacheKey, {
        artists: dedupedArtists.slice(0, 14),
        songs: dedupedSongs.slice(0, 18),
      });
    });
  }

  return {
    artists: basePool.artists.filter((a) => !excludeSet.has(a.name.toLowerCase())).slice(0, 8),
    songs: basePool.songs.filter((s) => !excludeSet.has(s.title.toLowerCase())).slice(0, 10),
  };
}

export async function warmDiscoverCatalogCache(): Promise<void> {
  try {
    await getInitialDiscoverCatalog('all');
  } catch (err) {
    console.warn('Warm discover cache skipped:', err);
  }
}

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const action = typeof req.query.action === 'string' ? req.query.action : 'catalog';

  try {
    if (action === 'catalog') {
      const genre = typeof req.query.genre === 'string' ? req.query.genre : 'all';
      const data = await getInitialDiscoverCatalog(genre);
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).json(data);
    }

    if (action === 'search') {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      if (!q.trim()) {
        return res.status(400).json({ error: 'Query parameter "q" is required' });
      }
      const data = await searchDiscoverCatalog(q);
      res.setHeader('Cache-Control', 'public, max-age=180');
      return res.status(200).json(data);
    }

    if (action === 'expand') {
      const type = req.query.type === 'song' ? 'song' : 'artist';
      const name = typeof req.query.name === 'string' ? req.query.name : '';
      const artist = typeof req.query.artist === 'string' ? req.query.artist : undefined;
      const genre = typeof req.query.genre === 'string' ? req.query.genre : undefined;
      const excludeRaw = typeof req.query.exclude === 'string' ? req.query.exclude : '';
      const exclude = excludeRaw ? excludeRaw.split(',').slice(0, 40) : [];

      if (!name.trim()) {
        return res.status(400).json({ error: 'Query parameter "name" is required' });
      }

      const data = await expandDiscoverTaste({ type, name, artist, genre, exclude });
      res.setHeader('Cache-Control', 'public, max-age=180');
      return res.status(200).json(data);
    }

    return res.status(400).json({ error: `Unknown discover action: ${action}` });
  } catch (error) {
    console.error('Discover API error:', error);
    return res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to load music discovery catalog',
    });
  }
}
