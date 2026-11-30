import { Request, Response } from 'express';

export interface NormalizedYouTubeVideo {
  id: string;
  title: string;
  channelTitle: string;
  thumbnails: {
    default: string;
    medium: string;
    high: string;
    maxres: string;
  };
  viewCount: string;
  publishedAt: string;
  duration: string;
  description: string;
}

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const serverCache = new Map<string, CacheEntry<NormalizedYouTubeVideo[]>>();
const CACHE_TTL_MS = 1000 * 60 * 15; // 15 minutes
const YT_BASE_URL = 'https://www.googleapis.com/youtube/v3';

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

function getApiKey(): string | undefined {
  const key = process.env.YOUTUBE_API_KEY || process.env.VITE_YOUTUBE_API_KEY;
  return key && key.trim().length > 0 ? key.trim() : undefined;
}

function getCached(key: string): NormalizedYouTubeVideo[] | null {
  const entry = serverCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    serverCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCached(key: string, data: NormalizedYouTubeVideo[], ttlMs = CACHE_TTL_MS) {
  if (serverCache.size > 250) {
    const firstKey = serverCache.keys().next().value;
    if (firstKey) serverCache.delete(firstKey);
  }
  serverCache.set(key, { expiresAt: Date.now() + ttlMs, data });
}

function isValidVideoId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(id);
}

function parseClockDurationToIso(text?: string): string {
  if (!text) return 'PT0S';
  if (text.startsWith('PT')) return text;

  const parts = text
    .trim()
    .split(':')
    .map((p) => parseInt(p, 10));

  if (parts.some((n) => Number.isNaN(n))) return 'PT0S';

  if (parts.length === 3) {
    return `PT${parts[0]}H${parts[1]}M${parts[2]}S`;
  }
  if (parts.length === 2) {
    return `PT${parts[0]}M${parts[1]}S`;
  }
  if (parts.length === 1) {
    return `PT${parts[0]}S`;
  }
  return 'PT0S';
}

function isoDurationToSeconds(iso?: string): number {
  if (!iso) return 0;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const h = parseInt(match[1] || '0', 10) || 0;
  const m = parseInt(match[2] || '0', 10) || 0;
  const s = parseInt(match[3] || '0', 10) || 0;
  return h * 3600 + m * 60 + s;
}

const HARD_NON_SONG_PATTERNS: RegExp[] = [
  /\bmashup\b/i,
  /\bmash\s*up\b/i,
  /\bmegamix\b/i,
  /\bnon[-\s]?stop\b/i,
  /\bjukebox\b/i,
  /\bmedley\b/i,
  /\bfull\s+album\b/i,
  /\bplaylist\b/i,
  /\btop\s+\d+\s*(songs?|hits|tracks)\b/i,
  /\bcompilation\b/i,
  /\b\d+\s*hours?\b/i,
  /\b1\s*hr\b/i,
  /\breaction\b/i,
  /\breacting\b/i,
  /\breview\b/i,
  /\bexplained\b/i,
  /\btutorial\b/i,
  /\bhow\s+to\b/i,
  /\bguitar\s+lesson\b/i,
  /\bchords?\b/i,
  /\bkaraoke\b/i,
  /\bpodcast\b/i,
  /\binterview\b/i,
  /\bvlog\b/i,
  /\bunboxing\b/i,
  /\bgameplay\b/i,
  /\btrailer\b/i,
  /\bteaser\b/i,
  /\bmaking\s+of\b/i,
  /\bbehind\s+the\s+scenes\b/i,
  /\bwhatsapp\s+status\b/i,
  /\bstatus\s+video\b/i,
  /#shorts?\b/i,
  /\bslowed\b/i,
  /\breverb\b/i,
  /\bsped\s+up\b/i,
  /\bspeed\s+up\b/i,
  /\bnightcore\b/i,
  /\b8d\s+audio\b/i,
  /\bbass\s+boosted\b/i,
  /\bfull\s+concert\b/i,
  /\bfull\s+movie\b/i,
];

const SOFT_MIX_PATTERNS: RegExp[] = [
  /\bmixtape\b/i,
  /\bmix\b/i,
  /\bbest\s+of\b/i,
  /\blooped\b/i,
  /\bsession\b/i,
];

function isProperSongCandidate(
  video: NormalizedYouTubeVideo,
  userQuery = '',
  strict = true
): boolean {
  const lowerQuery = userQuery.toLowerCase();
  const text = `${video.title} ${video.channelTitle}`.toLowerCase();
  const seconds = isoDurationToSeconds(video.duration);

  // Reject YouTube Shorts / snippets (< 65s) and long mixes/albums/podcasts (> 9m 30s)
  if (seconds > 0 && (seconds < 65 || seconds > (strict ? 540 : 720))) {
    return false;
  }

  for (const pattern of HARD_NON_SONG_PATTERNS) {
    if (pattern.test(text)) {
      // Allow only if the user explicitly searched for that specific term
      const matched = text.match(pattern)?.[0]?.toLowerCase() || '';
      if (!matched || !lowerQuery.includes(matched.trim())) {
        return false;
      }
    }
  }

  if (strict) {
    for (const pattern of SOFT_MIX_PATTERNS) {
      if (pattern.test(text)) {
        const matched = text.match(pattern)?.[0]?.toLowerCase() || '';
        if (!matched || !lowerQuery.includes(matched.trim())) {
          return false;
        }
      }
    }
  }

  return true;
}

function scoreSongRelevance(video: NormalizedYouTubeVideo): number {
  let score = 0;
  const titleLower = video.title.toLowerCase();
  const channelLower = video.channelTitle.toLowerCase();
  const seconds = isoDurationToSeconds(video.duration);
  const views = parseInt(video.viewCount || '0', 10) || 0;

  if (/-\s*topic$/i.test(video.channelTitle)) score += 9;
  if (/vevo/i.test(channelLower)) score += 7;
  if (titleLower.includes('official audio') || titleLower.includes('official music video')) score += 5;
  else if (titleLower.includes('official video') || titleLower.includes('lyric video')) score += 3;

  if (seconds >= 110 && seconds <= 330) score += 4;
  if (views >= 5_000_000) score += 4;
  else if (views >= 500_000) score += 2;

  if (/\b(cover|acoustic version|piano version|ringtone|parody)\b/i.test(titleLower)) {
    score -= 5;
  }

  return score;
}

