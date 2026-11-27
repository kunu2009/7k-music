import {
  PeriodListeningBucket,
  WrappedArtistStat,
  WrappedReport,
  WrappedTrackStat,
  YouTubeVideo,
} from '@/types';
import { extractPrimaryArtistName } from '@/utils/personalization';

const STATS_STORAGE_KEY = '7k-listening-stats-v1';
const VIEWED_WRAPPED_KEY = '7k-viewed-wrapped-v1';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function createEmptyBucket(periodKey: string, kind: 'month' | 'year'): PeriodListeningBucket {
  return {
    periodKey,
    kind,
    totalSeconds: 0,
    tracksPlayedCount: 0,
    artists: {},
    tracks: {},
    genres: {},
    hourlyDistribution: new Array<number>(24).fill(0),
    activeDays: [],
    updatedAt: Date.now(),
  };
}

export function getMonthKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getYearKey(date = new Date()): string {
  return String(date.getFullYear());
}

export function getDayKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

export function formatPeriodLabel(periodKey: string): string {
  if (/^\d{4}-\d{2}$/.test(periodKey)) {
    const [year, monthStr] = periodKey.split('-');
    const monthIndex = Math.max(0, Math.min(11, parseInt(monthStr, 10) - 1));
    return `${MONTH_NAMES[monthIndex]} ${year}`;
  }
  return `${periodKey} Year in Music`;
}

export function getListeningBuckets(): Record<string, PeriodListeningBucket> {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PeriodListeningBucket>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveListeningBuckets(buckets: Record<string, PeriodListeningBucket>): void {
  // Keep at most the most recent 24 period buckets to keep local/cloud storage compact
  const sortedKeys = Object.keys(buckets).sort().slice(-24);
  const trimmed: Record<string, PeriodListeningBucket> = {};
  for (const key of sortedKeys) {
    trimmed[key] = buckets[key];
  }
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore quota errors
  }
}

