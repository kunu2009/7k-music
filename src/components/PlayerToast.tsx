import React from 'react';
import { useCoverPalette } from '@/hooks/useCoverPalette';
import { usePlayer } from '@/context/PlayerContext';

interface PlayerToastProps {
  message: string | null;
}

export const PlayerToast: React.FC<PlayerToastProps> = ({ message }) => {
  const { currentVideo } = usePlayer();
  const palette = useCoverPalette(currentVideo);

  if (!message) return null;

  return (
    <div className="fixed left-1/2 -translate-x-1/2 bottom-24 sm:bottom-28 z-[70] px-4 pointer-events-none">
      <div
        className="rounded-2xl px-4 py-2 shadow-2xl backdrop-blur-xl border text-white"
        style={{
          backgroundColor: 'rgba(10, 14, 24, 0.9)',
          borderColor: palette.borderTint,
        }}
      >
        <p className="text-white/95 text-xs sm:text-sm whitespace-nowrap">{message}</p>
      </div>
    </div>
  );
};
