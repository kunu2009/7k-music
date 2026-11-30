import { YouTubeVideo } from '@/types';

export interface CoverPalette {
  primary: string;
  secondary: string;
  canvasTop: string;
  canvasMid: string;
  canvasBottom: string;
  deckTint: string;
  glow: string;
  surfaceTint: string;
  borderTint: string;
  accentHex: string;
  primaryRgb: string;
  secondaryRgb: string;
}

const paletteCache = new Map<string, CoverPalette>();

// [primaryRGB, secondaryRGB, rawDominantHueRGB]
const FALLBACK_SCHEMES: Array<
  [[number, number, number], [number, number, number], [number, number, number]]
> = [
  [[108, 196, 255], [56, 224, 248], [46, 134, 206]], // Cerulean sky blue
  [[255, 118, 102], [255, 178, 112], [214, 52, 42]], // Crimson coral red
  [[78, 242, 168], [56, 208, 248], [26, 152, 102]], // Neon emerald sage
  [[202, 158, 255], [142, 148, 255], [116, 62, 198]], // Electric violet
  [[255, 186, 94], [255, 118, 168], [198, 102, 34]], // Sunset amber gold
  [[104, 224, 242], [176, 148, 255], [44, 142, 168]], // Aqua cobalt
];

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.round(v)));
}

function rgbToHex(r: number, g: number, b: number) {
  return (
    '#' +
    [r, g, b]
      .map((n) => clamp(n, 0, 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) return [0, 0, l];

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;

  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;

  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const val = clamp(l * 255, 0, 255);
    return [val, val, val];
  }

  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    clamp(hue2rgb(p, q, h + 1 / 3) * 255, 0, 255),
    clamp(hue2rgb(p, q, h) * 255, 0, 255),
    clamp(hue2rgb(p, q, h - 1 / 3) * 255, 0, 255),
  ];
}

function tuneAccentColor(r: number, g: number, b: number, secondary = false): [number, number, number] {
  const [h, s, l] = rgbToHsl(r, g, b);
  const tunedSat = Math.max(0.62, Math.min(0.95, s * 1.25 + 0.18));
  const tunedLight = secondary
    ? Math.max(0.56, Math.min(0.72, l * 0.55 + 0.36))
    : Math.max(0.64, Math.min(0.80, l * 0.50 + 0.42));
  return hslToRgb(h, tunedSat, tunedLight);
}

function tuneBackdropColor(
  r: number,
  g: number,
  b: number,
  lightnessTarget: number,
  satScale = 1
): [number, number, number] {
  const [h, s] = rgbToHsl(r, g, b);
  const tunedSat = Math.max(0.36, Math.min(0.90, (s * 1.18 + 0.16) * satScale));
  return hslToRgb(h, tunedSat, lightnessTarget);
}

function buildPaletteObject(
  p: [number, number, number],
  s: [number, number, number],
  baseRaw: [number, number, number]
): CoverPalette {
  const primaryRgb = `${p[0]}, ${p[1]}, ${p[2]}`;
  const secondaryRgb = `${s[0]}, ${s[1]}, ${s[2]}`;
  const top = tuneBackdropColor(baseRaw[0], baseRaw[1], baseRaw[2], 0.38, 1.0);
  const mid = tuneBackdropColor(baseRaw[0], baseRaw[1], baseRaw[2], 0.25, 0.96);
  const bottom = tuneBackdropColor(baseRaw[0], baseRaw[1], baseRaw[2], 0.13, 0.88);
  const deck = tuneBackdropColor(baseRaw[0], baseRaw[1], baseRaw[2], 0.44, 0.85);

  return {
    primary: `rgb(${primaryRgb})`,
    secondary: `rgb(${secondaryRgb})`,
    canvasTop: rgbToHex(top[0], top[1], top[2]),
    canvasMid: rgbToHex(mid[0], mid[1], mid[2]),
    canvasBottom: rgbToHex(bottom[0], bottom[1], bottom[2]),
    deckTint: `rgba(${deck[0]}, ${deck[1]}, ${deck[2]}, 0.50)`,
    glow: `rgba(${primaryRgb}, 0.56)`,
    surfaceTint: `rgba(${primaryRgb}, 0.24)`,
    borderTint: `rgba(${primaryRgb}, 0.48)`,
    accentHex: rgbToHex(p[0], p[1], p[2]),
    primaryRgb,
    secondaryRgb,
  };
}

export function getFallbackCoverPalette(seed = '7k-music'): CoverPalette {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const [primary, secondary, baseRaw] = FALLBACK_SCHEMES[hash % FALLBACK_SCHEMES.length];
  return buildPaletteObject(primary, secondary, baseRaw);
}

