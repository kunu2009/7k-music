import { useState, useEffect, useCallback, useRef } from 'react';
import { PlaybackSpeed, PlayerStatus, YTPlayer, YouTubeVideo } from '@/types';

interface UseYouTubePlayerOptions {
  onVideoEnd?: () => void;
  onError?: (error: number) => void;
  onMuteSync?: (muted: boolean) => void;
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
  const [wantsPlayback, setWantsPlayback] = useState(false);
  const [status, setStatus] = useState<PlayerStatus>('idle');
  const [errorCode, setErrorCode] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [apiReady, setApiReady] = useState(false);
  const [playbackRate, setPlaybackRateState] = useState<PlaybackSpeed>(readSavedSpeed);

  const playerRef = useRef<YTPlayer | null>(null);
  const isReadyRef = useRef(false);
  const isPlayingRef = useRef(false);
  const playbackIntentRef = useRef(false);
  const reconcileIntervalRef = useRef<number | null>(null);
  const rescueTimersRef = useRef<number[]>([]);
  const optionsRef = useRef(options);
  const rateRef = useRef<PlaybackSpeed>(playbackRate);
  const apiLoadRequestedRef = useRef(false);
  const activeVideoIdRef = useRef<string | null>(null);
  const endedHandledForVideoRef = useRef<string | null>(null);
  const lastMutedRef = useRef<boolean | null>(null);
  const hiddenTransitionTsRef = useRef<number>(0);
  const bgResumeAttemptsRef = useRef<number>(0);
  const lastLoadTsRef = useRef<number>(0);

  const pendingLoadRef = useRef<{
    videoId: string;
    autoplay: boolean;
    startSeconds?: number;
  } | null>(null);
  const pendingPlayRef = useRef(false);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    rateRef.current = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const clearRescueTimers = useCallback(() => {
    for (const id of rescueTimersRef.current) {
      window.clearTimeout(id);
    }
    rescueTimersRef.current = [];
  }, []);

  const setPlaybackIntent = useCallback((intent: boolean) => {
    playbackIntentRef.current = intent;
    setWantsPlayback(intent);
    if (!intent) {
      bgResumeAttemptsRef.current = 0;
      clearRescueTimers();
    }
  }, [clearRescueTimers]);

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