function filterAndRankProperSongs(
  items: NormalizedYouTubeVideo[],
  options: { query?: string; maxResults?: number } = {}
): NormalizedYouTubeVideo[] {
  const query = options.query || '';
  const maxResults = options.maxResults || 20;

  const deduped: NormalizedYouTubeVideo[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      deduped.push(item);
    }
  }

  let filtered = deduped.filter((v) => isProperSongCandidate(v, query, true));
  if (filtered.length < Math.min(4, deduped.length)) {
    filtered = deduped.filter((v) => isProperSongCandidate(v, query, false));
  }

  // Stable rank: prefer official audio/- Topic/VEVO/clean song lengths while preserving order ties
  return filtered
    .map((item, idx) => ({ item, idx, score: scoreSongRelevance(item) }))
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .map((entry) => entry.item)
    .slice(0, maxResults);
}

function parseViewCountToNumericString(text?: string): string {
  if (!text) return '0';
  const cleaned = text.replace(/views?/i, '').replace(/,/g, '').trim().toUpperCase();
  if (/^\d+$/.test(cleaned)) return cleaned;

  const suffixMatch = cleaned.match(/^([\d.]+)\s*([KMB])$/);
  if (suffixMatch) {
    const num = parseFloat(suffixMatch[1]);
    const unit = suffixMatch[2];
    const mult = unit === 'B' ? 1_000_000_000 : unit === 'M' ? 1_000_000 : 1_000;
    if (!Number.isNaN(num)) {
      return Math.round(num * mult).toString();
    }
  }

  const digits = cleaned.replace(/\D/g, '');
  return digits || '0';
}

function parseRelativeTimeToIso(text?: string): string {
  if (!text) return new Date().toISOString();
  const parsedDate = Date.parse(text);
  if (!Number.isNaN(parsedDate) && /^\d{4}-\d{2}-\d{2}/.test(text)) {
    return new Date(parsedDate).toISOString();
  }

  const now = Date.now();
  const match = text.toLowerCase().match(/(\d+)\s*(s|sec|second|m|min|minute|h|hr|hour|d|day|w|wk|week|mo|month|y|yr|year)/);
  if (!match) return new Date(now).toISOString();

  const amount = parseInt(match[1], 10);
  const unit = match[2];
  let ms = 0;

  if (unit.startsWith('s')) ms = amount * 1000;
  else if (unit === 'm' || unit.startsWith('min')) ms = amount * 60_000;
  else if (unit.startsWith('h')) ms = amount * 3_600_000;
  else if (unit.startsWith('d')) ms = amount * 86_400_000;
  else if (unit.startsWith('w')) ms = amount * 7 * 86_400_000;
  else if (unit.startsWith('mo')) ms = amount * 30 * 86_400_000;
  else if (unit.startsWith('y')) ms = amount * 365 * 86_400_000;

  return new Date(now - ms).toISOString();
}