export function getViewedWrappedPeriods(): string[] {
  try {
    const raw = localStorage.getItem(VIEWED_WRAPPED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function markWrappedPeriodViewed(periodKey: string): string[] {
  const current = getViewedWrappedPeriods();
  const next = [...new Set([...current, periodKey])].slice(-36);
  try {
    localStorage.setItem(VIEWED_WRAPPED_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('7k-sync-dirty'));
  }
  return next;
}

function capRecordTop<T extends { seconds: number }>(
  record: Record<string, T>,
  limit: number
): Record<string, T> {
  const entries = Object.entries(record)
    .sort((a, b) => b[1].seconds - a[1].seconds)
    .slice(0, limit);
  return Object.fromEntries(entries);
}

export function recordListeningProgress(
  video: YouTubeVideo,
  deltaSeconds: number,
  options?: { isTrackStart?: boolean; genreHint?: string }
): void {
  const cleanSeconds = Math.max(0, Math.min(180, Math.round(deltaSeconds)));
  if (cleanSeconds === 0 && !options?.isTrackStart) return;

  const now = new Date();
  const monthKey = getMonthKey(now);
  const yearKey = getYearKey(now);
  const dayKey = getDayKey(now);
  const hour = now.getHours();

  const artistName = extractPrimaryArtistName(video.channelTitle);
  const artistKey = artistName.toLowerCase();
  const artwork = video.thumbnails.medium || video.thumbnails.default || '';

  const buckets = getListeningBuckets();

  const applyToBucket = (periodKey: string, kind: 'month' | 'year') => {
    const bucket = buckets[periodKey] || createEmptyBucket(periodKey, kind);

    bucket.totalSeconds += cleanSeconds;
    if (options?.isTrackStart) {
      bucket.tracksPlayedCount += 1;
    }

    const prevArtist: WrappedArtistStat = bucket.artists[artistKey] || {
      name: artistName,
      seconds: 0,
      plays: 0,
      artwork,
    };
    prevArtist.seconds += cleanSeconds;
    if (options?.isTrackStart) prevArtist.plays += 1;
    if (!prevArtist.artwork && artwork) prevArtist.artwork = artwork;
    bucket.artists[artistKey] = prevArtist;

    const prevTrack: WrappedTrackStat = bucket.tracks[video.id] || {
      id: video.id,
      title: video.title,
      artist: artistName,
      seconds: 0,
      plays: 0,
      artwork,
    };
    prevTrack.seconds += cleanSeconds;
    if (options?.isTrackStart) prevTrack.plays += 1;
    if (!prevTrack.artwork && artwork) prevTrack.artwork = artwork;
    bucket.tracks[video.id] = prevTrack;

    if (options?.genreHint && options.genreHint !== 'Music') {
      bucket.genres[options.genreHint] = (bucket.genres[options.genreHint] || 0) + Math.max(1, Math.round(cleanSeconds / 30));
    }

    if (!Array.isArray(bucket.hourlyDistribution) || bucket.hourlyDistribution.length !== 24) {
      bucket.hourlyDistribution = new Array<number>(24).fill(0);
    }
    bucket.hourlyDistribution[hour] = (bucket.hourlyDistribution[hour] || 0) + cleanSeconds;

    if (!bucket.activeDays.includes(dayKey)) {
      bucket.activeDays = [...bucket.activeDays, dayKey].slice(-366);
    }

    // Compact caps so sync payload stays featherweight
    bucket.artists = capRecordTop(bucket.artists, 25);
    bucket.tracks = capRecordTop(bucket.tracks, 25);
    bucket.updatedAt = Date.now();

    buckets[periodKey] = bucket;
  };

  applyToBucket(monthKey, 'month');
  applyToBucket(yearKey, 'year');
  saveListeningBuckets(buckets);
}

function getPeakHourInfo(hourly: number[]): { label: string; personaTitle: string; personaSubtitle: string } {
  let maxHour = 20;
  let maxVal = -1;
  hourly.forEach((val, idx) => {
    if (val > maxVal) {
      maxVal = val;
      maxHour = idx;
    }
  });

  if (maxHour >= 5 && maxHour < 11) {
    return {
      label: 'Morning Rituals (5 AM – 11 AM)',
      personaTitle: 'Daybreak Voyager',
      personaSubtitle: 'You kickstart your mornings with curated energy and crisp hooks.',
    };
  }
  if (maxHour >= 11 && maxHour < 17) {
    return {
      label: 'Daylight Flow (11 AM – 5 PM)',
      personaTitle: 'Midday Alchemist',
      personaSubtitle: 'Music powers your deep-focus afternoons and momentum.',
    };
  }
  if (maxHour >= 17 && maxHour < 22) {
    return {
      label: 'Golden Hour (5 PM – 10 PM)',
      personaTitle: 'Sunset Selector',
      personaSubtitle: 'Your speakers come alive when the evening winds begin.',
    };
  }
  return {
    label: 'Late Night Sessions (10 PM – 5 AM)',
    personaTitle: 'Midnight Audiophile',
    personaSubtitle: 'You find your purest listening headspace after the world slows down.',
  };
}

export function buildWrappedReport(bucket: PeriodListeningBucket): WrappedReport {
  const topArtists = Object.values(bucket.artists)
    .sort((a, b) => b.seconds - a.seconds || b.plays - a.plays)
    .slice(0, 5);
  const topSongs = Object.values(bucket.tracks)
    .sort((a, b) => b.plays - a.plays || b.seconds - a.seconds)
    .slice(0, 5);
  const topGenres = Object.entries(bucket.genres)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, score]) => ({ name, score }));

  const peakInfo = getPeakHourInfo(bucket.hourlyDistribution || []);

  return {
    periodKey: bucket.periodKey,
    periodLabel: formatPeriodLabel(bucket.periodKey),
    kind: bucket.kind,
    totalMinutes: Math.max(1, Math.round(bucket.totalSeconds / 60)),
    tracksPlayed: Math.max(bucket.tracksPlayedCount, topSongs.length),
    topArtist: topArtists[0] || null,
    topSong: topSongs[0] || null,
    topArtists,
    topSongs,
    topGenres,
    personaTitle: peakInfo.personaTitle,
    personaSubtitle: peakInfo.personaSubtitle,
    peakTimeLabel: peakInfo.label,
    streakDays: bucket.activeDays.length,
  };
}

function getPreviousMonthKey(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return getMonthKey(d);
}

/**
 * Respects user preference: "Not now after month end or year end we show there stats in an nice animated way".
 * Only unlocks automatically when:
 * - Current month is in its final 3 days and has listening data, OR
 * - Completed previous month has unviewed listening data, OR
 * - Late Dec / early Jan for Annual Wrapped.
 */