  const scheduleBackgroundResume = useCallback(
    (ytPlayer: YTPlayer) => {
      if (!playbackIntentRef.current || bgResumeAttemptsRef.current >= 4) {
        return false;
      }

      bgResumeAttemptsRef.current += 1;
      clearRescueTimers();

      const kick = () => {
        if (!playbackIntentRef.current || !playerRef.current || !isReadyRef.current) return;
        try {
          const liveState = playerRef.current.getPlayerState?.();
          if (liveState !== 1) {
            playerRef.current.playVideo();
          }
        } catch {
          // ignore transient background error
        }
      };

      kick();
      rescueTimersRef.current = [
        window.setTimeout(kick, 120),
        window.setTimeout(kick, 550),
        window.setTimeout(() => {
          if (!playbackIntentRef.current) return;
          try {
            const state = ytPlayer.getPlayerState?.();
            if (state !== 1 && state !== 3) {
              kick();
            }
          } catch {
            // ignore
          }
        }, 1400),
      ];
      return true;
    },
    [clearRescueTimers]
  );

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
      }, 60);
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

  // Warm the YouTube IFrame API immediately so first tap plays within the user gesture
  useEffect(() => {
    ensureApiLoaded();
  }, [ensureApiLoaded]);

  const syncFromPlayer = useCallback(
    (ytPlayer: YTPlayer, explicitState?: number) => {
      try {
        const state = explicitState ?? ytPlayer.getPlayerState?.();
        const rawTime = ytPlayer.getCurrentTime?.();
        const rawDuration = ytPlayer.getDuration?.();
        const muted = ytPlayer.isMuted?.();

        if (typeof rawTime === 'number' && Number.isFinite(rawTime)) {
          setCurrentTime(rawTime);
        }
        if (typeof rawDuration === 'number' && Number.isFinite(rawDuration) && rawDuration > 0) {
          setDuration(rawDuration);
        }
        if (typeof muted === 'boolean' && muted !== lastMutedRef.current) {
          lastMutedRef.current = muted;
          optionsRef.current.onMuteSync?.(muted);
        }

        // Background end-of-track safety net when tab was throttled
        if (
          playbackIntentRef.current &&
          typeof rawDuration === 'number' &&
          rawDuration > 10 &&
          typeof rawTime === 'number' &&
          rawTime >= rawDuration - 0.75 &&
          state !== 1
        ) {
          const endedKey = activeVideoIdRef.current || 'unknown';
          if (endedHandledForVideoRef.current !== endedKey) {
            endedHandledForVideoRef.current = endedKey;
            optionsRef.current.onVideoEnd?.();
            return;
          }
        }

        if (state === 1) {
          endedHandledForVideoRef.current = null;
          bgResumeAttemptsRef.current = 0;
          clearRescueTimers();
          playbackIntentRef.current = true;
          setWantsPlayback(true);
          setIsPlaying(true);
          setStatus('playing');
          setErrorCode(null);
        } else if (state === 2) {
          const nativeBgTs = window.__7kAppBackgroundedAt || 0;
          const recentlyBackgrounded =
            document.hidden ||
            window.__7kNativeInBackground === true ||
            Date.now() - Math.max(hiddenTransitionTsRef.current, nativeBgTs) < 6000;
          const isTrackLoading = Date.now() - lastLoadTsRef.current < 1500;

          if (playbackIntentRef.current && (recentlyBackgrounded || isTrackLoading)) {
            if (scheduleBackgroundResume(ytPlayer)) {
              setIsPlaying(true);
              setStatus('playing');
              return;
            }
          }

          playbackIntentRef.current = false;
          setWantsPlayback(false);
          setIsPlaying(false);
          setStatus('paused');
        } else if (state === 3) {
          setStatus('buffering');
        } else if (state === 5 || state === -1) {
          const nativeBgTs = window.__7kAppBackgroundedAt || 0;
          const recentlyBackgrounded =
            document.hidden ||
            window.__7kNativeInBackground === true ||
            Date.now() - Math.max(hiddenTransitionTsRef.current, nativeBgTs) < 6000;
          if (playbackIntentRef.current && recentlyBackgrounded && state === -1) {
            scheduleBackgroundResume(ytPlayer);
            return;
          }
          if (!playbackIntentRef.current) {
            setIsPlaying(false);
          }
          setStatus((prev) => (prev === 'loading' ? 'loading' : 'paused'));
        } else if (state === 0) {
          setIsPlaying(false);
          setStatus('paused');
          const endedKey = activeVideoIdRef.current || 'unknown';
          if (endedHandledForVideoRef.current !== endedKey) {
            endedHandledForVideoRef.current = endedKey;
            optionsRef.current.onVideoEnd?.();
          }
        }
      } catch {
        // Player might be transitioning or momentarily unavailable
      }
    },
    [clearRescueTimers, scheduleBackgroundResume]
  );

  const startReconciler = useCallback(() => {
    if (reconcileIntervalRef.current) return;
    reconcileIntervalRef.current = window.setInterval(() => {
      if (!playerRef.current || !isReadyRef.current) return;
      syncFromPlayer(playerRef.current);
    }, 500);
  }, [syncFromPlayer]);

  const stopReconciler = useCallback(() => {
    if (reconcileIntervalRef.current) {
      window.clearInterval(reconcileIntervalRef.current);
      reconcileIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        hiddenTransitionTsRef.current = Date.now();
        bgResumeAttemptsRef.current = 0;
        if (playbackIntentRef.current && playerRef.current && isReadyRef.current) {
          window.setTimeout(() => {
            if (!document.hidden || !playbackIntentRef.current || !playerRef.current) return;
            try {
              const state = playerRef.current.getPlayerState?.();
              if (state !== 1 && state !== 3) {
                scheduleBackgroundResume(playerRef.current);
              }
            } catch {
              // ignore
            }
          }, 260);
        }
      } else {
        bgResumeAttemptsRef.current = 0;
        if (playerRef.current && isReadyRef.current) {
          syncFromPlayer(playerRef.current);
        }
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [scheduleBackgroundResume, syncFromPlayer]);

  const executeLoad = useCallback(
    (ytPlayer: YTPlayer, videoId: string, autoplay: boolean, startSeconds?: number) => {
      activeVideoIdRef.current = videoId;
      endedHandledForVideoRef.current = null;
      bgResumeAttemptsRef.current = 0;
      lastLoadTsRef.current = Date.now();
      clearRescueTimers();
      setErrorCode(null);
      setCurrentTime(startSeconds && startSeconds > 0 ? startSeconds : 0);
      setPlaybackIntent(autoplay);
      setStatus(autoplay ? 'loading' : 'paused');
      setIsPlaying(autoplay);

      const payload =
        typeof startSeconds === 'number' && startSeconds > 0
          ? { videoId, startSeconds }
          : videoId;

      if (autoplay) {
        ytPlayer.loadVideoById(payload);
        try {
          ytPlayer.playVideo?.();
        } catch {
          // ignore if still loading
        }
      } else {
        ytPlayer.cueVideoById(payload);
      }

      window.setTimeout(() => {
        applyPlaybackPreferences();
      }, 250);
    },
    [applyPlaybackPreferences, clearRescueTimers, setPlaybackIntent]
  );

  const initializePlayer = useCallback(
    (elementId: string, videoId?: string) => {
      if (!window.YT || !window.YT.Player) {
        return;
      }

      if (playerRef.current) {
        try {
          stopReconciler();
          clearRescueTimers();
          playerRef.current.destroy();
          playerRef.current = null;
          isReadyRef.current = false;
          setPlayer(null);
          setIsReady(false);
        } catch {
          // ignore cleanup failure
        }
      }

      try {
        const created = new window.YT.Player(elementId, {
          height: '100%',
          width: '100%',
          videoId: videoId || '',
          playerVars: {
            autoplay: 0,
            controls: 1,
            enablejsapi: 1,
            modestbranding: 1,
            iv_load_policy: 3,
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
            widget_referrer: window.location.href,
          },
          events: {
            onReady: (event) => {
              isReadyRef.current = true;
              playerRef.current = event.target;
              try {
                const iframe = event.target.getIframe?.();
                if (iframe) {
                  iframe.setAttribute(
                    'allow',
                    'autoplay; encrypted-media; picture-in-picture; fullscreen'
                  );
                  iframe.setAttribute('playsinline', '1');
                }
              } catch {
                // ignore cross-origin attribute errors
              }

              setIsReady(true);
              setErrorCode(null);
              setPlayer(event.target);
              applyPlaybackPreferences();
              startReconciler();

              if (pendingLoadRef.current) {
                const queued = pendingLoadRef.current;
                pendingLoadRef.current = null;
                pendingPlayRef.current = false;
                executeLoad(event.target, queued.videoId, queued.autoplay, queued.startSeconds);
              } else if (pendingPlayRef.current) {
                pendingPlayRef.current = false;
                setPlaybackIntent(true);
                event.target.playVideo();
                setIsPlaying(true);
                setStatus('loading');
              } else {
                setStatus('paused');
              }
            },
            onStateChange: (event) => {
              syncFromPlayer(event.target, event.data);
              if (event.data === 1) {
                applyPlaybackPreferences();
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

        try {
          const iframe = created?.getIframe?.();
          if (iframe) {
            iframe.setAttribute(
              'allow',
              'autoplay; encrypted-media; picture-in-picture; fullscreen'
            );
            iframe.setAttribute('playsinline', '1');
          }
        } catch {
          // ignore pre-ready iframe lookup
        }
      } catch (error) {
        console.error('Error initializing player:', error);
      }
    },
    [
      applyPlaybackPreferences,
      clearRescueTimers,
      executeLoad,
      setPlaybackIntent,
      startReconciler,
      stopReconciler,
      syncFromPlayer,
    ]
  );

  useEffect(() => {
    return () => {
      stopReconciler();
      clearRescueTimers();
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
        isReadyRef.current = false;
      }
    };
  }, [clearRescueTimers, stopReconciler]);

  const play = useCallback(
    (fallbackVideoId?: string, startSeconds?: number) => {
      ensureApiLoaded();
      setPlaybackIntent(true);

      if (!playerRef.current || !isReadyRef.current) {
        if (fallbackVideoId) {
          pendingLoadRef.current = { videoId: fallbackVideoId, autoplay: true, startSeconds };
        } else {
          pendingPlayRef.current = true;
        }
        setIsPlaying(true);
        setStatus('loading');
        return;
      }

      try {
        setErrorCode(null);
        const liveState = playerRef.current.getPlayerState?.();
        if (
          fallbackVideoId &&
          (liveState === -1 || activeVideoIdRef.current !== fallbackVideoId)
        ) {
          executeLoad(playerRef.current, fallbackVideoId, true, startSeconds);
          return;
        }
        playerRef.current.playVideo();
        setIsPlaying(true);
        if (liveState !== 1) {
          setStatus('loading');
        }
      } catch (error) {
        console.error('Error playing video:', error);
      }
    },
    [ensureApiLoaded, executeLoad, setPlaybackIntent]
  );

  const pause = useCallback(() => {
    setPlaybackIntent(false);
    pendingPlayRef.current = false;
    if (pendingLoadRef.current) {
      pendingLoadRef.current = { ...pendingLoadRef.current, autoplay: false };
    }
    if (playerRef.current && isReadyRef.current) {
      try {
        playerRef.current.pauseVideo();
      } catch (error) {
        console.error('Error pausing video:', error);
      }
    }
    setIsPlaying(false);
    setStatus('paused');
  }, [setPlaybackIntent]);

  const togglePlayPause = useCallback(
    (fallbackVideoId?: string, startSeconds?: number) => {
      ensureApiLoaded();
      if (!playerRef.current || !isReadyRef.current) {
        if (isPlayingRef.current) {
          pause();
        } else {
          play(fallbackVideoId, startSeconds);
        }
        return;
      }

      try {
        const liveState = playerRef.current.getPlayerState?.();
        if (liveState === 1 || (liveState === 3 && isPlayingRef.current)) {
          pause();
        } else {
          play(fallbackVideoId, startSeconds);
        }
      } catch {
        if (isPlayingRef.current) {
          pause();
        } else {
          play(fallbackVideoId, startSeconds);
        }
      }
    },
    [ensureApiLoaded, pause, play]
  );

  const loadVideo = useCallback(
    (video: YouTubeVideo, autoplay = true, startSeconds?: number) => {
      ensureApiLoaded();
      activeVideoIdRef.current = video.id;
      setPlaybackIntent(autoplay);

      if (!playerRef.current || !isReadyRef.current) {
        pendingLoadRef.current = { videoId: video.id, autoplay, startSeconds };
        pendingPlayRef.current = autoplay;
        setIsPlaying(autoplay);
        setStatus(autoplay ? 'loading' : 'paused');
        return;
      }

      try {
        pendingLoadRef.current = null;
        pendingPlayRef.current = false;
        executeLoad(playerRef.current, video.id, autoplay, startSeconds);
      } catch (error) {
        console.error('Error loading video:', error);
      }
    },
    [ensureApiLoaded, executeLoad, setPlaybackIntent]
  );

  const seekTo = useCallback((seconds: number) => {
    setCurrentTime(seconds);
    if (playerRef.current && isReadyRef.current) {
      try {
        playerRef.current.seekTo(seconds, true);
      } catch {
        // ignore seek before ready
      }
    }
  }, []);

  const setVolume = useCallback((volume: number) => {
    if (playerRef.current && isReadyRef.current) {
      playerRef.current.setVolume(volume);
    }
  }, []);

  const setPlaybackRate = useCallback((rate: PlaybackSpeed) => {
    setPlaybackRateState(rate);
    rateRef.current = rate;
    try {
      localStorage.setItem(SPEED_KEY, String(rate));
      if (isReadyRef.current) {
        playerRef.current?.setPlaybackRate?.(rate);
      }
    } catch {
      // ignore
    }
  }, []);

  const toggleMute = useCallback(() => {
    if (playerRef.current && isReadyRef.current) {
      try {
        if (playerRef.current.isMuted()) {
          playerRef.current.unMute();
          lastMutedRef.current = false;
          optionsRef.current.onMuteSync?.(false);
        } else {
          playerRef.current.mute();
          lastMutedRef.current = true;
          optionsRef.current.onMuteSync?.(true);
        }
      } catch {
        // ignore
      }
    }
  }, []);

  return {
    player,
    isReady,
    isPlaying,
    wantsPlayback,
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
    togglePlayPause,
    loadVideo,
    seekTo,
    setVolume,
    setPlaybackRate,
    toggleMute,
    setPlaybackIntent,
  };
}
