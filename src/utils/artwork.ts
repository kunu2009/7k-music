export type ArtworkKey =
  | 'denimStars'
  | 'cobaltHalftone'
  | 'vinylSpin'
  | 'midnightCollage'
  | 'ipodWheel'
  | 'snoopyListen'
  | 'libertyGuitar'
  | 'bluesTrio';

export interface ArtworkMeta {
  src: string;
  width: number;
  height: number;
  alt: string;
  placeholderBg: string;
  tone: 'dark' | 'paper';
  objectPosition?: string;
}

export const ARTWORK_CATALOG: Record<ArtworkKey, ArtworkMeta> = {
  denimStars: {
    src: '/art/denim-stars.webp',
    width: 480,
    height: 853,
    alt: 'Indigo denim star patch collage artwork',
    placeholderBg: '#0c1830',
    tone: 'dark',
    objectPosition: 'center center',
  },
  cobaltHalftone: {
    src: '/art/cobalt-halftone.webp',
    width: 560,
    height: 995,
    alt: 'Glowing cobalt halftone star pattern',
    placeholderBg: '#07122b',
    tone: 'dark',
    objectPosition: 'center center',
  },
  vinylSpin: {
    src: '/art/vinyl-spin.webp',
    width: 520,
    height: 693,
    alt: 'Blue-lit vinyl record spinning on turntable',
    placeholderBg: '#0b1838',
    tone: 'dark',
    objectPosition: 'center center',
  },
  midnightCollage: {
    src: '/art/midnight-collage.webp',
    width: 520,
    height: 924,
    alt: 'Midnight blue music collage with electric guitar and vinyl',
    placeholderBg: '#09142c',
    tone: 'dark',
    objectPosition: 'center top',
  },
  ipodWheel: {
    src: '/art/ipod-wheel.webp',
    width: 460,
    height: 456,
    alt: 'Icy cobalt metallic music wheel artwork',
    placeholderBg: '#162845',
    tone: 'dark',
    objectPosition: 'center center',
  },
  snoopyListen: {
    src: '/art/snoopy-listen.webp',
    width: 460,
    height: 419,
    alt: 'Cozy illustration listening to radio with headphones',
    placeholderBg: '#224594',
    tone: 'dark',
    objectPosition: 'center 42%',
  },
  libertyGuitar: {
    src: '/art/liberty-guitar.webp',
    width: 460,
    height: 844,
    alt: 'Teal halftone rock guitar liberty poster print',
    placeholderBg: '#0b1832',
    tone: 'paper',
    objectPosition: 'center 28%',
  },
  bluesTrio: {
    src: '/art/blues-trio.webp',
    width: 500,
    height: 889,
    alt: 'Blues in Blues chalk pastel jazz trio print',
    placeholderBg: '#0c1a36',
    tone: 'paper',
    objectPosition: 'center 35%',
  },
};

export function getArtworkAsset(key: ArtworkKey): ArtworkMeta {
  return ARTWORK_CATALOG[key];
}

export function isLightNetworkArtworkMode(): boolean {
  try {
    return localStorage.getItem('player.dataSaver') === 'true';
  } catch {
    return false;
  }
}
