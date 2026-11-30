/**
 * Generates an in-memory 1-second silent PCM WAV Blob URL so browsers & Android
 * keep persistent OS / Lock Screen / Chrome notification playback controls active
 * while streaming via the YouTube IFrame Player API.
 */
function buildSilentWavBlobUrl(): string {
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

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

let cachedSilentUrl: string | null = null;

export function createSilentMediaSessionAudio(): HTMLAudioElement | null {
  if (typeof document === 'undefined') return null;

  if (!cachedSilentUrl) {
    cachedSilentUrl = buildSilentWavBlobUrl();
  }

  const audio = document.createElement('audio');
  audio.src = cachedSilentUrl;
  audio.loop = true;
  audio.volume = 0.01;
  audio.preload = 'auto';
  audio.setAttribute('playsinline', 'true');
  audio.setAttribute('aria-hidden', 'true');
  return audio;
}