function buildThumbnails(videoId: string, providedUrl?: string) {
  return {
    default: `https://i.ytimg.com/vi/${videoId}/default.jpg`,
    medium: providedUrl || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
    high: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    maxres: `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
  };
}

function extractJsonVar(html: string, varName: string): Record<string, unknown> | null {
  const marker = `var ${varName} = `;
  const startIdx = html.indexOf(marker);
  if (startIdx === -1) return null;

  const jsonStart = startIdx + marker.length;
  const endIdx = html.indexOf(';</script>', jsonStart);
  if (endIdx === -1) return null;

  try {
    return JSON.parse(html.slice(jsonStart, endIdx)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

interface TextRun {
  text?: string;
}

interface VideoRenderer {
  videoId?: string;
  title?: { simpleText?: string; runs?: TextRun[] };
  ownerText?: { runs?: TextRun[] };
  longBylineText?: { runs?: TextRun[] };
  shortBylineText?: { runs?: TextRun[] };
  lengthText?: { simpleText?: string };
  viewCountText?: { simpleText?: string };
  shortViewCountText?: { simpleText?: string };
  publishedTimeText?: { simpleText?: string };
  thumbnail?: { thumbnails?: Array<{ url?: string }> };
  detailedMetadataSnippets?: Array<{ snippetText?: { runs?: TextRun[] } }>;
}

interface LockupMetadataPart {
  text?: { content?: string };
}

interface LockupViewModel {
  contentId?: string;
  contentType?: string;
  contentImage?: {
    thumbnailViewModel?: {
      image?: { sources?: Array<{ url?: string }> };
      overlays?: Array<{
        thumbnailBottomOverlayViewModel?: {
          badges?: Array<{
            thumbnailBadgeViewModel?: { text?: string };
          }>;
        };
      }>;
    };
  };
  metadata?: {
    lockupMetadataViewModel?: {
      title?: { content?: string };
      metadata?: {
        contentMetadataViewModel?: {
          metadataRows?: Array<{ metadataParts?: LockupMetadataPart[] }>;
        };
      };
    };
  };
}

function readRunsText(runs?: TextRun[]): string {
  return (runs || []).map((r) => r.text || '').join('').trim();
}

function mapVideoRenderer(v: VideoRenderer): NormalizedYouTubeVideo | null {
  if (!isValidVideoId(v.videoId)) return null;
  const title = v.title?.simpleText || readRunsText(v.title?.runs);
  if (!title) return null;

  const channelTitle =
    readRunsText(v.ownerText?.runs) ||
    readRunsText(v.longBylineText?.runs) ||
    readRunsText(v.shortBylineText?.runs) ||
    'YouTube Music';

  const thumbList = v.thumbnail?.thumbnails || [];
  const bestThumb = thumbList[thumbList.length - 1]?.url || thumbList[0]?.url;

  return {
    id: v.videoId,
    title,
    channelTitle,
    thumbnails: buildThumbnails(v.videoId, bestThumb),
    viewCount: parseViewCountToNumericString(v.viewCountText?.simpleText || v.shortViewCountText?.simpleText),
    publishedAt: parseRelativeTimeToIso(v.publishedTimeText?.simpleText),
    duration: parseClockDurationToIso(v.lengthText?.simpleText),
    description: readRunsText(v.detailedMetadataSnippets?.[0]?.snippetText?.runs),
  };
}

function mapLockupViewModel(l: LockupViewModel): NormalizedYouTubeVideo | null {
  if (!isValidVideoId(l.contentId)) return null;
  if (l.contentType && l.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') return null;

  const meta = l.metadata?.lockupMetadataViewModel;
  const title = meta?.title?.content?.trim();
  if (!title) return null;

  const rows = meta?.metadata?.contentMetadataViewModel?.metadataRows || [];
  const channelTitle = rows[0]?.metadataParts?.[0]?.text?.content?.trim() || 'YouTube Music';
  const secondRowParts = rows[1]?.metadataParts?.map((p) => p.text?.content || '') || [];
  const viewsText = secondRowParts.find((part) => /\d/.test(part) && !part.includes('ago')) || '';
  const publishedText = secondRowParts.find((part) => part.includes('ago')) || '';

  const thumbSources = l.contentImage?.thumbnailViewModel?.image?.sources || [];
  const thumbUrl = thumbSources[thumbSources.length - 1]?.url || thumbSources[0]?.url;
  const durationBadge =
    l.contentImage?.thumbnailViewModel?.overlays?.[0]?.thumbnailBottomOverlayViewModel?.badges?.[0]
      ?.thumbnailBadgeViewModel?.text;

  return {
    id: l.contentId,
    title,
    channelTitle,
    thumbnails: buildThumbnails(l.contentId, thumbUrl),
    viewCount: parseViewCountToNumericString(viewsText),
    publishedAt: parseRelativeTimeToIso(publishedText),
    duration: parseClockDurationToIso(durationBadge),
    description: '',
  };
}

interface DataApiItem {
  id: string | { videoId?: string };
  snippet?: {
    title?: string;
    channelTitle?: string;
    publishedAt?: string;
    description?: string;
    thumbnails?: {
      default?: { url?: string };
      medium?: { url?: string };
      high?: { url?: string };
      maxres?: { url?: string };
    };
  };
  contentDetails?: { duration?: string };
  statistics?: { viewCount?: string };
}

function transformDataApiItems(items: DataApiItem[]): NormalizedYouTubeVideo[] {
  return items
    .map((item): NormalizedYouTubeVideo | null => {
      const id = typeof item.id === 'string' ? item.id : item.id?.videoId;
      if (!isValidVideoId(id) || !item.snippet) return null;

      return {
        id,
        title: item.snippet.title || 'Untitled',
        channelTitle: item.snippet.channelTitle || 'YouTube',
        thumbnails: {
          default: item.snippet.thumbnails?.default?.url || `https://i.ytimg.com/vi/${id}/default.jpg`,
          medium: item.snippet.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
          high: item.snippet.thumbnails?.high?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          maxres:
            item.snippet.thumbnails?.maxres?.url ||
            item.snippet.thumbnails?.high?.url ||
            `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
        },
        viewCount: item.statistics?.viewCount || '0',
        publishedAt: item.snippet.publishedAt || new Date().toISOString(),
        duration: item.contentDetails?.duration || 'PT0S',
        description: item.snippet.description || '',
      };
    })
    .filter((v): v is NormalizedYouTubeVideo => v !== null);
}

async function fetchDataApiDetails(videoIds: string[], apiKey: string): Promise<NormalizedYouTubeVideo[]> {
  if (videoIds.length === 0) return [];
  const url = `${YT_BASE_URL}/videos?part=snippet,contentDetails,statistics&id=${encodeURIComponent(
    videoIds.join(',')
  )}&key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`YouTube Data API error: ${res.status}`);
  }
  const json = (await res.json()) as { items?: DataApiItem[] };
  return transformDataApiItems(json.items || []);
}

const inFlightRequests = new Map<string, Promise<NormalizedYouTubeVideo[]>>();

function collectSearchVideosFromNode(
  node: unknown,
  videos: NormalizedYouTubeVideo[],
  seen: Set<string>,
  maxResults: number,
  depth = 0
): void {
  if (!node || typeof node !== 'object' || videos.length >= maxResults || depth > 14) {
    return;
  }

  if (Array.isArray(node)) {
    for (const item of node) {
      collectSearchVideosFromNode(item, videos, seen, maxResults, depth + 1);
      if (videos.length >= maxResults) return;
    }
    return;
  }

  const record = node as Record<string, unknown>;

  if (record.playlistVideoRenderer && typeof record.playlistVideoRenderer === 'object') {
    const mapped = mapVideoRenderer(record.playlistVideoRenderer as VideoRenderer);
    if (mapped && !seen.has(mapped.id)) {
      seen.add(mapped.id);
      videos.push(mapped);
      if (videos.length >= maxResults) return;
    }
  }

  if (record.videoRenderer && typeof record.videoRenderer === 'object') {
    const mapped = mapVideoRenderer(record.videoRenderer as VideoRenderer);
    if (mapped && !seen.has(mapped.id)) {
      seen.add(mapped.id);
      videos.push(mapped);
      if (videos.length >= maxResults) return;
    }
  }

  if (record.lockupViewModel && typeof record.lockupViewModel === 'object') {
    const mapped = mapLockupViewModel(record.lockupViewModel as LockupViewModel);
    if (mapped && !seen.has(mapped.id)) {
      seen.add(mapped.id);
      videos.push(mapped);
      if (videos.length >= maxResults) return;
    }
  }

  for (const [key, value] of Object.entries(record)) {
    if (
      key === 'playlistVideoRenderer' ||
      key === 'videoRenderer' ||
      key === 'lockupViewModel' ||
      key === 'trackingParams'
    ) {
      continue;
    }
    if (value && typeof value === 'object') {
      collectSearchVideosFromNode(value, videos, seen, maxResults, depth + 1);
      if (videos.length >= maxResults) return;
    }
  }
}

