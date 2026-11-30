import { useEffect, useState } from 'react';
import { YouTubeVideo } from '@/types';
import {
  CoverPalette,
  extractCoverPalette,
  getFallbackCoverPalette,
} from '@/utils/coverPalette';

export function useCoverPalette(video: YouTubeVideo | null): CoverPalette {
  const [palette, setPalette] = useState<CoverPalette>(() =>
    getFallbackCoverPalette(video?.id || '7k-music')
  );

  useEffect(() => {
    if (!video) {
      setPalette(getFallbackCoverPalette('7k-music'));
      return;
    }

    let cancelled = false;
    // Immediately apply deterministic track palette so transitions stay smooth while sampling completes
    setPalette(getFallbackCoverPalette(video.id));

    void extractCoverPalette(video).then((resolved) => {
      if (!cancelled) {
        setPalette(resolved);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [video]);

  return palette;
}
