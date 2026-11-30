import { Playlist, TasteProfile, YouTubeVideo } from '@/types';
import { youtubeApi } from '@/utils/youtube';
import { getTasteProfile, mergeTasteProfiles } from '@/utils/personalization';

export interface ImportedSeedTrack {
  title: string;
  artist?: string;
}

export interface ImportedPlaylistBundle {
  name: string;
  tracks: YouTubeVideo[];
  tasteProfile?: Partial<TasteProfile>;
  favorites?: YouTubeVideo[];
  extraPlaylists?: Array<{ name: string; videos: YouTubeVideo[] }>;
  seedCount: number;
  unresolvedCount: number;
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/\r?\n/g, ' ').trim();
  if (safe.includes(',') || safe.includes('"')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeFilename(name: string, ext: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${clean || '7k-music-playlist'}.${ext}`;
}

export function exportPlaylistAsCsv(playlist: Playlist) {
  const header = 'Track Name,Artist Name,Duration,YouTube ID,YouTube URL';
  const rows = playlist.videos.map((v) =>
    [
      escapeCsvCell(v.title),
      escapeCsvCell(v.channelTitle),
      escapeCsvCell(youtubeApi.formatDuration(v.duration || '')),
      escapeCsvCell(v.id),
      escapeCsvCell(`https://www.youtube.com/watch?v=${v.id}`),
    ].join(',')
  );
  triggerFileDownload(
    safeFilename(playlist.name, 'csv'),
    `\uFEFF${[header, ...rows].join('\n')}`,
    'text/csv;charset=utf-8'
  );
}

export function exportPlaylistAsM3u(playlist: Playlist) {
  const lines = ['#EXTM3U', `#PLAYLIST:${playlist.name}`];
  for (const v of playlist.videos) {
    lines.push(`#EXTINF:-1,${v.channelTitle} - ${v.title}`);
    lines.push(`https://www.youtube.com/watch?v=${v.id}`);
  }
  triggerFileDownload(safeFilename(playlist.name, 'm3u'), lines.join('\n'), 'audio/x-mpegurl;charset=utf-8');
}

export function exportPlaylistAsJson(playlist: Playlist) {
  const payload = {
    app: '7K Music',
    type: '7k-music-playlist',
    exportedAt: new Date().toISOString(),
    playlist,
  };
  triggerFileDownload(
    safeFilename(playlist.name, 'json'),
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8'
  );
}

export async function copyPlaylistTracklist(playlist: Playlist): Promise<string> {
  const text = playlist.videos.map((v) => `${v.title} - ${v.channelTitle}`).join('\n');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
  }
  return text;
}