async function scrapeYouTubeSearch(query: string, maxResults: number): Promise<NormalizedYouTubeVideo[]> {
  // sp=EgIQAQ%3D%3D restricts YouTube search to video items rather than playlist/mix shelves
  const urls = [
    `https://www.youtube.com/results?sp=EgIQAQ%3D%3D&search_query=${encodeURIComponent(query)}`,
    `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
  ];

  for (const url of urls) {
    const res = await fetch(url, { headers: BROWSER_HEADERS });
    if (!res.ok) {
      throw new Error(`YouTube search request failed (${res.status})`);
    }

    const html = await res.text();
    const data = extractJsonVar(html, 'ytInitialData');
    if (!data) {
      continue;
    }

    const primaryContents =
      (
        data as {
          contents?: {
            twoColumnSearchResultsRenderer?: {
              primaryContents?: unknown;
            };
          };
        }
      )?.contents?.twoColumnSearchResultsRenderer?.primaryContents ?? data;

    const videos: NormalizedYouTubeVideo[] = [];
    const seen = new Set<string>();
    collectSearchVideosFromNode(primaryContents, videos, seen, maxResults);

    if (videos.length > 0) {
      return videos;
    }
  }

  return [];
}

function runDeduplicated(
  key: string,
  fetcher: () => Promise<NormalizedYouTubeVideo[]>
): Promise<NormalizedYouTubeVideo[]> {
  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing;
  }

  const promise = fetcher().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, promise);
  return promise;
}

interface ChartSeed {
  title: string;
  artist: string;
}

async function fetchChartSeeds(
  regionCode = 'US',
  count = 16,
  source: 'top' | 'latest' = 'top'
): Promise<ChartSeed[]> {
  const cc = /^[a-zA-Z]{2}$/.test(regionCode) ? regionCode.toLowerCase() : 'us';

  if (source === 'top') {
    try {
      const res = await fetch(`https://itunes.apple.com/${cc}/rss/topsongs/limit=${count}/json`, {
        headers: BROWSER_HEADERS,
      });
      if (res.ok) {
        const json = (await res.json()) as {
          feed?: {
            entry?: Array<{
              'im:name'?: { label?: string };
              'im:artist'?: { label?: string };
            }>;
          };
        };
        const entries = json.feed?.entry || [];
        const seeds = entries
          .map((e) => ({
            title: e['im:name']?.label?.trim() || '',
            artist: e['im:artist']?.label?.trim() || '',
          }))
          .filter((s) => s.title && s.artist);
        if (seeds.length > 0) return seeds;
      }
    } catch {
      // Fallback to Deezer global chart below
    }
  }

  try {
    const res = await fetch(`https://api.deezer.com/chart/0/tracks?limit=${count}`, {
      headers: BROWSER_HEADERS,
    });
    if (res.ok) {
      const json = (await res.json()) as {
        data?: Array<{
          title_short?: string;
          title?: string;
          artist?: { name?: string };
        }>;
      };
      const items = (json.data || [])
        .map((t) => ({
          title: (t.title_short || t.title || '').trim(),
          artist: (t.artist?.name || '').trim(),
        }))
        .filter((s) => s.title && s.artist);
      if (items.length > 0) return items;
    }
  } catch {
    // Fallback to clean song search
  }

  return [];
}

async function resolveChartSeedsToSongs(
  seeds: ChartSeed[],
  maxResults: number
): Promise<NormalizedYouTubeVideo[]> {
  const targetSeeds = seeds.slice(0, maxResults);
  const resolved = await Promise.all(
    targetSeeds.map(async (seed): Promise<NormalizedYouTubeVideo | null> => {
      try {
        const candidates = await scrapeYouTubeSearch(`${seed.title} ${seed.artist} official audio`, 6);
        const clean = filterAndRankProperSongs(candidates, {
          query: `${seed.title} ${seed.artist}`,
          maxResults: 3,
        });
        const best = clean[0] || candidates[0];
        if (!best) return null;
        return {
          ...best,
          title: seed.title,
          channelTitle: seed.artist,
        };
      } catch {
        return null;
      }
    })
  );

  const unique: NormalizedYouTubeVideo[] = [];
  const seen = new Set<string>();
  for (const item of resolved) {
    if (item && !seen.has(item.id)) {
      seen.add(item.id);
      unique.push(item);
    }
  }
  return unique;
}