export function getUnlockedPeriodWrapped(now = new Date()): {
  report: WrappedReport;
  alreadyViewed: boolean;
} | null {
  const buckets = getListeningBuckets();
  const viewed = new Set(getViewedWrappedPeriods());

  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysRemaining = daysInMonth - day;

  // Check Year-End trigger (Dec 20-31 current year, or Jan 1-15 previous year)
  if (month === 11 && day >= 20) {
    const yKey = String(year);
    const yBucket = buckets[yKey];
    if (yBucket && yBucket.tracksPlayedCount >= 1) {
      return {
        report: buildWrappedReport(yBucket),
        alreadyViewed: viewed.has(yKey),
      };
    }
  }
  if (month === 0 && day <= 15) {
    const prevYKey = String(year - 1);
    const yBucket = buckets[prevYKey];
    if (yBucket && yBucket.tracksPlayedCount >= 1) {
      return {
        report: buildWrappedReport(yBucket),
        alreadyViewed: viewed.has(prevYKey),
      };
    }
  }

  // Check completed previous month first if not yet viewed
  const prevMonthKey = getPreviousMonthKey(now);
  const prevBucket = buckets[prevMonthKey];
  if (prevBucket && prevBucket.tracksPlayedCount >= 1 && !viewed.has(prevMonthKey)) {
    return {
      report: buildWrappedReport(prevBucket),
      alreadyViewed: false,
    };
  }

  // Check current month-end window (final 3 days of month)
  if (daysRemaining <= 2) {
    const currKey = getMonthKey(now);
    const currBucket = buckets[currKey];
    if (currBucket && currBucket.tracksPlayedCount >= 1) {
      return {
        report: buildWrappedReport(currBucket),
        alreadyViewed: viewed.has(currKey),
      };
    }
  }

  // If previous month was viewed and we are in the first 7 days of the new month, still list it cleanly
  if (day <= 7 && prevBucket && prevBucket.tracksPlayedCount >= 1) {
    return {
      report: buildWrappedReport(prevBucket),
      alreadyViewed: viewed.has(prevMonthKey),
    };
  }

  return null;
}

export function getAllHistoricalWrappedReports(now = new Date()): {
  unlockedReports: WrappedReport[];
  activePreviewReport: WrappedReport | null;
} {
  const buckets = getListeningBuckets();
  const currMonthKey = getMonthKey(now);
  const currYearKey = getYearKey(now);
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const isMonthEnd = daysInMonth - now.getDate() <= 2;
  const isYearEnd = (now.getMonth() === 11 && now.getDate() >= 20) || (now.getMonth() === 0 && now.getDate() <= 15);

  const unlockedReports: WrappedReport[] = [];

  for (const [key, bucket] of Object.entries(buckets)) {
    if (bucket.tracksPlayedCount < 1) continue;
    const isCurrentMonth = key === currMonthKey;
    const isCurrentYear = key === currYearKey;

    if ((!isCurrentMonth && !isCurrentYear) || (isCurrentMonth && isMonthEnd) || (isCurrentYear && isYearEnd)) {
      unlockedReports.push(buildWrappedReport(bucket));
    }
  }

  unlockedReports.sort((a, b) => b.periodKey.localeCompare(a.periodKey));

  const currentBucket = buckets[currMonthKey];
  const activePreviewReport =
    currentBucket && currentBucket.tracksPlayedCount >= 1 ? buildWrappedReport(currentBucket) : null;

  return { unlockedReports, activePreviewReport };
}

export function mergeWrappedBuckets(
  local: Record<string, PeriodListeningBucket>,
  remote: Record<string, PeriodListeningBucket>
): Record<string, PeriodListeningBucket> {
  const merged: Record<string, PeriodListeningBucket> = { ...local };

  for (const [key, rBucket] of Object.entries(remote || {})) {
    if (!rBucket || typeof rBucket !== 'object') continue;
    const lBucket = merged[key];
    if (!lBucket) {
      merged[key] = rBucket;
      continue;
    }

    // Take the richer or more recent snapshot per period cleanly without double-counting
    merged[key] =
      (rBucket.totalSeconds || 0) > (lBucket.totalSeconds || 0) ||
      (rBucket.updatedAt || 0) > (lBucket.updatedAt || 0)
        ? {
            ...lBucket,
            ...rBucket,
            activeDays: [...new Set([...(lBucket.activeDays || []), ...(rBucket.activeDays || [])])].slice(-366),
          }
        : lBucket;
  }

  saveListeningBuckets(merged);
  return merged;
}
