/**
 * Maintains an active, completely inaudible audio session anchor (looping -84 dBFS PCM WAV
 * plus an ultra-quiet Web Audio oscillator gain node) so Chrome on Android/iOS preserves
 * MediaSession notification/lock-screen controls and avoids aggressive background suspension
 * while streaming via the YouTube IFrame Player API.
 */
function buildQuietWavBlobUrl(): string {
  const sampleRate = 8000;
  const numSamples = 8000;
  const byteLength = 44 + numSamples * 2;
  const buffer = new ArrayBuffer(byteLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  // Subtle -84 dBFS dither ensures mobile AudioTrack mixers do not treat it as dead silence
  for (let i = 0; i < numSamples; i += 1) {
    view.setInt16(44 + i * 2, i % 2 === 0 ? 2 : -2, true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

let cachedSilentUrl: string | null = null;
let sharedAnchorAudio: HTMLAudioElement | null = null;
let sharedAudioContext: AudioContext | null = null;
let sharedGainNode: GainNode | null = null;

export function createSilentMediaSessionAudio(): HTMLAudioElement | null {
  if (typeof document === 'undefined') return null;

  if (sharedAnchorAudio) {
    return sharedAnchorAudio;
  }

  if (!cachedSilentUrl) {
    cachedSilentUrl = buildQuietWavBlobUrl();
  }

  const audio = document.createElement('audio');
  audio.src = cachedSilentUrl;
  audio.loop = true;
  audio.volume = 0.015;
  audio.preload = 'auto';
  audio.setAttribute('playsinline', 'true');
  audio.setAttribute('aria-hidden', 'true');
  sharedAnchorAudio = audio;
  return audio;
}

export function setWebAudioKeepaliveActive(active: boolean) {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (active) {
      if (!sharedAudioContext) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = 30;
        gain.gain.value = 0.0001;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        sharedAudioContext = ctx;
        sharedGainNode = gain;
      }
      if (sharedAudioContext.state === 'suspended') {
        void sharedAudioContext.resume().catch(() => {});
      }
      if (sharedGainNode) {
        sharedGainNode.gain.value = 0.0001;
      }
    } else if (sharedAudioContext && sharedAudioContext.state === 'running') {
      void sharedAudioContext.suspend().catch(() => {});
    }
  } catch {
    // Ignore unsupported AudioContext operations
  }
}

export function unlockMediaAudioSession(keepPlaying = true) {
  const audio = createSilentMediaSessionAudio();
  if (audio) {
    void audio
      .play()
      .then(() => {
        if (!keepPlaying) {
          audio.pause();
        }
      })
      .catch(() => {
        // Ignore gesture error
      });
  }
  setWebAudioKeepaliveActive(keepPlaying);
}