export async function searchYouTubeVideos(
  query: string,
  maxResults = 20,
  pageToken?: string
): Promise<NormalizedYouTubeVideo[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];

  const capped = Math.min(Math.max(maxResults, 1), 50);
  const cacheKey = `search-v2:${cleanQuery.toLowerCase()}:${capped}:${pageToken || ''}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  return runDeduplicated(cacheKey, async () => {
    const apiKey = getApiKey();
    if (apiKey) {
      try {
        let url = `${YT_BASE_URL}/search?part=snippet&type=video&videoCategoryId=10&maxResults=${Math.min(
          capped * 2,
          50
        )}&q=${encodeURIComponent(cleanQuery)}&key=${encodeURIComponent(apiKey)}`;
        if (pageToken) {
          url += `&pageToken=${encodeURIComponent(pageToken)}`;
        }
        const res = await fetch(url);
        if (res.ok) {
          const data = (await res.json()) as { items?: DataApiItem[] };
          const ids = (data.items || [])
            .map((item) => (typeof item.id === 'string' ? item.id : item.id?.videoId))
            .filter(isValidVideoId);
          const detailed = await fetchDataApiDetails(ids, apiKey);
          const songs = filterAndRankProperSongs(detailed, { query: cleanQuery, maxResults: capped });
          if (songs.length > 0) {
            setCached(cacheKey, songs);
            return songs;
          }
        }
      } catch (err) {
        console.warn('YouTube Data API search fallback triggered:', err);
      }
    }

    const poolSize = Math.min(Math.max(capped * 2, 20), 40);
    const hasMusicHint = /\b(song|audio|track|music|official|lyrics?|remix|album|mashup)\b/i.test(cleanQuery);
    const searchQueries = hasMusicHint
      ? [cleanQuery]
      : [`${cleanQuery} song official audio`, cleanQuery];

    const batches = await Promise.all(
      searchQueries.map((q) => scrapeYouTubeSearch(q, poolSize).catch(() => []))
    );
    const combined = batches.flat();
    const filtered = filterAndRankProperSongs(combined, { query: cleanQuery, maxResults: capped });

    if (filtered.length > 0) {
      setCached(cacheKey, filtered);
    }
    return filtered;
  });
}

export async function getTrendingMusicVideos(
  maxResults = 20,
  regionCode = 'US'
): Promise<NormalizedYouTubeVideo[]> {
  const capped = Math.min(Math.max(maxResults, 1), 50);
  const cacheKey = `trending-v2:${regionCode}:${capped}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  return runDeduplicated(cacheKey, async () => {
    const apiKey = getApiKey();
    if (apiKey) {
      try {
        const url = `${YT_BASE_URL}/videos?part=snippet,contentDetails,statistics&chart=mostPopular&videoCategoryId=10&maxResults=${Math.min(
          capped * 2,
          50
        )}&regionCode=${encodeURIComponent(regionCode)}&key=${encodeURIComponent(apiKey)}`;
        const res = await fetch(url);
        if (res.ok) {
          const data = (await res.json()) as { items?: DataApiItem[] };
          const items = filterAndRankProperSongs(transformDataApiItems(data.items || []), {
            maxResults: capped,
          });
          if (items.length > 0) {
            setCached(cacheKey, items);
            return items;
          }
        }
      } catch (err) {
        console.warn('YouTube Data API trending fallback triggered:', err);
      }
    }

    // Resolve live Top Songs chart entries directly to official single tracks
    const chartSeeds = await fetchChartSeeds(regionCode, Math.min(capped + 4, 22), 'top');
    if (chartSeeds.length > 0) {
      const chartSongs = await resolveChartSeedsToSongs(chartSeeds, capped);
      if (chartSongs.length >= Math.min(4, capped)) {
        setCached(cacheKey, chartSongs, 1000 * 60 * 30);
        return chartSongs;
      }
    }

    const fallbackRaw = await scrapeYouTubeSearch('billboard top songs official audio', capped * 2);
    const filtered = filterAndRankProperSongs(fallbackRaw, { maxResults: capped });
    if (filtered.length > 0) {
      setCached(cacheKey, filtered);
    }
    return filtered;
  });
}

