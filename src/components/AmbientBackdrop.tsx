import React, { useEffect, useState } from 'react';
import { isLightNetworkArtworkMode } from '@/utils/artwork';
import { usePlayer } from '@/context/PlayerContext';

/**
 * Dynamic atmospheric backdrop synced to the active track's album cover palette.
 * Keeps contrast clean across all routes while coloring the ambient canvas seamlessly.
 */
export const AmbientBackdrop: React.FC = () => {
  const { currentVideo } = usePlayer();
  const [lightMode, setLightMode] = useState<boolean>(() => isLightNetworkArtworkMode());
  const [topLoaded, setTopLoaded] = useState(false);

  useEffect(() => {
    const syncPreference = () => {
      setLightMode(isLightNetworkArtworkMode());
    };

    window.addEventListener('7k-settings-updated', syncPreference);
    window.addEventListener('storage', syncPreference);
    return () => {
      window.removeEventListener('7k-settings-updated', syncPreference);
      window.removeEventListener('storage', syncPreference);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
      style={{ contain: 'strict' }}
    >
      {/* Base dynamic canvas anchored to deep dark ground */}
      <div
        className="absolute inset-0 transition-colors duration-1000 ease-out"
        style={{
          background: currentVideo
            ? 'linear-gradient(175deg, var(--theme-canvas-mid) 0%, #070a14 48%, #05070e 100%)'
            : 'linear-gradient(175deg, #0b1328 0%, #070a14 52%, #05070e 100%)',
        }}
      />

      {/* Subtle album-cover aura */}
      <div
        className="absolute inset-0 transition-all duration-1000 ease-out"
        style={{
          background:
            'radial-gradient(880px 520px at 14% 0%, rgba(var(--theme-primary-rgb), 0.22), transparent 64%), radial-gradient(720px 480px at 88% 84%, rgba(var(--theme-secondary-rgb), 0.12), transparent 62%)',
        }}
      />

      {/* Subtle texture artwork wash when Data Saver is off */}
      {!lightMode && (
        <img
          src="/art/cobalt-halftone.webp"
          alt=""
          width={560}
          height={995}
          decoding="async"
          onLoad={() => setTopLoaded(true)}
          className={`absolute -top-28 -right-20 w-[72vw] max-w-[700px] h-[68vh] object-cover mix-blend-screen transition-opacity duration-700 ease-out ${
            topLoaded ? 'opacity-[0.09]' : 'opacity-0'
          }`}
          style={{
            maskImage: 'radial-gradient(ellipse at 72% 24%, black 15%, transparent 72%)',
            WebkitMaskImage: 'radial-gradient(ellipse at 72% 24%, black 15%, transparent 72%)',
          }}
        />
      )}

      {/* Contrast safety veil */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-[#05070e]/80" />
    </div>
  );
};
