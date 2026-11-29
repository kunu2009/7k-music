import React from 'react';
import { OptimizedArtwork } from '@/components/OptimizedArtwork';
import { ArtworkKey, isLightNetworkArtworkMode } from '@/utils/artwork';

interface SectionBackdropProps {
  art: ArtworkKey;
  treatment?: 'default' | 'duotone-dark' | 'framed-print';
  objectPosition?: string;
  priority?: boolean;
  imageOpacityClass?: string;
  scrimClassName?: string;
}

/**
 * Reusable image-backed section overlay with calibrated contrast scrims.
 * Respects Data Saver by stepping cleanly down to a rich gradient backdrop.
 */
export const SectionBackdrop: React.FC<SectionBackdropProps> = ({
  art,
  treatment = 'default',
  objectPosition,
  priority = false,
  imageOpacityClass = 'opacity-30',
  scrimClassName = 'bg-gradient-to-br from-[#050b1b]/92 via-[#08132d]/76 to-[#050b1d]/92',
}) => {
  const lightMode = isLightNetworkArtworkMode();

  return (
    <>
      {!lightMode && (
        <OptimizedArtwork
          art={art}
          treatment={treatment}
          objectPosition={objectPosition}
          priority={priority}
          className={`pointer-events-none select-none absolute inset-0 w-full h-full ${imageOpacityClass}`}
        />
      )}
      <div className={`pointer-events-none absolute inset-0 ${scrimClassName}`} />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(640px 280px at 92% 0%, rgba(123, 168, 255, 0.12), transparent 65%)',
        }}
      />
    </>
  );
};
