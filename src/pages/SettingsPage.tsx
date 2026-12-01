import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Cloud,
  Download,
  Flame,
  Gauge,
  LayoutPanelLeft,
  Library,
  LogIn,
  LogOut,
  PanelBottom,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Upload,
  Wifi,
} from 'lucide-react';
import { useLayout, NavMode } from '@/context/LayoutContext';
import { useAuthSync } from '@/context/AuthSyncContext';
import { useFavorites, usePlaylists } from '@/hooks/useStorage';
import { PWAInstallButton } from '@/components/PWAInstallButton';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { WrappedModal } from '@/components/WrappedModal';
import { ImportExportModal } from '@/components/ImportExportModal';
import { TasteProfile, TopTrackEntry, WrappedReport } from '@/types';
import { getTasteProfile } from '@/utils/personalization';
import {
  getAllHistoricalWrappedReports,
  getTopTenTracks,
  TOP_TEN_PLAYLIST_ID,
} from '@/utils/wrappedStats';
import { SectionBackdrop } from '@/components/SectionBackdrop';

type Quality = 'auto' | 'small' | 'medium' | 'large' | 'hd720';

const QUALITY_OPTIONS: Array<{ value: Quality; label: string; note: string }> = [
  { value: 'auto', label: 'Auto', note: 'Adaptive quality' },
  { value: 'small', label: '144p', note: 'Lowest data' },
  { value: 'medium', label: '360p', note: 'Balanced' },
  { value: 'large', label: '480p', note: 'Standard' },
  { value: 'hd720', label: '720p', note: 'High clarity' },
];

const NAV_OPTIONS: Array<{
  mode: NavMode;
  title: string;
  description: string;
  icon: typeof PanelBottom;
}> = [
  {
    mode: 'bar',
    title: 'Bottom & Top Bar',
    description: 'Bottom tab bar on mobile, top bar on desktop.',
    icon: PanelBottom,
  },
  {
    mode: 'sidebar',
    title: 'Left Vertical Sidebar',
    description: 'Persistent vertical rail on the left edge.',
    icon: LayoutPanelLeft,
  },
];

