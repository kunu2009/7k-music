import { Request, Response } from 'express';
import { searchYouTubeVideos } from './youtube';

export default async function handler(req: Request, res: Response) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { q, maxResults = '25' } = req.query;

  if (!q || typeof q !== 'string' || q.trim().length === 0) {
    return res.status(400).json({ error: 'Query parameter "q" is required' });
  }

  try {
    const maxRes = Math.min(Number(maxResults) || 25, 50);
    const videos = await searchYouTubeVideos(q.trim(), maxRes);

    const results = videos.map((video) => ({
      id: video.id,
      title: video.title,
      artist: video.channelTitle,
      thumbnail: video.thumbnails.medium || video.thumbnails.default,
      description: video.description,
    }));

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    return res.status(200).json({
      success: true,
      query: q,
      results,
      count: results.length,
    });
  } catch (error) {
    console.error('API search error:', error);
    return res.status(500).json({
      error: 'Search failed',
      details: error instanceof Error ? error.message : 'Unknown error',
    });
  }
}