function sampleImageColors(img: HTMLImageElement): CoverPalette | null {
  try {
    const canvas = document.createElement('canvas');
    const size = 32;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, size, size);
    // Focus on inner artwork area so edge vignettes or borders don't mute colors
    const margin = 4;
    const span = size - margin * 2;
    const { data } = ctx.getImageData(margin, margin, span, span);

    const BUCKETS = 24;
    const buckets = Array.from({ length: BUCKETS }, () => ({
      weight: 0,
      rSum: 0,
      gSum: 0,
      bSum: 0,
    }));

    let fallbackWeight = 0;
    let fallbackR = 0;
    let fallbackG = 0;
    let fallbackB = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 180) continue;

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const [h, s, l] = rgbToHsl(r, g, b);

      if (l < 0.06 || l > 0.94) continue;

      // Strongly reward rich, colorful pixels over muddy grays
      const chromaScore = Math.pow(s, 1.5) * 4.5 * (1 - Math.abs(l - 0.5) * 0.65) + 0.06;
      fallbackWeight += chromaScore;
      fallbackR += r * chromaScore;
      fallbackG += g * chromaScore;
      fallbackB += b * chromaScore;

      if (s > 0.16) {
        const bucketIdx = Math.min(BUCKETS - 1, Math.floor(h * BUCKETS));
        buckets[bucketIdx].weight += chromaScore;
        buckets[bucketIdx].rSum += r * chromaScore;
        buckets[bucketIdx].gSum += g * chromaScore;
        buckets[bucketIdx].bSum += b * chromaScore;
      }
    }

    const sorted = buckets
      .map((bucket, idx) => ({ ...bucket, idx }))
      .filter((b) => b.weight > 0)
      .sort((a, b) => b.weight - a.weight);

    if (sorted.length === 0) {
      if (fallbackWeight <= 0) return null;
      const avg: [number, number, number] = [
        fallbackR / fallbackWeight,
        fallbackG / fallbackWeight,
        fallbackB / fallbackWeight,
      ];
      const primary = tuneAccentColor(avg[0], avg[1], avg[2], false);
      const secondary = tuneAccentColor(avg[0] * 0.8 + 45, avg[1] * 0.85 + 35, avg[2] + 40, true);
      return buildPaletteObject(primary, secondary, avg);
    }

    const top = sorted[0];
    const baseRaw: [number, number, number] = [
      top.rSum / top.weight,
      top.gSum / top.weight,
      top.bSum / top.weight,
    ];
    const primary = tuneAccentColor(baseRaw[0], baseRaw[1], baseRaw[2], false);

    // Find a complementary vivid accent at least ~45 deg away when available
    const distinctSecond =
      sorted.find((b) => {
        const diff = Math.abs(b.idx - top.idx);
        const circularDiff = Math.min(diff, BUCKETS - diff);
        return circularDiff >= 3;
      }) || sorted[1];

    let secondary: [number, number, number];
    if (distinctSecond) {
      secondary = tuneAccentColor(
        distinctSecond.rSum / distinctSecond.weight,
        distinctSecond.gSum / distinctSecond.weight,
        distinctSecond.bSum / distinctSecond.weight,
        true
      );
    } else {
      const [h, s, l] = rgbToHsl(primary[0], primary[1], primary[2]);
      secondary = hslToRgb((h + 0.12) % 1, Math.max(0.66, s), Math.max(0.56, l - 0.08));
    }

    return buildPaletteObject(primary, secondary, baseRaw);
  } catch {
    return null;
  }
}

export async function extractCoverPalette(video: YouTubeVideo | null): Promise<CoverPalette> {
  if (!video) {
    return getFallbackCoverPalette('7k-music');
  }

  const cached = paletteCache.get(video.id);
  if (cached) return cached;

  const fallback = getFallbackCoverPalette(video.id);
  if (typeof window === 'undefined' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return fallback;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';

    let settled = false;
    const finish = (palette: CoverPalette) => {
      if (settled) return;
      settled = true;
      paletteCache.set(video.id, palette);
      if (paletteCache.size > 150) {
        const oldest = paletteCache.keys().next().value;
        if (oldest) paletteCache.delete(oldest);
      }
      resolve(palette);
    };

    const timeout = window.setTimeout(() => finish(fallback), 3000);

    img.onload = () => {
      window.clearTimeout(timeout);
      const extracted = sampleImageColors(img);
      finish(extracted || fallback);
    };

    img.onerror = () => {
      window.clearTimeout(timeout);
      finish(fallback);
    };

    img.src = `/api/youtube?action=cover&id=${encodeURIComponent(video.id)}`;
  });
}