async function getLatestSingleSongs(maxResults = 12): Promise<NormalizedYouTubeVideo[]> {
  const cacheKey = `latest-v2:${maxResults}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  return runDeduplicated(cacheKey, async () => {
    const seeds = await fetchChartSeeds('US', Math.min(maxResults + 4, 18), 'latest');
    if (seeds.length > 0) {
      const resolved = await resolveChartSeedsToSongs(seeds, maxResults);
      if (resolved.length >= Math.min(4, maxResults)) {
        setCached(cacheKey, resolved, 1000 * 60 * 30);
        return resolved;
      }
    }

    const raw = await scrapeYouTubeSearch('new hit songs 2026 official audio', maxResults * 2);
    const filtered = filterAndRankProperSongs(raw, { maxResults });
    if (filtered.length > 0) {
      setCached(cacheKey, filtered);
    }
    return filtered;
  });
}

export async function getHomeMusicFeed(
  recommendedQuery = 'top pop hit songs official audio',
  maxResults = 12,
  regionCode = 'US'
): Promise<{
  recommended: NormalizedYouTubeVideo[];
  trending: NormalizedYouTubeVideo[];
  latest: NormalizedYouTubeVideo[];
}> {
  const capped = Math.min(Math.max(maxResults, 1), 30);
  const cleanRecQuery = recommendedQuery.trim() || 'top pop hit songs official audio';

  const [recommended, trending, latest] = await Promise.all([
    searchYouTubeVideos(cleanRecQuery, capped),
    getTrendingMusicVideos(capped, regionCode),
    getLatestSingleSongs(capped),
  ]);

  return {
    recommended,
    trending,
    latest,
  };
}

export async function warmYouTubeHomeCache(): Promise<void> {
  try {
    await getHomeMusicFeed('top pop hit songs official audio', 12, 'US');
  } catch (err) {
    console.warn('Warm home cache skipped:', err);
  }
}

export async function getYouTubeVideoDetails(videoIds: string): Promise<NormalizedYouTubeVideo[]> {
  const ids = videoIds
    .split(',')
    .map((id) => id.trim())
    .filter(isValidVideoId);

  if (ids.length === 0) return [];

  const normalizedKey = [...ids].sort().join(',');
  const cacheKey = `details:${normalizedKey}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const apiKey = getApiKey();
  if (apiKey) {
    try {
      const items = await fetchDataApiDetails(ids, apiKey);
      if (items.length > 0) {
        setCached(cacheKey, items);
        return items;
      }
    } catch (err) {
      console.warn('YouTube Data API details fallback triggered:', err);
    }
  }

  const results = await Promise.all(
    ids.slice(0, 10).map(async (id): Promise<NormalizedYouTubeVideo | null> => {
      try {
        const res = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(id)}`, {
          headers: BROWSER_HEADERS,
        });
        if (!res.ok) return null;
        const html = await res.text();
        const playerResp = extractJsonVar(html, 'ytInitialPlayerResponse') as {
          videoDetails?: {
            videoId?: string;
            title?: string;
            author?: string;
            lengthSeconds?: string;
            viewCount?: string;
            shortDescription?: string;
          };
          microformat?: {
            playerMicroformatRenderer?: {
              publishDate?: string;
            };
          };
        } | null;

        const details = playerResp?.videoDetails;
        if (!details || !isValidVideoId(details.videoId)) return null;

        const secs = parseInt(details.lengthSeconds || '0', 10) || 0;
        const mins = Math.floor(secs / 60);
        const remSecs = secs % 60;
        const hrs = Math.floor(mins / 60);
        const remMins = mins % 60;
        const duration = hrs > 0 ? `PT${hrs}H${remMins}M${remSecs}S` : `PT${mins}M${remSecs}S`;

        return {
          id: details.videoId,
          title: details.title || 'Untitled',
          channelTitle: details.author || 'YouTube',
          thumbnails: buildThumbnails(details.videoId),
          viewCount: details.viewCount || '0',
          publishedAt: playerResp?.microformat?.playerMicroformatRenderer?.publishDate || new Date().toISOString(),
          duration,
          description: details.shortDescription || '',
        };
      } catch {
        return null;
      }
    })
  );

  const valid = results.filter((v): v is NormalizedYouTubeVideo => v !== null);
  setCached(cacheKey, valid);
  return valid;
}

export async function getRelatedMusicVideos(
  videoId: string,
  maxResults = 10
): Promise<NormalizedYouTubeVideo[]> {
  if (!isValidVideoId(videoId)) return [];

  const capped = Math.min(Math.max(maxResults, 1), 30);
  const cacheKey = `related:${videoId}:${capped}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      headers: BROWSER_HEADERS,
    });
    if (res.ok) {
      const html = await res.text();
      const data = extractJsonVar(html, 'ytInitialData') as {
        contents?: {
          twoColumnWatchNextResults?: {
            secondaryResults?: {
              secondaryResults?: {
                results?: Array<{
                  compactVideoRenderer?: VideoRenderer;
                  lockupViewModel?: LockupViewModel;
                }>;
              };
            };
          };
        };
      } | null;

      const secondaryResults =
        data?.contents?.twoColumnWatchNextResults?.secondaryResults?.secondaryResults?.results || [];

      const collected: NormalizedYouTubeVideo[] = [];
      const seen = new Set<string>([videoId]);

      const pushCandidate = (item: {
        compactVideoRenderer?: VideoRenderer;
        lockupViewModel?: LockupViewModel;
      }) => {
        const mapped = item.compactVideoRenderer
          ? mapVideoRenderer(item.compactVideoRenderer)
          : item.lockupViewModel
            ? mapLockupViewModel(item.lockupViewModel)
            : null;

        if (mapped && !seen.has(mapped.id)) {
          seen.add(mapped.id);
          collected.push(mapped);
        }
      };

      for (const entry of secondaryResults) {
        if (entry.compactVideoRenderer || entry.lockupViewModel) {
          pushCandidate(entry);
        } else {
          const nested = (
            entry as {
              itemSectionRenderer?: {
                contents?: Array<{
                  compactVideoRenderer?: VideoRenderer;
                  lockupViewModel?: LockupViewModel;
                }>;
              };
            }
          ).itemSectionRenderer?.contents;

          if (Array.isArray(nested)) {
            for (const sub of nested) {
              pushCandidate(sub);
              if (collected.length >= capped) break;
            }
          }
        }
        if (collected.length >= capped) break;
      }

      if (collected.length > 0) {
        const cleanRelated = filterAndRankProperSongs(collected, { maxResults: capped });
        if (cleanRelated.length > 0) {
          setCached(cacheKey, cleanRelated);
          return cleanRelated;
        }
      }

      // Fallback using the current video's title/author
      const playerResp = extractJsonVar(html, 'ytInitialPlayerResponse') as {
        videoDetails?: { title?: string; author?: string };
      } | null;
      const seedQuery = `${playerResp?.videoDetails?.author || ''} ${
        playerResp?.videoDetails?.title || ''
      }`.trim();

      if (seedQuery) {
        const searchFallback = await scrapeYouTubeSearch(`${seedQuery} official audio`, capped * 2);
        const filtered = filterAndRankProperSongs(
          searchFallback.filter((v) => v.id !== videoId),
          { maxResults: capped }
        );
        setCached(cacheKey, filtered);
        return filtered;
      }
    }
  } catch (err) {
    console.warn('Related videos fetch error:', err);
  }

  return [];
}

interface ImportPlaylistResult {
  source: 'spotify' | 'youtube' | 'apple' | 'custom';
  playlistName: string;
  totalFound: number;
  tracks: NormalizedYouTubeVideo[];
  unresolvedCount: number;
}

async function resolveSeedBatchToSongs(
  seeds: Array<{ title: string; artist?: string }>,
  limit = 35
): Promise<{ tracks: NormalizedYouTubeVideo[]; unresolvedCount: number }> {
  const cleanSeeds = seeds
    .map((s) => ({
      title: (s.title || '').trim(),
      artist: (s.artist || '').trim(),
    }))
    .filter((s) => s.title.length > 0)
    .slice(0, limit);

  const results: Array<NormalizedYouTubeVideo | null> = [];
  const CONCURRENCY = 4;

  for (let i = 0; i < cleanSeeds.length; i += CONCURRENCY) {
    const batch = cleanSeeds.slice(i, i + CONCURRENCY);
    const batchResolved = await Promise.all(
      batch.map(async (seed): Promise<NormalizedYouTubeVideo | null> => {
        try {
          const primaryQuery = seed.artist
            ? `${seed.title} ${seed.artist} official audio`
            : `${seed.title} song official audio`;
          let candidates = await scrapeYouTubeSearch(primaryQuery, 5).catch(() => []);
          if (candidates.length === 0) {
            const fallbackQuery = seed.artist ? `${seed.title} ${seed.artist}` : seed.title;
            candidates = await scrapeYouTubeSearch(fallbackQuery, 5).catch(() => []);
          }
          const ranked = filterAndRankProperSongs(candidates, {
            query: `${seed.title} ${seed.artist}`.trim(),
            maxResults: 3,
          });
          const best = ranked[0] || candidates[0];
          if (!best) return null;
          return {
            ...best,
            title: seed.title,
            channelTitle: seed.artist || best.channelTitle,
          };
        } catch {
          return null;
        }
      })
    );
    results.push(...batchResolved);
  }

  const tracks: NormalizedYouTubeVideo[] = [];
  const seen = new Set<string>();
  let unresolvedCount = 0;

  for (const item of results) {
    if (!item) {
      unresolvedCount += 1;
      continue;
    }
    if (!seen.has(item.id)) {
      seen.add(item.id);
      tracks.push(item);
    }
  }

  return { tracks, unresolvedCount };
}

function extractYouTubePlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (/^(PL|OLAK5uy_|UU|FL)[a-zA-Z0-9_-]{8,}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    const listParam = parsed.searchParams.get('list');
    if (listParam && /^[a-zA-Z0-9_-]{8,}$/.test(listParam)) {
      return listParam;
    }
  } catch {
    // not a valid URL
  }
  return null;
}

function extractNextDataJson(html: string): Record<string, unknown> | null {
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(match[1]) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function importPlaylistFromUrl(rawInput: string): Promise<ImportPlaylistResult> {
  const cleanInput = rawInput.trim();
  if (!cleanInput) {
    throw new Error('Please enter a Spotify, YouTube Music, or Apple Music playlist URL.');
  }

  // 1) YouTube / YouTube Music playlist URL or direct list ID
  const ytListId = extractYouTubePlaylistId(cleanInput);
  if (ytListId) {
    if (ytListId.startsWith('RD')) {
      throw new Error('YouTube Mix URLs (RD...) are dynamic. Please share a saved or public playlist URL (PL... or OLAK5uy_...).');
    }

    const res = await fetch(`https://www.youtube.com/playlist?list=${encodeURIComponent(ytListId)}`, {
      headers: BROWSER_HEADERS,
    });
    if (!res.ok) {
      throw new Error('Could not reach that YouTube playlist. Make sure it is Public or Unlisted.');
    }

    const html = await res.text();
    const data = extractJsonVar(html, 'ytInitialData') as {
      header?: {
        playlistHeaderRenderer?: { title?: { simpleText?: string } };
        pageHeaderRenderer?: { pageTitle?: string };
      };
      microformat?: { microformatDataRenderer?: { title?: string } };
    } | null;

    if (!data) {
      throw new Error('Could not read playlist tracks. Ensure the playlist is Public or Unlisted.');
    }

    const rawName =
      data.header?.playlistHeaderRenderer?.title?.simpleText ||
      data.header?.pageHeaderRenderer?.pageTitle ||
      data.microformat?.microformatDataRenderer?.title ||
      'Imported YouTube Playlist';
    const playlistName = rawName.replace(/\s*-\s*YouTube$/i, '').trim() || 'Imported YouTube Playlist';

    const tracks: NormalizedYouTubeVideo[] = [];
    const seen = new Set<string>();
    collectSearchVideosFromNode(data, tracks, seen, 60);

    if (tracks.length === 0) {
      throw new Error('No playable tracks found in that playlist (it may be Private or empty).');
    }

    return {
      source: 'youtube',
      playlistName,
      totalFound: tracks.length,
      tracks,
      unresolvedCount: 0,
    };
  }

  // Validate HTTP/HTTPS URL before fetching external sources
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(cleanInput);
  } catch {
    throw new Error('Invalid link. Paste a full https:// Spotify, YouTube Music, or Apple Music playlist URL.');
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new Error('Only http/https playlist links are supported.');
  }

  // Resolve short links (spotify.link / sp.ti / music.youtube.com) safely
  let resolvedUrl = parsedUrl;
  if (resolvedUrl.hostname === 'spotify.link' || resolvedUrl.hostname.endsWith('.spotify.link')) {
    const redirected = await fetch(resolvedUrl.toString(), {
      headers: BROWSER_HEADERS,
      redirect: 'follow',
    });
    try {
      resolvedUrl = new URL(redirected.url);
    } catch {
      // keep original
    }
  }

  // 2) Spotify Public Playlist or Album
  const spotifyMatch = resolvedUrl.pathname.match(/\/(playlist|album)\/([a-zA-Z0-9]{10,})/);
  if (resolvedUrl.hostname.includes('spotify.com') && spotifyMatch) {
    const [, kind, spotifyId] = spotifyMatch;
    const embedUrl = `https://open.spotify.com/embed/${kind}/${spotifyId}`;
    const res = await fetch(embedUrl, { headers: BROWSER_HEADERS });
    if (!res.ok) {
      throw new Error('Could not load Spotify playlist. Make sure it is set to Public.');
    }

    const html = await res.text();
    const nextData = extractNextDataJson(html) as {
      props?: {
        pageProps?: {
          state?: {
            data?: {
              entity?: {
                name?: string;
                title?: string;
                trackList?: Array<{ title?: string; subtitle?: string }>;
              };
            };
          };
        };
      };
    } | null;

    const entity = nextData?.props?.pageProps?.state?.data?.entity;
    const rawTracks = entity?.trackList || [];
    if (rawTracks.length === 0) {
      throw new Error('No tracks were exposed on that Spotify link. Try exporting CSV via Exportify if the playlist is Private.');
    }

    const seeds = rawTracks
      .map((t) => ({
        title: (t.title || '').trim(),
        artist: (t.subtitle || '').replace(/\u00a0/g, ' ').trim(),
      }))
      .filter((t) => t.title.length > 0);

    const { tracks, unresolvedCount } = await resolveSeedBatchToSongs(seeds, 35);
    if (tracks.length === 0) {
      throw new Error('Could not match tracks from that Spotify playlist.');
    }

    return {
      source: 'spotify',
      playlistName: (entity?.name || entity?.title || 'Imported Spotify Playlist').trim(),
      totalFound: seeds.length,
      tracks,
      unresolvedCount,
    };
  }

  // 3) Apple Music Public Playlist
  if (resolvedUrl.hostname.includes('music.apple.com')) {
    const res = await fetch(resolvedUrl.toString(), { headers: BROWSER_HEADERS });
    if (!res.ok) {
      throw new Error('Could not reach that Apple Music playlist.');
    }
    const html = await res.text();
    const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
    const playlistName =
      titleMatch?.[1]?.replace(/\s*[-\u2014|]\s*Apple Music.*$/i, '').trim() ||
      'Imported Apple Music Playlist';

    const scriptMatch = html.match(/<script type="application\/json" id="serialized-server-data">([\s\S]*?)<\/script>/i);
    const seeds: Array<{ title: string; artist?: string }> = [];

    if (scriptMatch?.[1]) {
      try {
        const parsed = JSON.parse(scriptMatch[1]);
        const collectApple = (node: unknown, depth = 0) => {
          if (!node || typeof node !== 'object' || depth > 14 || seeds.length >= 35) return;
          if (Array.isArray(node)) {
            for (const item of node) collectApple(item, depth + 1);
            return;
          }
          const rec = node as Record<string, unknown>;
          if (
            typeof rec.title === 'string' &&
            typeof rec.artistName === 'string' &&
            rec.title.trim() &&
            rec.artistName.trim()
          ) {
            seeds.push({ title: rec.title.trim(), artist: rec.artistName.trim() });
          }
          for (const val of Object.values(rec)) {
            if (val && typeof val === 'object') collectApple(val, depth + 1);
          }
        };
        collectApple(parsed);
      } catch {
        // fallback below
      }
    }

    if (seeds.length === 0) {
      throw new Error('Could not extract tracks from that Apple Music URL. Try pasting a tracklist or CSV instead.');
    }

    const { tracks, unresolvedCount } = await resolveSeedBatchToSongs(seeds, 35);
    return {
      source: 'apple',
      playlistName,
      totalFound: seeds.length,
      tracks,
      unresolvedCount,
    };
  }

  throw new Error('Unsupported link. Paste a Public Spotify, YouTube / YouTube Music, or Apple Music playlist URL.');
}

