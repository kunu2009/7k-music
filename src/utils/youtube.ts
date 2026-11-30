import { YouTubeVideo } from '@/types';

const CACHE_PREFIX = 'yt-cache-v4:';
const memoryCache = new Map<string, { expiresAt: number; data: unknown }>();

interface CachePayload<T> {
  expiresAt: number;
  data: T;
}

function getCached<T>(key: string): T | null {
  const mem = memoryCache.get(key);
  if (mem) {
    if (Date.now() <= mem.expiresAt) {
      return mem.data as T;
    }
    memoryCache.delete(key);
  }

  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;

    const payload = JSON.parse(raw) as CachePayload<T>;
    if (Date.now() > payload.expiresAt) {
      localStorage.removeItem(`${CACHE_PREFIX}${key}`);
      return null;
    }

    memoryCache.set(key, payload);
    return payload.data;
  } catch {
    return null;
  }
}

function setCached<T>(key: string, data: T, ttlMs: number) {
  const payload: CachePayload<T> = {
    data,
    expiresAt: Date.now() + ttlMs,
  };
  memoryCache.set(key, payload);

  try {
    localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(payload));
  } catch {
    // Ignore cache write errors (quota/private mode)
  }
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });

  if (!response.ok) {
    let detail = response.statusText;
    try {
      const errBody = (await response.json()) as { error?: string };
      if (errBody?.error) {
        detail = errBody.error;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(`YouTube API error: ${detail || `HTTP ${response.status}`}`);
  }

  return response.json() as Promise<T>;
}

export interface HomeFeedPayload {
  recommended: YouTubeVideo[];
  trending: YouTubeVideo[];
  latest: YouTubeVideo[];
}

export const youtubeApi = {
  /**
   * Fetch Home feed sections in a single batched request
   */
  async getHomeFeed(
    recommendedQuery = 'top pop hit songs official audio',
    maxResults = 12,
    signal?: AbortSignal
  ): Promise<HomeFeedPayload> {
    const cleanQuery = recommendedQuery.trim() || 'top pop hit songs official audio';
    const cacheKey = `home:${cleanQuery.toLowerCase()}:${maxResults}`;
    const cached = getCached<HomeFeedPayload>(cacheKey);
    if (cached && cached.trending.length > 0) {
      return cached;
    }

    const params = new URLSearchParams({
      action: 'home',
      q: cleanQuery,
      maxResults: String(maxResults),
    });

    const data = await fetchJson<HomeFeedPayload>(`/api/youtube?${params.toString()}`, signal);
    if (data.trending?.length > 0 || data.recommended?.length > 0) {
      setCached(cacheKey, data, 1000 * 60 * 15);
    }
    return data;
  },

  /**
   * Fetch trending music videos via backend /api/youtube proxy
   */
  async getTrendingMusicVideos(maxResults = 20, regionCode = 'US', signal?: AbortSignal): Promise<YouTubeVideo[]> {
    try {
      const cacheKey = `trending:${regionCode}:${maxResults}`;
      const cached = getCached<YouTubeVideo[]>(cacheKey);
      if (cached && cached.length > 0) {
        return cached;
      }

      const params = new URLSearchParams({
        action: 'trending',
        maxResults: String(maxResults),
        regionCode,
      });

      const data = await fetchJson<{ items: YouTubeVideo[] }>(`/api/youtube?${params.toString()}`, signal);
      const items = data.items || [];
      if (items.length > 0) {
        setCached(cacheKey, items, 1000 * 60 * 15);
      }
      return items;
    } catch (error) {
      if ((error as Error)?.name !== 'AbortError') {
        console.error('Error fetching trending music videos:', error);
      }
      throw error;
    }
  },

  /**
   * Search for music videos by query via backend /api/youtube proxy
   */
  async searchMusicVideos(
    query: string,
    maxResults = 20,
    pageToken?: string,
    signal?: AbortSignal
  ): Promise<YouTubeVideo[]> {
    try {
      const cacheKey = `search:${query.toLowerCase().trim()}:${maxResults}:${pageToken || ''}`;
      const cached = getCached<YouTubeVideo[]>(cacheKey);
      if (cached) {
        return cached;
      }

      const params = new URLSearchParams({
        action: 'search',
        q: query,
        maxResults: String(maxResults),
      });
      if (pageToken) {
        params.set('pageToken', pageToken);
      }

      const data = await fetchJson<{ items: YouTubeVideo[] }>(`/api/youtube?${params.toString()}`, signal);
      const results = data.items || [];
      setCached(cacheKey, results, 1000 * 60 * 10);
      return results;
    } catch (error) {
      if ((error as Error)?.name !== 'AbortError') {
        console.error('Error searching music videos:', error);
      }
      throw error;
    }
  },

  /**
   * Get detailed information for specific video IDs
   */
  async getVideoDetails(videoIds: string): Promise<YouTubeVideo[]> {
    try {
      if (!videoIds) {
        return [];
      }

      const normalizedIds = videoIds
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
        .sort()
        .join(',');

      const cacheKey = `details:${normalizedIds}`;
      const cached = getCached<YouTubeVideo[]>(cacheKey);
      if (cached) {
        return cached;
      }

      const params = new URLSearchParams({
        action: 'details',
        ids: normalizedIds,
      });

      const data = await fetchJson<{ items: YouTubeVideo[] }>(`/api/youtube?${params.toString()}`);
      const items = data.items || [];
      setCached(cacheKey, items, 1000 * 60 * 60);
      return items;
    } catch (error) {
      console.error('Error fetching video details:', error);
      throw error;
    }
  },

  /**
   * Get related music videos
   */
  async getRelatedVideos(videoId: string, maxResults = 10): Promise<YouTubeVideo[]> {
    try {
      const cacheKey = `related:${videoId}:${maxResults}`;
      const cached = getCached<YouTubeVideo[]>(cacheKey);
      if (cached) {
        return cached;
      }

      const params = new URLSearchParams({
        action: 'related',
        videoId,
        maxResults: String(maxResults),
      });

      const data = await fetchJson<{ items: YouTubeVideo[] }>(`/api/youtube?${params.toString()}`);
      const results = data.items || [];
      setCached(cacheKey, results, 1000 * 60 * 30);
      return results;
    } catch (error) {
      console.error('Error fetching related videos:', error);
      throw error;
    }
  },

  /**
   * Format ISO 8601 duration (or clock string) to readable format (e.g., "3:45")
   */
  formatDuration(duration: string): string {
    if (!duration) return '0:00';
    if (/^\d+:\d{2}(:\d{2})?$/.test(duration.trim())) {
      return duration.trim();
    }

    const match = duration.match(/PT(\d+H)?(\d+M)?(\d+S)?/);
    if (!match) return '0:00';

    const hours = (match[1] || '').replace('H', '');
    const minutes = (match[2] || '').replace('M', '');
    const seconds = (match[3] || '').replace('S', '');

    const h = parseInt(hours, 10) || 0;
    const m = parseInt(minutes, 10) || 0;
    const s = parseInt(seconds, 10) || 0;

    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m}:${s.toString().padStart(2, '0')}`;
  },

  /**
   * Format view count to readable format (e.g., "1.2M views")
   */
  formatViewCount(count: string): string {
    const num = parseInt(count.replace(/\D/g, ''), 10);
    if (Number.isNaN(num)) {
      return count;
    }
    if (num >= 1_000_000_000) {
      return `${(num / 1_000_000_000).toFixed(1)}B views`;
    }
    if (num >= 1_000_000) {
      return `${(num / 1_000_000).toFixed(1)}M views`;
    }
    if (num >= 1_000) {
      return `${(num / 1_000).toFixed(1)}K views`;
    }
    return `${num} views`;
  },
};