export const SettingsPage: React.FC = () => {
  const { navMode, setNavMode } = useLayout();
  const { user, syncStatus, lastSyncedAt, signInWithGoogle, signOutUser, syncNow, pullFromCloud } =
    useAuthSync();
  const { playlists } = usePlaylists();
  const { favorites } = useFavorites();
  const { isInstalled } = usePWAInstall();

  const [quality, setQuality] = useState<Quality>(() => {
    try {
      return (localStorage.getItem('player.videoQuality') as Quality | null) || 'auto';
    } catch {
      return 'auto';
    }
  });
  const [dataSaver, setDataSaver] = useState(() => {
    try {
      return localStorage.getItem('player.dataSaver') === 'true';
    } catch {
      return false;
    }
  });
  const [stageModeLabel, setStageModeLabel] = useState<string>(() => {
    try {
      return localStorage.getItem('player.stageHardwareMode') || 'cover';
    } catch {
      return 'cover';
    }
  });
  const [topTen, setTopTen] = useState<TopTrackEntry[]>(() => getTopTenTracks());
  const [tasteProfile, setTasteProfile] = useState<TasteProfile>(() => getTasteProfile());
  const [savedToast, setSavedToast] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [importExportTab, setImportExportTab] = useState<'import' | 'export' | null>(null);
  const [activeWrapped, setActiveWrapped] = useState<WrappedReport | null>(null);
  const [{ unlockedReports, activePreviewReport }, setWrappedState] = useState(() =>
    getAllHistoricalWrappedReports()
  );

  useEffect(() => {
    const syncLocalSettings = () => {
      try {
        setQuality((localStorage.getItem('player.videoQuality') as Quality | null) || 'auto');
        setDataSaver(localStorage.getItem('player.dataSaver') === 'true');
        setStageModeLabel(localStorage.getItem('player.stageHardwareMode') || 'cover');
      } catch {
        // ignore
      }
    };
    const refreshReports = () => setWrappedState(getAllHistoricalWrappedReports());
    const refreshTopTen = () => setTopTen(getTopTenTracks());
    const refreshTaste = () => setTasteProfile(getTasteProfile());

    window.addEventListener('7k-library-synced', refreshReports);
    window.addEventListener('7k-library-synced', refreshTopTen);
    window.addEventListener('7k-top-ten-updated', refreshTopTen);
    window.addEventListener('7k-taste-updated', refreshTaste);
    window.addEventListener('7k-settings-updated', syncLocalSettings);

    return () => {
      window.removeEventListener('7k-library-synced', refreshReports);
      window.removeEventListener('7k-library-synced', refreshTopTen);
      window.removeEventListener('7k-top-ten-updated', refreshTopTen);
      window.removeEventListener('7k-taste-updated', refreshTaste);
      window.removeEventListener('7k-settings-updated', syncLocalSettings);
    };
  }, []);

  const flashSaved = () => {
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1500);
  };

  const handleQualityChange = (next: Quality) => {
    setQuality(next);
    try {
      localStorage.setItem('player.videoQuality', next);
      localStorage.setItem('7k-prefs-updated-at', String(Date.now()));
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event('7k-settings-updated'));
    window.dispatchEvent(new CustomEvent('7k-sync-dirty'));
    flashSaved();
  };

  const handleDataSaverToggle = (checked: boolean) => {
    setDataSaver(checked);
    try {
      localStorage.setItem('player.dataSaver', checked ? 'true' : 'false');
      localStorage.setItem('7k-prefs-updated-at', String(Date.now()));
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event('7k-settings-updated'));
    window.dispatchEvent(new CustomEvent('7k-sync-dirty'));
    flashSaved();
  };

  const syncSubtitle = user
    ? syncStatus === 'syncing'
      ? 'Syncing account, preferences & rankings…'
      : syncStatus === 'error'
        ? 'Cloud sync paused — local library is safe'
        : lastSyncedAt
          ? `Synced at ${new Date(lastSyncedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}`
          : 'Synced cleanly'
    : 'Sign in with Google to sync your profile, preferences, Top 10 rankings, playlists, and likes across web and Android.';

  const totalPlaysTracked = topTen.reduce((acc, item) => acc + (item.plays || 0), 0);
  const formattedStageName = stageModeLabel.charAt(0).toUpperCase() + stageModeLabel.slice(1);
  const formattedQualityLabel =
    QUALITY_OPTIONS.find((opt) => opt.value === quality)?.label || 'Auto';

  return (
    <div className="app-page px-4 sm:px-6 pt-5 md:pt-7">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Settings</h1>
          {savedToast && <span className="text-xs font-medium text-emerald-300">Saved</span>}
        </div>

        {/* Google Account & Unified Cloud Sync */}
        <section className="relative overflow-hidden glass-surface rounded-3xl p-5 space-y-4">
          <SectionBackdrop
            art="denimStars"
            imageOpacityClass="opacity-[0.22]"
            scrimClassName="bg-gradient-to-r from-[#050b1b]/95 via-[#07122c]/82 to-[#07122d]/86"
          />
          <div className="relative z-[1] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 text-blue-200" />
              <h2 className="text-sm font-semibold text-white">Account &amp; Cloud Sync</h2>
            </div>
            <span
              className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg ${
                user
                  ? 'bg-emerald-400/15 text-emerald-200 border border-emerald-300/25'
                  : 'bg-white/8 text-blue-100/80'
              }`}
            >
              {user ? 'Google Connected' : 'Local Only'}
            </span>
          </div>

          <div className="relative z-[1] space-y-3.5">
            {user ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-blue-200/15 bg-white/5 p-3.5 sm:p-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Account'}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-full object-cover shrink-0 border border-white/20"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-blue-400/20 flex items-center justify-center text-base font-bold text-white shrink-0">
                        {(user.displayName || user.email || 'U')[0].toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {user.displayName || 'Google Listener'}
                      </p>
                      {user.email && (
                        <p className="text-xs text-blue-100/75 truncate">{user.email}</p>
                      )}
                      <p className="text-[11px] text-blue-100/60 truncate mt-0.5">{syncSubtitle}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void syncNow()}
                      disabled={syncStatus === 'syncing'}
                      className="min-h-[40px] px-3.5 rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                      />
                      <span>Sync Now</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void pullFromCloud()}
                      disabled={syncStatus === 'syncing'}
                      className="min-h-[40px] px-3.5 rounded-xl bg-white/8 hover:bg-white/15 border border-blue-200/15 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Pull Cloud</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void signOutUser()}
                      className="min-h-[40px] px-3.5 rounded-xl text-xs font-medium text-rose-200/85 hover:bg-rose-500/15 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>

                {/* Unified Cloud Data Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Link
                    to={`/playlists/${TOP_TEN_PLAYLIST_ID}`}
                    className="rounded-xl border border-emerald-300/20 bg-white/[0.04] hover:bg-white/[0.08] px-3.5 py-2.5 flex items-start gap-2.5 transition-colors min-w-0"
                  >
                    <Flame className="w-4 h-4 text-emerald-300 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">Top 10 Playlist Rank</p>
                      <p className="text-[11px] text-blue-100/70 truncate tabular-nums mt-0.5">
                        {topTen.length > 0
                          ? `#1 ${topTen[0].video.title} (${totalPlaysTracked} plays tracked)`
                          : 'No ranked plays yet'}
                      </p>
                    </div>
                  </Link>

                  <div className="rounded-xl border border-blue-200/12 bg-white/[0.04] px-3.5 py-2.5 flex items-start gap-2.5 min-w-0">
                    <SlidersHorizontal className="w-4 h-4 text-blue-200 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">Synced Preferences</p>
                      <p className="text-[11px] text-blue-100/70 truncate mt-0.5">
                        {formattedStageName} player · {navMode === 'sidebar' ? 'Sidebar' : 'Bar'} · {formattedQualityLabel}
                        {dataSaver ? ' · Data Saver' : ''}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-blue-200/12 bg-white/[0.04] px-3.5 py-2.5 flex items-start gap-2.5 min-w-0">
                    <Library className="w-4 h-4 text-blue-200 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">Library &amp; Likes</p>
                      <p className="text-[11px] text-blue-100/70 truncate tabular-nums mt-0.5">
                        {playlists.length} playlists · {favorites.length} favorites
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-blue-200/12 bg-white/[0.04] px-3.5 py-2.5 flex items-start gap-2.5 min-w-0">
                    <Sparkles className="w-4 h-4 text-cyan-300 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">Taste Profile</p>
                      <p className="text-[11px] text-blue-100/70 truncate tabular-nums mt-0.5">
                        {tasteProfile.selectedGenres.length} genres · {tasteProfile.seedArtists.length} artists
                      </p>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-3 rounded-2xl border border-blue-200/15 bg-white/5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1 max-w-md">
                    <p className="text-sm font-semibold text-white">Sign in to unify your library</p>
                    <p className="text-xs text-blue-100/75 leading-relaxed">{syncSubtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    className="min-h-[46px] px-5 rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Sign in with Google</span>
                  </button>
                </div>

                <div className="pt-2 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-blue-100/70">
                  <span>Account Info</span>
                  <span>Player Preferences</span>
                  <span>Top 10 Play Ranks</span>
                  <span>Playlists &amp; Taste</span>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Import & Export Playlists & Taste */}
        <section className="glass-surface rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowUpDown className="w-4 h-4 text-blue-200" />
              <h2 className="text-sm font-semibold text-white">Playlists &amp; Taste Import / Export</h2>
            </div>
            <span className="text-[11px] font-medium text-blue-100/65">
              Spotify · YouTube · Apple Music · CSV
            </span>
          </div>

          <p className="text-xs text-blue-100/70 leading-relaxed">
            Bring in playlists or liked tracks from Spotify, YouTube Music, Apple Music, or CSV/JSON backups and feed them straight into your personal Home Taste Profile—or export your playlists and library anytime.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setImportExportTab('import')}
              className="min-h-[42px] px-4 rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>Import from Spotify / YouTube / File</span>
            </button>
            <button
              type="button"
              onClick={() => setImportExportTab('export')}
              className="min-h-[42px] px-4 rounded-xl border border-blue-200/20 bg-white/8 hover:bg-white/15 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4 text-blue-200" />
              <span>Export Playlists &amp; Backup</span>
            </button>
          </div>
        </section>

        {/* Navigation Layout Switcher */}
        <section className="glass-surface rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Navigation Layout</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {NAV_OPTIONS.map((option) => {
              const active = navMode === option.mode;
              return (
                <button
                  key={option.mode}
                  type="button"
                  onClick={() => {
                    setNavMode(option.mode);
                    flashSaved();
                  }}
                  className={`text-left rounded-xl border p-4 transition-colors flex items-start gap-3 min-h-[76px] ${
                    active
                      ? 'border-blue-300/70 bg-blue-400/15'
                      : 'border-blue-200/12 bg-white/5 hover:bg-white/10'
                  }`}
                >
                  <option.icon
                    className={`w-5 h-5 mt-0.5 shrink-0 ${
                      active ? 'text-blue-200' : 'text-blue-100/60'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">{option.title}</p>
                    <p className="text-xs text-blue-100/65 mt-0.5">{option.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Playback Quality & Data Saver */}
        <section className="glass-surface rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-blue-200" />
            <h2 className="text-sm font-semibold text-white">Stream Quality & Low-Network Mode</h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {QUALITY_OPTIONS.map((option) => {
              const active = quality === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => handleQualityChange(option.value)}
                  className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-blue-300/70 bg-blue-400/15 text-white'
                      : 'border-blue-200/12 bg-white/5 text-blue-100/75 hover:bg-white/10'
                  }`}
                >
                  <div className="text-xs font-semibold">{option.label}</div>
                  <div className="text-[11px] text-blue-100/55 mt-0.5">{option.note}</div>
                </button>
              );
            })}
          </div>

          <label className="flex items-center justify-between gap-4 rounded-xl border border-blue-200/12 bg-white/5 px-4 py-3 cursor-pointer">
            <div className="flex items-center gap-3 min-w-0">
              <Wifi className="w-4 h-4 text-blue-200 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">Data Saver</p>
                <p className="text-xs text-blue-100/60">
                  Lightweight thumbnails, smaller feed batches, and 144p stream mode on slow networks
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={dataSaver}
              onChange={(e) => handleDataSaverToggle(e.target.checked)}
              className="w-4 h-4 accent-blue-300 shrink-0"
            />
          </label>
        </section>

        {/* Listening Wrapped Schedule & Unlocked Stories */}
        <section className="relative overflow-hidden glass-surface rounded-3xl p-5 space-y-3">
          <SectionBackdrop
            art="cobaltHalftone"
            imageOpacityClass="opacity-[0.22]"
            scrimClassName="bg-gradient-to-r from-[#071026]/95 via-[#0b132b]/84 to-[#08132d]/76"
          />
          <div className="relative z-[1] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-300" />
              <h2 className="text-sm font-semibold text-white">Monthly & Yearly Wrapped</h2>
            </div>
            {activePreviewReport && unlockedReports.length === 0 && (
              <button
                type="button"
                onClick={() => setActiveWrapped(activePreviewReport)}
                className="text-xs font-medium text-blue-200 hover:text-white underline underline-offset-2 transition-colors"
              >
                Preview Current
              </button>
            )}
          </div>

          <div className="relative z-[1]">
          {unlockedReports.length > 0 ? (
            <div className="space-y-2">
              {unlockedReports.map((rep) => (
                <button
                  key={rep.periodKey}
                  type="button"
                  onClick={() => setActiveWrapped(rep)}
                  className="w-full rounded-xl border border-blue-200/15 bg-white/5 hover:bg-white/10 px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{rep.periodLabel}</p>
                    <p className="text-xs text-blue-100/60">
                      {rep.totalMinutes} min · {rep.topArtist?.name || 'Music Mix'}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-cyan-200">Play Story</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-blue-100/65 leading-relaxed">
              Your listening minutes, top artists, and anthems are tracked quietly on-device. Animated
              Wrapped stories unlock automatically at month-end and year-end.
            </p>
          )}
          </div>
        </section>

        {/* App, Downloads & Legal */}
        <section className="glass-surface rounded-2xl divide-y divide-blue-200/10 overflow-hidden">
          <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">Install Web App</p>
              <p className="text-xs text-blue-100/60 mt-0.5">
                {isInstalled
                  ? 'Running in standalone PWA mode'
                  : 'Add 7K Music to your device home screen'}
              </p>
            </div>
            {!isInstalled && <PWAInstallButton />}
          </div>

          <Link
            to="/downloads"
            className="p-4 sm:p-5 flex items-center justify-between gap-4 hover:bg-white/5 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Smartphone className="w-4 h-4 text-blue-200 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">Android APK Downloads</p>
                <p className="text-xs text-blue-100/60 mt-0.5">Architecture builds for Android devices</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-blue-100/60 shrink-0" />
          </Link>

          <div className="p-4 sm:p-5">
            <button
              type="button"
              onClick={() => setShowInfo((prev) => !prev)}
              className="w-full flex items-center justify-between gap-4 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <ShieldCheck className="w-4 h-4 text-blue-200 shrink-0" />
                <span className="text-sm font-semibold text-white">About & Legal Notice</span>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-blue-100/60 transition-transform ${
                  showInfo ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showInfo && (
              <p className="mt-3 text-xs text-blue-100/70 leading-relaxed">
                7K Music streams tracks through the official YouTube IFrame Player API without
                downloading, storing, or modifying copyrighted media. All content remains on
                YouTube&apos;s servers under YouTube&apos;s Terms of Service.
              </p>
            )}
          </div>
        </section>
      </div>

      <WrappedModal report={activeWrapped} onClose={() => setActiveWrapped(null)} />
      <ImportExportModal
        isOpen={importExportTab !== null}
        initialTab={importExportTab ?? 'import'}
        onClose={() => setImportExportTab(null)}
      />
    </div>
  );
};
