import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ListMusic,
  Music2,
  Play,
  Radio,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { usePlayer } from '@/context/PlayerContext';
import { usePlaylists } from '@/hooks/useStorage';
import { getOptimizedThumbnail } from '@/utils/personalization';
import { emitAppNotice } from '@/utils/appNotice';

export const QueueDrawer: React.FC = () => {
  const {
    isQueueOpen,
    closeQueue,
    queue,
    currentIndex,
    currentVideo,
    radioAutoplay,
    radioLoading,
    toggleRadioAutoplay,
    playFromQueue,
    removeFromQueue,
    moveQueueItem,
    clearUpcomingQueue,
  } = usePlayer();
  const { createPlaylist, addToPlaylist } = usePlaylists();
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);

  if (!isQueueOpen) return null;

  const handleSaveAsPlaylist = async () => {
    if (queue.length === 0 || savingPlaylist) return;
    setSavingPlaylist(true);
    try {
      const label = `Queue Mix · ${new Date().toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      })}`;
      const created = await createPlaylist(label);
      if (created) {
        for (const video of queue) {
          await addToPlaylist(created.id, video);
        }
        setSavedFeedback(true);
        emitAppNotice(`Saved ${queue.length} tracks to "${label}".`);
        window.setTimeout(() => setSavedFeedback(false), 2000);
      }
    } finally {
      setSavingPlaylist(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Playback Queue"
      className="fixed inset-0 z-[65] flex items-end md:items-stretch md:justify-end bg-slate-950/65 backdrop-blur-sm"
      onClick={closeQueue}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:w-[420px] max-h-[84vh] md:max-h-screen glass-chrome border-t md:border-t-0 md:border-l border-blue-200/20 rounded-t-3xl md:rounded-none flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Mobile grab handle */}
        <div className="md:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-blue-200/30" />
        </div>

        {/* Drawer Header */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ListMusic className="w-5 h-5 shrink-0" style={{ color: 'var(--theme-primary)' }} />
            <div className="min-w-0">
              <h3 className="text-base font-bold text-white truncate">Up Next</h3>
              <p className="text-xs text-white/55 tabular-nums">
                {queue.length} {queue.length === 1 ? 'track' : 'tracks'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeQueue}
            aria-label="Close queue"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 text-white/75 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Radio Autoplay Control + Batch Actions */}
        <div className="px-5 py-3 border-b border-white/10 space-y-3 bg-white/[0.02]">
          <button
            type="button"
            onClick={toggleRadioAutoplay}
            className="w-full flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 hover:bg-white/[0.08] transition-colors"
          >
            <div className="flex items-center gap-2.5 text-left min-w-0">
              <Radio
                className="w-4 h-4 shrink-0"
                style={{ color: radioAutoplay ? 'var(--theme-primary)' : 'rgba(255,255,255,0.45)' }}
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">Radio Autoplay</p>
                <p className="text-[11px] text-white/55 truncate">
                  {radioLoading
                    ? 'Finding matching tracks…'
                    : 'Keep similar tracks playing'}
                </p>
              </div>
            </div>
            <span
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0"
              style={
                radioAutoplay
                  ? {
                      backgroundColor: 'rgba(var(--theme-primary-rgb), 0.2)',
                      color: 'var(--theme-primary)',
                    }
                  : { backgroundColor: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.55)' }
              }
            >
              {radioAutoplay ? 'ON' : 'OFF'}
            </span>
          </button>

          {queue.length > 0 && (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void handleSaveAsPlaylist()}
                disabled={savingPlaylist}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-white/90 transition-colors"
              >
                {savedFeedback ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{savedFeedback ? 'Saved' : 'Save Queue'}</span>
              </button>

              {queue.length > 1 && (
                <button
                  type="button"
                  onClick={clearUpcomingQueue}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl text-xs font-medium text-rose-300/85 hover:text-rose-200 hover:bg-rose-500/10 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Queue Track Rows */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5 safe-pad-bottom">
          {queue.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Music2 className="w-9 h-9 text-white/30 mx-auto" />
              <p className="text-sm font-medium text-white">Queue is empty</p>
              <p className="text-xs text-white/55">Play any track to start listening.</p>
            </div>
          ) : (
            queue.map((item, idx) => {
              const isCurrent = idx === currentIndex && currentVideo?.id === item.id;
              const thumb = getOptimizedThumbnail(item, 'compact');

              return (
                <div
                  key={`${item.id}-${idx}`}
                  className="rounded-xl px-2.5 py-2 flex items-center gap-2.5 transition-colors border"
                  style={
                    isCurrent
                      ? {
                          backgroundColor: 'rgba(var(--theme-primary-rgb), 0.16)',
                          borderColor: 'rgba(var(--theme-primary-rgb), 0.36)',
                        }
                      : { borderColor: 'transparent' }
                  }
                >
                  <button
                    type="button"
                    onClick={() => playFromQueue(idx)}
                    className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                  >
                    <div className="relative w-11 h-11 rounded-lg overflow-hidden bg-slate-900/80 shrink-0">
                      {thumb ? (
                        <img src={thumb} alt={item.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Music2 className="w-4 h-4 text-white/50" />
                        </div>
                      )}
                      {isCurrent && (
                        <span className="absolute inset-0 bg-black/45 flex items-center justify-center">
                          <Play
                            className="w-4 h-4 fill-current"
                            style={{ color: 'var(--theme-primary)' }}
                          />
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p
                        className="text-xs sm:text-sm font-semibold truncate"
                        style={{ color: isCurrent ? 'var(--theme-primary)' : '#ffffff' }}
                      >
                        {item.title}
                      </p>
                      <p className="text-[11px] text-white/55 truncate">{item.channelTitle}</p>
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveQueueItem(idx, idx - 1)}
                      aria-label="Move up"
                      className="min-h-[36px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-white/60 hover:text-white hover:bg-white/10 disabled:opacity-25 transition-colors"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === queue.length - 1}
                      onClick={() => moveQueueItem(idx, idx + 1)}
                      aria-label="Move down"
                      className="min-h-[36px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-white/60 hover:text-white hover:bg-white/10 disabled:opacity-25 transition-colors"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromQueue(idx)}
                      aria-label="Remove from queue"
                      className="min-h-[36px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-white/60 hover:text-rose-300 hover:bg-rose-500/10 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