export default async function handler(req: Request, res: Response) {
  if (req.method === 'POST') {
    const action = typeof req.query.action === 'string' ? req.query.action : '';
    if (action === 'resolve-tracks') {
      try {
        const body = req.body as { tracks?: Array<{ title?: string; artist?: string }> } | undefined;
        const incoming = Array.isArray(body?.tracks) ? body.tracks : [];
        if (incoming.length === 0) {
          return res.status(400).json({ error: 'Provide an array of { title, artist } tracks to resolve.' });
        }
        const seeds = incoming
          .filter((item): item is { title: string; artist?: string } => typeof item?.title === 'string')
          .slice(0, 40);
        const result = await resolveSeedBatchToSongs(seeds, 40);
        return res.status(200).json({
          source: 'custom',
          totalFound: seeds.length,
          tracks: result.tracks,
          unresolvedCount: result.unresolvedCount,
        });
      } catch (error) {
        return res.status(500).json({
          error: error instanceof Error ? error.message : 'Failed to resolve tracks',
        });
      }
    }
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const action = typeof req.query.action === 'string' ? req.query.action : 'search';
  const maxResults = typeof req.query.maxResults === 'string' ? parseInt(req.query.maxResults, 10) || 20 : 20;

  try {
    if (action === 'import-playlist') {
      const url = typeof req.query.url === 'string' ? req.query.url : '';
      const imported = await importPlaylistFromUrl(url);
      return res.status(200).json(imported);
    }

    if (action === 'home') {
      const regionCode = typeof req.query.regionCode === 'string' ? req.query.regionCode : 'US';
      const recommendedQuery =
        typeof req.query.q === 'string' ? req.query.q : 'top pop hit songs official audio';
      const feed = await getHomeMusicFeed(recommendedQuery, maxResults, regionCode);
      res.setHeader('Cache-Control', 'public, max-age=180');
      return res.status(200).json(feed);
    }

    if (action === 'trending') {
      const regionCode = typeof req.query.regionCode === 'string' ? req.query.regionCode : 'US';
      const items = await getTrendingMusicVideos(maxResults, regionCode);
      res.setHeader('Cache-Control', 'public, max-age=180');
      return res.status(200).json({ items });
    }

    if (action === 'search') {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      if (!q.trim()) {
        return res.status(400).json({ error: 'Query parameter "q" is required' });
      }
      const pageToken = typeof req.query.pageToken === 'string' ? req.query.pageToken : undefined;
      const items = await searchYouTubeVideos(q, maxResults, pageToken);
      res.setHeader('Cache-Control', 'public, max-age=180');
      return res.status(200).json({ items });
    }

    if (action === 'details') {
      const ids = typeof req.query.ids === 'string' ? req.query.ids : '';
      const items = await getYouTubeVideoDetails(ids);
      return res.status(200).json({ items });
    }

    if (action === 'related') {
      const videoId = typeof req.query.videoId === 'string' ? req.query.videoId : '';
      if (!videoId) {
        return res.status(400).json({ error: 'Query parameter "videoId" is required' });
      }
      const items = await getRelatedMusicVideos(videoId, maxResults);
      return res.status(200).json({ items });
    }

    if (action === 'cover') {
      const videoId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
      if (!isValidVideoId(videoId)) {
        return res.status(400).json({ error: 'Valid video id is required' });
      }

      const candidates = [
        `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      ];

      for (const thumbUrl of candidates) {
        try {
          const upstream = await fetch(thumbUrl, { headers: BROWSER_HEADERS });
          if (upstream.ok) {
            const arrayBuf = await upstream.arrayBuffer();
            res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/jpeg');
            res.setHeader('Cache-Control', 'public, max-age=86400');
            return res.status(200).send(Buffer.from(arrayBuf));
          }
        } catch {
          // Try next quality fallback
        }
      }

      return res.status(404).json({ error: 'Cover image unavailable' });
    }

    return res.status(400).json({ error: `Unknown action: ${action}` });
  } catch (error) {
    console.error('YouTube proxy error:', error);
    return res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to fetch YouTube data',
    });
  }
}
