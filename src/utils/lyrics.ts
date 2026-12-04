interface LyricsResponse {
  found: boolean;
  lyrics: string | null;
  synced?: boolean;
  source?: string;
  trackName?: string;
  artistName?: string;
  suggestions?: LyricsSuggestion[];
}

export interface LyricsSuggestion {
  trackName: string;
  artistName: string;
  albumName?: string;
  synced?: boolean;
}

export interface SyncedLyricLine {
  time: number;
  text: string;
}

export interface LyricsLookupResult {
  lyrics: string | null;
  synced: boolean;
  lines: SyncedLyricLine[];
  suggestions: LyricsSuggestion[];
}

interface LyricsCachePayload {
  expiresAt: number;
  lyrics: string;
}

const CACHE_PREFIX = 'lyrics-cache:';
const LRC_TAG_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

export function parseSyncedLyrics(raw: string): SyncedLyricLine[] {
  if (!raw) return [];
  const parsed: SyncedLyricLine[] = [];

  for (const rawLine of raw.split(/\r?\n/)) {
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    LRC_TAG_REGEX.lastIndex = 0;

    while ((match = LRC_TAG_REGEX.exec(rawLine)) !== null) {
      const mins = parseInt(match[1], 10);
      const secs = parseInt(match[2], 10);
      const fracRaw = match[3] || '0';
      const frac =
        fracRaw.length === 3
          ? parseInt(fracRaw, 10) / 1000
          : fracRaw.length === 2
            ? parseInt(fracRaw, 10) / 100
            : parseInt(fracRaw, 10) / 10;
      timestamps.push(mins * 60 + secs + frac);
    }

    if (timestamps.length === 0) continue;

    const text = rawLine.replace(LRC_TAG_REGEX, '').trim();
    if (!text) continue;

    for (const time of timestamps) {
      parsed.push({ time, text });
    }
  }

  parsed.sort((a, b) => a.time - b.time);
  return parsed;
}

export function stripLrcTimestamps(raw: string): string {
  if (!raw) return '';
  const hasTimestamps = /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(raw);
  if (!hasTimestamps) return raw;
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g, '').trim())
    .filter(Boolean)
    .join('\n');
}

function cacheKey(track: string, artist: string) {
  return `${CACHE_PREFIX}${track.toLowerCase().trim()}::${artist.toLowerCase().trim()}`;
}

function getCachedLyrics(track: string, artist: string): string | null {
  try {
    const raw = localStorage.getItem(cacheKey(track, artist));
    if (!raw) return null;
    const payload = JSON.parse(raw) as LyricsCachePayload;
    if (!payload.lyrics || Date.now() > payload.expiresAt) {
      localStorage.removeItem(cacheKey(track, artist));
      return null;
    }
    return payload.lyrics;
  } catch {
    return null;
  }
}

function setCachedLyrics(track: string, artist: string, lyrics: string) {
  try {
    const payload: LyricsCachePayload = {
      lyrics,
      expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 7,
    };
    localStorage.setItem(cacheKey(track, artist), JSON.stringify(payload));
  } catch {
    // Ignore cache write failures.
  }
}

export const lyricsApi = {
  async lookupLyrics(track: string, artist: string): Promise<LyricsLookupResult> {
    if (!track.trim()) {
      return { lyrics: null, synced: false, lines: [], suggestions: [] };
    }

    const cached = getCachedLyrics(track, artist);
    if (cached) {
      const lines = parseSyncedLyrics(cached);
      return {
        lyrics: cached,
        synced: lines.length > 0,
        lines,
        suggestions: [],
      };
    }

    const params = new URLSearchParams({ track: track.trim() });
    if (artist.trim()) {
      params.set('artist', artist.trim());
    }

    const response = await fetch(`/api/lyrics?${params.toString()}`);
    if (!response.ok) {
      throw new Error(`Lyrics API error: ${response.status}`);
    }

    const data = (await response.json()) as LyricsResponse;
    if (!data.found || !data.lyrics) {
      return {
        lyrics: null,
        synced: false,
        lines: [],
        suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
      };
    }

    setCachedLyrics(track, artist, data.lyrics);
    const lines = parseSyncedLyrics(data.lyrics);
    return {
      lyrics: data.lyrics,
      synced: lines.length > 0,
      lines,
      suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
    };
  },

  async getLyrics(track: string, artist: string): Promise<string | null> {
    const result = await this.lookupLyrics(track, artist);
    return result.lyrics;
  },
};