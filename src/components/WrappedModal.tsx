import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Disc3,
  Flame,
  Music2,
  Play,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { WrappedReport, YouTubeVideo } from '@/types';
import { usePlayer } from '@/context/PlayerContext';
import { emitAppNotice } from '@/utils/appNotice';

interface WrappedModalProps {
  report: WrappedReport | null;
  onClose: () => void;
}

const SLIDE_COUNT = 5;

const SLIDE_GRADIENTS = [
  'from-[#0d1f4d] via-[#091330] to-[#050914]',
  'from-[#1c1347] via-[#0d183b] to-[#050914]',
  'from-[#0c2d48] via-[#091a38] to-[#050914]',
  'from-[#162756] via-[#12163b] to-[#050914]',
  'from-[#0d2e3d] via-[#131d47] to-[#050914]',
];

export const WrappedModal: React.FC<WrappedModalProps> = ({ report, onClose }) => {
  const { playVideo } = usePlayer();
  const [slideIndex, setSlideIndex] = useState(0);

  useEffect(() => {
    setSlideIndex(0);
  }, [report?.periodKey]);

  useEffect(() => {
    if (!report) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setSlideIndex((i) => Math.min(SLIDE_COUNT - 1, i + 1));
      if (e.key === 'ArrowLeft') setSlideIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [report, onClose]);

  if (!report) return null;

  const handlePlayTopSong = () => {
    if (!report.topSong) return;
    const video: YouTubeVideo = {
      id: report.topSong.id,
      title: report.topSong.title,
      channelTitle: report.topSong.artist,
      thumbnails: {
        default: report.topSong.artwork || `https://i.ytimg.com/vi/${report.topSong.id}/default.jpg`,
        medium: report.topSong.artwork || `https://i.ytimg.com/vi/${report.topSong.id}/mqdefault.jpg`,
        high: `https://i.ytimg.com/vi/${report.topSong.id}/hqdefault.jpg`,
      },
      publishedAt: new Date().toISOString(),
    };
    playVideo(video);
    onClose();
  };

  const handleCopySummary = async () => {
    const lines = [
      `7K Music Wrapped — ${report.periodLabel}`,
      `Minutes Listened: ${report.totalMinutes}`,
      report.topArtist ? `Top Artist: ${report.topArtist.name}` : '',
      report.topSong ? `Top Anthem: ${report.topSong.title} (${report.topSong.artist})` : '',
      `Listening Persona: ${report.personaTitle}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(lines);
      emitAppNotice('Wrapped summary copied to clipboard.');
    } catch {
      emitAppNotice('Ready to share your Wrapped recap.');
    }
  };

  const prevSlide = () => setSlideIndex((i) => Math.max(0, i - 1));
  const nextSlide = () => {
    if (slideIndex >= SLIDE_COUNT - 1) {
      onClose();
      return;
    }
    setSlideIndex((i) => i + 1);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${report.periodLabel} Wrapped`}
      className="fixed inset-0 z-[80] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
    >
      <div
        className={`relative w-full max-w-md h-[640px] max-h-[90vh] rounded-3xl border border-blue-200/25 bg-gradient-to-br ${SLIDE_GRADIENTS[slideIndex]} shadow-2xl flex flex-col overflow-hidden`}
      >
        {/* Top Story Progress Bars + Close */}
        <div className="px-4 pt-4 pb-2 space-y-3 shrink-0 z-10">
          <div className="grid grid-cols-5 gap-1.5">
            {Array.from({ length: SLIDE_COUNT }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Jump to slide ${idx + 1}`}
                onClick={() => setSlideIndex(idx)}
                className="h-1.5 rounded-full bg-white/20 overflow-hidden"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    idx <= slideIndex ? 'w-full bg-blue-100' : 'w-0 bg-transparent'
                  }`}
                />
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-100/80">
              <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
              <span>7K WRAPPED · {report.periodLabel}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Wrapped"
              className="min-h-[38px] min-w-[38px] rounded-full bg-white/10 hover:bg-white/20 inline-flex items-center justify-center text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Animated Slide Content */}
        <div key={slideIndex} className="flex-1 px-6 py-4 flex flex-col justify-center motion-fade-up overflow-y-auto">
          {slideIndex === 0 && (
            <div className="space-y-6 text-center">
              <div className="w-16 h-16 rounded-2xl bg-blue-300/15 border border-blue-200/25 flex items-center justify-center mx-auto">
                <Clock className="w-8 h-8 text-blue-200" />
              </div>
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-widest text-blue-200/80 font-semibold">
                  Your {report.kind === 'year' ? 'Year' : 'Month'} in Sound
                </p>
                <h2 className="text-5xl font-extrabold text-white tabular-nums tracking-tight">
                  {report.totalMinutes}
                </h2>
                <p className="text-base text-blue-100/80 font-medium">minutes tuned in</p>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="rounded-2xl bg-white/8 border border-white/10 p-3.5">
                  <div className="text-2xl font-bold text-white tabular-nums">{report.tracksPlayed}</div>
                  <div className="text-xs text-blue-100/65 mt-0.5">Tracks spun</div>
                </div>
                <div className="rounded-2xl bg-white/8 border border-white/10 p-3.5">
                  <div className="text-2xl font-bold text-white tabular-nums">{report.streakDays}</div>
                  <div className="text-xs text-blue-100/65 mt-0.5">Active days</div>
                </div>
              </div>
            </div>
          )}

          {slideIndex === 1 && (
            <div className="space-y-6 text-center">
              <p className="text-xs uppercase tracking-widest text-blue-200/80 font-semibold">
                Your #1 Obsession
              </p>
              <div className="w-36 h-36 rounded-full mx-auto overflow-hidden border-4 border-blue-200/40 shadow-[0_0_40px_rgba(123,168,255,0.35)] bg-slate-900">
                {report.topArtist?.artwork ? (
                  <img
                    src={report.topArtist.artwork}
                    alt={report.topArtist.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <User className="w-12 h-12 text-blue-200" />
                  </div>
                )}
              </div>
              <div className="space-y-1.5">
                <h3 className="text-3xl font-bold text-white leading-tight">
                  {report.topArtist?.name || 'Music Explorer'}
                </h3>
                {report.topArtist && (
                  <p className="text-sm text-blue-100/75 tabular-nums">
                    {report.topArtist.plays} plays · {Math.max(1, Math.round(report.topArtist.seconds / 60))} min together
                  </p>
                )}
              </div>
            </div>
          )}

          {slideIndex === 2 && (
            <div className="space-y-6 text-center">
              <p className="text-xs uppercase tracking-widest text-cyan-200/85 font-semibold">
                Your Top Anthem
              </p>
              <div className="w-44 h-44 rounded-3xl mx-auto overflow-hidden border border-white/20 shadow-2xl bg-slate-900">
                {report.topSong?.artwork ? (
                  <img
                    src={report.topSong.artwork}
                    alt={report.topSong.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Disc3 className="w-14 h-14 text-cyan-200" />
                  </div>
                )}
              </div>
              <div className="space-y-1">
                <h3 className="text-2xl font-bold text-white line-clamp-2">
                  {report.topSong?.title || 'Discovering Fresh Favorites'}
                </h3>
                {report.topSong && (
                  <p className="text-sm text-blue-100/75">
                    {report.topSong.artist} · {report.topSong.plays} replays
                  </p>
                )}
              </div>
              {report.topSong && (
                <button
                  type="button"
                  onClick={handlePlayTopSong}
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-sm font-bold transition-colors mx-auto"
                >
                  <Play className="w-4 h-4 fill-slate-950" />
                  <span>Play Anthem</span>
                </button>
              )}
            </div>
          )}

          {slideIndex === 3 && (
            <div className="space-y-5">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-amber-300" />
                <h3 className="text-lg font-bold text-white">Your Heavy Rotation</h3>
              </div>

              <div className="space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-100/55">
                  Top Artists
                </p>
                {report.topArtists.map((artist, idx) => (
                  <div
                    key={artist.name}
                    className="flex items-center justify-between gap-3 rounded-xl bg-white/8 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-bold text-blue-200 w-4 tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="text-sm font-semibold text-white truncate">{artist.name}</span>
                    </div>
                    <span className="text-xs text-blue-100/65 tabular-nums shrink-0">
                      {artist.plays} plays
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-100/55">
                  Top Tracks
                </p>
                {report.topSongs.slice(0, 3).map((song, idx) => (
                  <div
                    key={song.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3.5 py-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-bold text-cyan-200 w-4 tabular-nums">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{song.title}</p>
                        <p className="text-[11px] text-blue-100/55 truncate">{song.artist}</p>
                      </div>
                    </div>
                    <Music2 className="w-3.5 h-3.5 text-blue-200/60 shrink-0" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {slideIndex === 4 && (
            <div className="space-y-6 text-center">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-cyan-400/15 border border-cyan-300/30 text-xs font-semibold text-cyan-200 mx-auto">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Listening Persona</span>
              </div>
              <div className="space-y-2">
                <h2 className="text-3xl font-extrabold text-white">{report.personaTitle}</h2>
                <p className="text-sm text-blue-100/80 leading-relaxed">{report.personaSubtitle}</p>
              </div>
              <div className="rounded-2xl bg-white/8 border border-white/10 p-4 space-y-2 text-left">
                <p className="text-xs uppercase tracking-wider text-blue-100/55 font-semibold">
                  Peak Listening Window
                </p>
                <p className="text-sm font-semibold text-white">{report.peakTimeLabel}</p>
                {report.topGenres.length > 0 && (
                  <p className="text-xs text-blue-100/70 pt-1">
                    Vibes: {report.topGenres.map((g) => g.name).join(' · ')}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleCopySummary()}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Wrapped Summary</span>
              </button>
            </div>
          )}
        </div>

        {/* Bottom Navigation Controls */}
        <div className="px-5 py-4 border-t border-white/10 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={prevSlide}
            disabled={slideIndex === 0}
            className="min-h-[42px] px-3.5 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-semibold text-white disabled:opacity-30 inline-flex items-center gap-1 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <span className="text-xs text-blue-100/60 tabular-nums">
            {slideIndex + 1} / {SLIDE_COUNT}
          </span>

          <button
            type="button"
            onClick={nextSlide}
            className="min-h-[42px] px-4 rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs font-bold inline-flex items-center gap-1 transition-colors"
          >
            <span>{slideIndex === SLIDE_COUNT - 1 ? 'Done' : 'Next'}</span>
            {slideIndex < SLIDE_COUNT - 1 && <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};
