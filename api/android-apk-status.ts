import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';

const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

interface ReleaseMetadata {
  version?: string;
  versionCode?: number;
  fileName?: string;
  sizeBytes?: number;
  builtAt?: string;
  commitSha?: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const rootDir = process.cwd();
    const apkPath = path.join(rootDir, 'public', 'apk', '7k-music-android.apk');
    const metaPath = path.join(rootDir, 'public', 'apk', 'release.json');

    if (fs.existsSync(apkPath)) {
      const stat = fs.statSync(apkPath);
      let meta: ReleaseMetadata = {};
      if (fs.existsSync(metaPath)) {
        try {
          meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as ReleaseMetadata;
        } catch {
          // Ignore malformed optional metadata
        }
      }

      return res.status(200).json({
        available: true,
        source: 'hosted',
        downloadUrl: '/apk/7k-music-android.apk',
        fileName: meta.fileName || '7k-music-android.apk',
        version: meta.version || '2.1.0',
        sizeBytes: meta.sizeBytes || stat.size,
        builtAt: meta.builtAt || stat.mtime.toISOString(),
        commitSha: meta.commitSha || null,
      });
    }

    const requestedRepo =
      typeof req.query.repo === 'string' && REPO_SLUG_REGEX.test(req.query.repo.trim())
        ? req.query.repo.trim()
        : process.env.GITHUB_REPOSITORY && REPO_SLUG_REGEX.test(process.env.GITHUB_REPOSITORY.trim())
          ? process.env.GITHUB_REPOSITORY.trim()
          : '';

    if (requestedRepo) {
      try {
        const ghRes = await fetch(`https://api.github.com/repos/${requestedRepo}/releases/latest`, {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': '7K-Music-APK-Resolver',
          },
        });

        if (ghRes.ok) {
          const release = (await ghRes.json()) as {
            tag_name?: string;
            published_at?: string;
            assets?: Array<{ name?: string; browser_download_url?: string; size?: number }>;
          };
          const apkAsset = release.assets?.find((asset) => asset.name?.toLowerCase().endsWith('.apk'));
          if (apkAsset?.browser_download_url) {
            return res.status(200).json({
              available: true,
              source: 'github-release',
              downloadUrl: apkAsset.browser_download_url,
              fileName: apkAsset.name || '7k-music-android.apk',
              version: release.tag_name || '2.1.0',
              sizeBytes: apkAsset.size || 0,
              builtAt: release.published_at || null,
              repo: requestedRepo,
            });
          }
        }
      } catch {
        // Fall through to unavailable response cleanly
      }
    }

    return res.status(200).json({
      available: false,
      source: null,
      downloadUrl: null,
      repo: requestedRepo || null,
    });
  } catch (error) {
    console.error('APK status check error:', error);
    return res.status(500).json({ available: false, error: 'Failed to inspect APK availability.' });
  }
}
