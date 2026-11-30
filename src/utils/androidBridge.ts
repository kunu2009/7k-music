import { YouTubeVideo } from '@/types';

interface NativeAudioBridge {
  syncNowPlaying: (
    title: string,
    artist: string,
    artworkUrl: string,
    videoId: string,
    isPlaying: boolean,
    durationSec: number,
    positionSec: number
  ) => void;
  stopService: () => void;
}

declare global {
  interface Window {
    AndroidAudioBridge?: NativeAudioBridge;
    __7kNativeMediaAction?: (action: string, value?: number) => void;
    __7kNativeInBackground?: boolean;
    __7kAppBackgroundedAt?: number;
  }
}

export function isAndroidNativeWrapper(): boolean {
  return typeof window !== 'undefined' && Boolean(window.AndroidAudioBridge);
}

export function syncAndroidNativeMedia(params: {
  video: YouTubeVideo | null;
  isPlaying: boolean;
  duration: number;
  currentTime: number;
}) {
  if (typeof window === 'undefined' || !window.AndroidAudioBridge) return;
  const { video, isPlaying, duration, currentTime } = params;

  if (!video) {
    window.AndroidAudioBridge.stopService();
    return;
  }

  const origin = window.location.origin;
  const artworkUrl =
    video.thumbnails?.high ||
    video.thumbnails?.medium ||
    `${origin}/api/youtube?action=cover&id=${encodeURIComponent(video.id)}`;

  try {
    window.AndroidAudioBridge.syncNowPlaying(
      video.title,
      video.channelTitle,
      artworkUrl,
      video.id,
      isPlaying,
      Number.isFinite(duration) ? duration : 0,
      Number.isFinite(currentTime) ? currentTime : 0
    );
  } catch {
    // Ignore transient WebView bridge exceptions
  }
}

export function registerAndroidNativeMediaHandlers(handlers: {
  onPlay: () => void;
  onPause: () => void;
  onToggle: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeekTo: (seconds: number) => void;
}): () => void {
  if (typeof window === 'undefined') return () => {};

  window.__7kNativeMediaAction = (action: string, value = 0) => {
    switch (action) {
      case 'play':
        handlers.onPlay();
        break;
      case 'pause':
        handlers.onPause();
        break;
      case 'toggle':
        handlers.onToggle();
        break;
      case 'next':
        handlers.onNext();
        break;
      case 'previous':
        handlers.onPrevious();
        break;
      case 'seekto':
        if (Number.isFinite(value)) {
          handlers.onSeekTo(value);
        }
        break;
      default:
        break;
    }
  };

  return () => {
    delete window.__7kNativeMediaAction;
  };
}
