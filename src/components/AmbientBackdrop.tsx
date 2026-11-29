import React, { useEffect, useState } from 'react';
import { isLightNetworkArtworkMode } from '@/utils/artwork';

/**
 * Lightweight, fixed atmospheric backdrop that removes flat-black dead space
 * across every route using already-cached local .webp artwork and GPU layers.
 * Automatically steps back to crisp gradients when Data Saver mode is enabled.
 */
export const AmbientBackdrop: React.FC = () => {
  const [lightMode, setLightMode] = useState<boolean>(() => isLightNetworkArtworkMode());
  const [topLoaded, setTopLoaded] = useState(false);
  const [bottomLoaded, setBottomLoaded] = useState(false);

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
      {/* Base deep indigo gradient canvas (instant paint, zero network cost) */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#040814] via-[#09132c] to-[#050a18]" />

      {/* Local cached artwork washes (hidden cleanly when Data Saver is active) */}
      {!lightMode && (
        <>
          <img
            src="/art/cobalt-halftone.webp"
            alt=""
            width={560}
            height={995}
            decoding="async"
            onLoad={() => setTopLoaded(true)}
            className={`absolute -top-24 -right-16 w-[78vw] max-w-[780px] h-[75vh] object-cover mix-blend-screen transition-opacity duration-500 ease-out ${
              topLoaded ? 'opacity-[0.17]' : 'opacity-0'
            }`}
            style={{
              maskImage: 'radial-gradient(ellipse at 72% 24%, black 15%, transparent 74%)',
              WebkitMaskImage: 'radial-gradient(ellipse at 72% 24%, black 15%, transparent 74%)',
            }}
          />
          <img
            src="/art/denim-stars.webp"
            alt=""
            width={480}
            height={853}
            decoding="async"
            onLoad={() => setBottomLoaded(true)}
            className={`absolute -bottom-24 -left-16 w-[72vw] max-w-[680px] h-[70vh] object-cover mix-blend-lighten transition-opacity duration-500 ease-out ${
              bottomLoaded ? 'opacity-[0.14]' : 'opacity-0'
            }`}
            style={{
              maskImage: 'radial-gradient(ellipse at 25% 78%, black 12%, transparent 72%)',
              WebkitMaskImage: 'radial-gradient(ellipse at 25% 78%, black 12%, transparent 72%)',
            }}
          />
        </>
      )}

      {/* Atmospheric cobalt studio glow & contrast safety veil */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(880px 540px at 14% 6%, rgba(86, 128, 255, 0.16), transparent 62%), radial-gradient(760px 520px at 88% 82%, rgba(56, 189, 248, 0.10), transparent 60%)',
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#040814]/45 via-transparent to-[#040814]/75" />
    </div>
  );
};
