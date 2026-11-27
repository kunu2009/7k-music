import { useState, useEffect, useCallback, useRef } from 'react';
import { PlaybackSpeed, PlayerStatus, YTPlayer, YouTubeVideo } from '@/types';

interface UseYouTubePlayerOptions {
  onVideoEnd?: () => void;
  onError?: (error: number) => void;
}

const SPEED_KEY = 'player.playbackRate';

function readSavedSpeed(): PlaybackSpeed {
  try {
    const raw = localStorage.getItem(SPEED_KEY);
    const num = raw ? parseFloat(raw) : 1;
    if (num === 0.75 || num === 1 || num === 1.25 || num === 1.5) {
      return num;
    }
  } catch {
    // ignore
  }
  return 1;
}

export function useYouTubePlayer(options: UseYouTubePlayerOptions = {}) {
  const [player, setPlayer] = useState<YTPlayer | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [status, setStatus] = useState<PlayerStatus>('idle');
  const [errorCode, setErrorCode] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [apiReady, setApiReady] = useState(false);
  const [playbackRate, setPlaybackRateState] = useState<PlaybackSpeed>(readSavedSpeed);

  const playerRef = useRef<YTPlayer | null>(null);
  const intervalRef = useRef<number | null>(null);
  const optionsRef = useRef(options);
  const rateRef = useRef<PlaybackSpeed>(playbackRate);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    rateRef.current = playbackRate;
  }, [playbackRate]);

  const getPreferredQuality = useCallback(() => {
    const savedQuality = localStorage.getItem('player.videoQuality') || 'auto';
    const dataSaver = localStorage.getItem('player.dataSaver') === 'true';

    if (savedQuality !== 'auto') {
      return savedQuality as 'small' | 'medium' | 'large' | 'hd720' | 'hd1080' | 'highres' | 'default';
    }

    if (dataSaver) {
      return 'small' as const;
    }

    return 'default' as const;
  }, []);

  const applyPlaybackPreferences = useCallback(() => {
    if (!playerRef.current) return;
    try {
      playerRef.current.setPlaybackQuality(getPreferredQuality());
    } catch {
      // ignore unsupported quality
    }
    try {
      playerRef.current.setPlaybackRate?.(rateRef.current);
    } catch {
      // ignore unsupported speed
    }
  }, [getPreferredQuality]);

  const apiLoadRequestedRef = useRef(false);

  const ensureApiLoaded = useCallback(() => {
    if (window.YT && window.YT.Player) {
      setApiReady(true);
      return;
    }

    if (apiLoadRequestedRef.current) return;
    apiLoadRequestedRef.current = true;

    const existingScript = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (existingScript) {
      const checkAPI = window.setInterval(() => {
        if (window.YT && window.YT.Player) {
          setApiReady(true);
          window.clearInterval(checkAPI);
        }
      }, 100);
      return;
    }

    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previousReady?.();
      setApiReady(true);
    };

    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    const firstScriptTag = document.getElementsByTagName('script')[0];
    if (firstScriptTag?.parentNode) {
      firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
    } else {
      document.head.appendChild(tag);
    }
  }, []);

  useEffect(() => {
    if (window.YT && window.YT.Player) {
      setApiReady(true);
      return;
    }

    const timer = window.setTimeout(() => {
      ensureApiLoaded();
    }, 2200);

    return () => window.clearTimeout(timer);
  }, [ensureApiLoaded]);

  const startProgressTracking = useCallback(() => {
    if (intervalRef.current) return;

    intervalRef.current = window.setInterval(() => {
      if (playerRef.current) {
        setCurrentTime(playerRef.current.getCurrentTime());
      }
    }, 1000);
  }, []);

  const stopProgressTracking = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const initializePlayer = useCallback(
    (elementId: string, videoId?: string) => {
      if (!window.YT || !window.YT.Player) {
        return;
      }

      if (playerRef.current) {
        try {
          playerRef.current.destroy();
          playerRef.current = null;
          setPlayer(null);
          setIsReady(false);
        } catch {
          // ignore cleanup failure
        }
      }

      try {
        new window.YT.Player(elementId, {
          height: '100%',
          width: '100%',
          videoId: videoId || '',
          playerVars: {
            autoplay: 0,
            controls: 1,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
          },
          events: {
            onReady: (event) => {
              setIsReady(true);
              setStatus('paused');
              setErrorCode(null);
              setPlayer(event.target);
              playerRef.current = event.target;
              applyPlaybackPreferences();
            },
            onStateChange: (event) => {
              const state = event.data;
              if (state === 1) {
                setIsPlaying(true);
                setStatus('playing');
                setDuration(event.target.getDuration());
                applyPlaybackPreferences();
                startProgressTracking();
              } else if (state === 2) {
                setIsPlaying(false);
                setStatus('paused');
                stopProgressTracking();
              } else if (state === 3) {
                setStatus('buffering');
              } else if (state === 5) {
                setIsPlaying(false);
                setStatus('paused');
                stopProgressTracking();
              } else if (state === 0) {
                setIsPlaying(false);
                setStatus('paused');
                stopProgressTracking();
                optionsRef.current.onVideoEnd?.();
              }
            },
            onError: (event) => {
              optionsRef.current.onError?.(event.data);
              setIsPlaying(false);
              setStatus('error');
              setErrorCode(event.data);
            },
          },
        });
      } catch (error) {
        console.error('Error initializing player:', error);
      }
    },
    [applyPlaybackPreferences, startProgressTracking, stopProgressTracking]
  );

  useEffect(() => {
    return () => {
      stopProgressTracking();
      if (playerRef.current) {
        playerRef.current.destroy();
      }
    };
  }, [stopProgressTracking]);

  const play = useCallback(() => {
    if (playerRef.current && isReady) {
      try {
        setErrorCode(null);
        playerRef.current.playVideo();
      } catch (error) {
        console.error('Error playing video:', error);
      }
    }
  }, [isReady]);

  const pause = useCallback(() => {
    if (playerRef.current && isReady) {
      try {
        playerRef.current.pauseVideo();
      } catch (error) {
        console.error('Error pausing video:', error);
      }
    }
  }, [isReady]);

  const loadVideo = useCallback(
    (video: YouTubeVideo, autoplay = true) => {
      if (playerRef.current && isReady) {
        try {
          setStatus('loading');
          setErrorCode(null);
          if (autoplay) {
            playerRef.current.loadVideoById(video.id);
          } else {
            playerRef.current.cueVideoById(video.id);
          }
          window.setTimeout(() => {
            applyPlaybackPreferences();
          }, 350);
        } catch (error) {
          console.error('Error loading video:', error);
        }
      }
    },
    [isReady, applyPlaybackPreferences]
  );

  const seekTo = useCallback((seconds: number) => {
    if (playerRef.current) {
      playerRef.current.seekTo(seconds, true);
    }
  }, []);

  const setVolume = useCallback((volume: number) => {
    if (playerRef.current) {
      playerRef.current.setVolume(volume);
    }
  }, []);

  const setPlaybackRate = useCallback((rate: PlaybackSpeed) => {
    setPlaybackRateState(rate);
    rateRef.current = rate;
    try {
      localStorage.setItem(SPEED_KEY, String(rate));
      playerRef.current?.setPlaybackRate?.(rate);
    } catch {
      // ignore
    }
  }, []);

  const toggleMute = useCallback(() => {
    if (playerRef.current) {
      if (playerRef.current.isMuted()) {
        playerRef.current.unMute();
      } else {
        playerRef.current.mute();
      }
    }
  }, []);

  return {
    player,
    isReady,
    isPlaying,
    status,
    errorCode,
    currentTime,
    duration,
    apiReady,
    playbackRate,
    ensureApiLoaded,
    initializePlayer,
    play,
    pause,
    loadVideo,
    seekTo,
    setVolume,
    setPlaybackRate,
    toggleMute,
  };
}