export function exportFullLibraryBackup(params: {
  playlists: Playlist[];
  favorites: YouTubeVideo[];
}) {
  const tasteProfile = getTasteProfile();
  const payload = {
    app: '7K Music',
    type: '7k-music-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    tasteProfile,
    favorites: params.favorites,
    playlists: params.playlists,
  };
  triggerFileDownload(
    `7k-music-backup-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8'
  );
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function extractYouTubeVideoIdFromText(text: string): string | null {
  const match = text.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match?.[1] || (/^[a-zA-Z0-9_-]{11}$/.test(text.trim()) ? text.trim() : null);
}

async function resolveSeedTracksApi(seeds: ImportedSeedTrack[]): Promise<{
  tracks: YouTubeVideo[];
  unresolvedCount: number;
}> {
  const res = await fetch('/api/youtube?action=resolve-tracks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tracks: seeds.slice(0, 40) }),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Could not match tracks from file/text.');
  }

  const data = (await res.json()) as {
    tracks?: YouTubeVideo[];
    unresolvedCount?: number;
  };
  return {
    tracks: Array.isArray(data.tracks) ? data.tracks : [],
    unresolvedCount: data.unresolvedCount || 0,
  };
}

export async function importPlaylistByUrl(url: string): Promise<ImportedPlaylistBundle> {
  const res = await fetch(`/api/youtube?action=import-playlist&url=${encodeURIComponent(url.trim())}`);
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    playlistName?: string;
    tracks?: YouTubeVideo[];
    totalFound?: number;
    unresolvedCount?: number;
  };

  if (!res.ok) {
    throw new Error(data.error || 'Failed to import playlist URL.');
  }

  const tracks = Array.isArray(data.tracks) ? data.tracks : [];
  if (tracks.length === 0) {
    throw new Error('No playable tracks found in that playlist.');
  }

  return {
    name: data.playlistName || 'Imported Playlist',
    tracks,
    seedCount: data.totalFound || tracks.length,
    unresolvedCount: data.unresolvedCount || 0,
  };
}

export async function importFromFileOrText(
  rawText: string,
  suggestedName = 'Imported Playlist'
): Promise<ImportedPlaylistBundle> {
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    throw new Error('Paste a song list or choose a CSV/JSON/M3U file first.');
  }

  // 1) Try JSON (7K Music backup, single playlist, or Spotify Privacy Export JSON)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown> | unknown[];

      if (!Array.isArray(parsed)) {
        // 7K Music Full Backup
        if (parsed.type === '7k-music-backup') {
          const playlists = Array.isArray(parsed.playlists)
            ? (parsed.playlists as Playlist[]).filter((p) => p?.name && Array.isArray(p.videos))
            : [];
          const favorites = Array.isArray(parsed.favorites)
            ? (parsed.favorites as YouTubeVideo[]).filter((v) => v?.id && v?.title)
            : [];
          const tasteProfile = parsed.tasteProfile as Partial<TasteProfile> | undefined;

          if (tasteProfile) {
            mergeTasteProfiles(getTasteProfile(), tasteProfile);
          }

          const firstPl = playlists[0];
          return {
            name: firstPl?.name || suggestedName,
            tracks: firstPl?.videos || [],
            extraPlaylists: playlists.slice(1).map((p) => ({ name: p.name, videos: p.videos })),
            favorites,
            tasteProfile,
            seedCount: playlists.reduce((acc, p) => acc + p.videos.length, 0),
            unresolvedCount: 0,
          };
        }

        // Single 7K Music Playlist Export
        if (parsed.type === '7k-music-playlist' && parsed.playlist) {
          const pl = parsed.playlist as Playlist;
          return {
            name: pl.name || suggestedName,
            tracks: Array.isArray(pl.videos) ? pl.videos : [],
            seedCount: Array.isArray(pl.videos) ? pl.videos.length : 0,
            unresolvedCount: 0,
          };
        }

        // Spotify Account Data Export (`Playlist1.json` -> { playlists: [{ name, items: [{ track: { trackName, artistName } }] }] })
        if (Array.isArray(parsed.playlists)) {
          const first = parsed.playlists[0] as {
            name?: string;
            items?: Array<{ track?: { trackName?: string; artistName?: string } }>;
          };
          const seeds: ImportedSeedTrack[] = (first?.items || [])
            .map((entry) => ({
              title: entry.track?.trackName?.trim() || '',
              artist: entry.track?.artistName?.trim() || '',
            }))
            .filter((s) => s.title.length > 0);

          if (seeds.length > 0) {
            const resolved = await resolveSeedTracksApi(seeds);
            return {
              name: first?.name?.trim() || suggestedName,
              tracks: resolved.tracks,
              seedCount: seeds.length,
              unresolvedCount: resolved.unresolvedCount,
            };
          }
        }

        // Spotify `YourLibrary.json` ({ tracks: [{ track, artist }] })
        if (Array.isArray(parsed.tracks)) {
          const seeds: ImportedSeedTrack[] = (
            parsed.tracks as Array<{ track?: string; title?: string; artist?: string }>
          )
            .map((t) => ({
              title: (t.track || t.title || '').trim(),
              artist: (t.artist || '').trim(),
            }))
            .filter((s) => s.title.length > 0);
          if (seeds.length > 0) {
            const resolved = await resolveSeedTracksApi(seeds);
            return {
              name: suggestedName === 'Imported Playlist' ? 'Spotify Liked Songs' : suggestedName,
              tracks: resolved.tracks,
              seedCount: seeds.length,
              unresolvedCount: resolved.unresolvedCount,
            };
          }
        }
      }
    } catch {
      // Fall through to CSV / M3U / plain-text parsing
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 2) M3U / M3U8 playlist
  if (lines[0]?.toUpperCase().startsWith('#EXTM3U')) {
    let playlistName = suggestedName;
    const ytIds: string[] = [];
    const seeds: ImportedSeedTrack[] = [];
    let pendingMeta: ImportedSeedTrack | null = null;

    for (const line of lines) {
      if (line.startsWith('#PLAYLIST:')) {
        playlistName = line.slice(10).trim() || playlistName;
      } else if (line.startsWith('#EXTINF:')) {
        const commaIdx = line.indexOf(',');
        const label = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : '';
        const dashParts = label.split(/\s+-\s+/);
        pendingMeta =
          dashParts.length >= 2
            ? { artist: dashParts[0].trim(), title: dashParts.slice(1).join(' - ').trim() }
            : { title: label };
      } else if (!line.startsWith('#')) {
        const ytId = extractYouTubeVideoIdFromText(line);
        if (ytId) ytIds.push(ytId);
        if (pendingMeta?.title) {
          seeds.push(pendingMeta);
          pendingMeta = null;
        }
      }
    }

    if (ytIds.length > 0 && ytIds.length >= seeds.length) {
      const details = await youtubeApi.getVideoDetails(ytIds.slice(0, 40).join(','));
      if (details.length > 0) {
        return {
          name: playlistName,
          tracks: details,
          seedCount: ytIds.length,
          unresolvedCount: Math.max(0, ytIds.length - details.length),
        };
      }
    }

    if (seeds.length > 0) {
      const resolved = await resolveSeedTracksApi(seeds);
      return {
        name: playlistName,
        tracks: resolved.tracks,
        seedCount: seeds.length,
        unresolvedCount: resolved.unresolvedCount,
      };
    }
  }

  // 3) CSV (Exportify Spotify CSV, Google Takeout YouTube Music CSV, or generic Track,Artist CSV)
  const firstCells = parseCsvLine(lines[0] || '').map((c) => c.toLowerCase());
  const looksLikeCsvHeader =
    firstCells.length >= 2 &&
    (firstCells.some((c) => c.includes('track') || c.includes('title') || c.includes('song') || c.includes('video id')) ||
      firstCells.some((c) => c.includes('artist') || c.includes('channel')));

  if (looksLikeCsvHeader) {
    const titleIdx = firstCells.findIndex(
      (c) => c === 'track name' || c === 'song' || c === 'title' || c.includes('track')
    );
    const artistIdx = firstCells.findIndex(
      (c) => c.includes('artist') || c.includes('channel')
    );
    const videoIdIdx = firstCells.findIndex((c) => c === 'video id' || c === 'youtube id' || c === 'id');

    const directYtIds: string[] = [];
    const csvSeeds: ImportedSeedTrack[] = [];

    for (const line of lines.slice(1)) {
      const cols = parseCsvLine(line);
      if (videoIdIdx >= 0 && cols[videoIdIdx]) {
        const maybeId = extractYouTubeVideoIdFromText(cols[videoIdIdx]);
        if (maybeId) {
          directYtIds.push(maybeId);
          continue;
        }
      }
      const title = (titleIdx >= 0 ? cols[titleIdx] : cols[0])?.trim() || '';
      const artist = (artistIdx >= 0 ? cols[artistIdx] : cols[1])?.trim() || '';
      if (title) {
        csvSeeds.push({ title, artist });
      }
    }

    if (directYtIds.length > 0) {
      const details = await youtubeApi.getVideoDetails(directYtIds.slice(0, 40).join(','));
      if (details.length > 0) {
        return {
          name: suggestedName,
          tracks: details,
          seedCount: directYtIds.length,
          unresolvedCount: Math.max(0, directYtIds.length - details.length),
        };
      }
    }

    if (csvSeeds.length > 0) {
      const resolved = await resolveSeedTracksApi(csvSeeds);
      return {
        name: suggestedName,
        tracks: resolved.tracks,
        seedCount: csvSeeds.length,
        unresolvedCount: resolved.unresolvedCount,
      };
    }
  }

  // 4) Plain-text tracklist ("1. Song Title - Artist" or "Song Title by Artist")
  const textSeeds: ImportedSeedTrack[] = [];
  for (const rawLine of lines.slice(0, 40)) {
    const cleanedLine = rawLine.replace(/^\d+[.)]\s+/, '').trim();
    if (!cleanedLine) continue;

    const dashParts = cleanedLine.split(/\s+[-\u2013\u2014]\s+/);
    if (dashParts.length >= 2) {
      textSeeds.push({
        title: dashParts[0].trim(),
        artist: dashParts.slice(1).join(' ').trim(),
      });
      continue;
    }

    const byMatch = cleanedLine.match(/^(.+?)\s+by\s+(.+)$/i);
    if (byMatch) {
      textSeeds.push({ title: byMatch[1].trim(), artist: byMatch[2].trim() });
    } else {
      textSeeds.push({ title: cleanedLine });
    }
  }

  if (textSeeds.length === 0) {
    throw new Error('Could not find any songs in the provided input.');
  }

  const resolved = await resolveSeedTracksApi(textSeeds);
  return {
    name: suggestedName,
    tracks: resolved.tracks,
    seedCount: textSeeds.length,
    unresolvedCount: resolved.unresolvedCount,
  };
}
