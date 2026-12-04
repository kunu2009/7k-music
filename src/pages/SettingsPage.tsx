import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Cloud,
  Download,
  Gauge,
  LayoutPanelLeft,
  LogIn,
  LogOut,
  PanelBottom,
  RefreshCw,
  ShieldCheck,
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
import { WrappedReport } from '@/types';
import { getAllHistoricalWrappedReports, TOP_TEN_PLAYLIST_ID } from '@/utils/wrappedStats';
import { triggerHaptic } from '@/utils/feedback';

type Quality = 'auto' | 'small' | 'medium' | 'large' | 'hd720';

const QUALITY_OPTIONS: Array<{ value: Quality; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'small', label: '144p' },
  { value: 'medium', label: '360p' },
  { value: 'large', label: '480p' },
  { value: 'hd720', label: '720p' },
];

const NAV_OPTIONS: Array<{
  mode: NavMode;
  title: string;
  icon: typeof PanelBottom;
}> = [
  { mode: 'bar', title: 'Dock & Bar', icon: PanelBottom },
  { mode: 'sidebar', title: 'Sidebar', icon: LayoutPanelLeft },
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
      } catch {
        // ignore
      }
    };
    const refreshReports = () => setWrappedState(getAllHistoricalWrappedReports());

    window.addEventListener('7k-library-synced', refreshReports);
    window.addEventListener('7k-settings-updated', syncLocalSettings);

    return () => {
      window.removeEventListener('7k-library-synced', refreshReports);
      window.removeEventListener('7k-settings-updated', syncLocalSettings);
    };
  }, []);

  const flashSaved = () => {
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1500);
  };

  const handleQualityChange = (next: Quality) => {
    triggerHaptic('light');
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
    triggerHaptic('light');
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
      ? 'Syncing…'
      : syncStatus === 'error'
        ? 'Cloud paused · local safe'
        : lastSyncedAt
          ? `Synced ${new Date(lastSyncedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}`
          : 'Synced'
    : 'Sync library, playlists & settings';

  return (
    <div className="app-page px-4 sm:px-6 pt-4 md:pt-7">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Settings
          </h1>
          {savedToast && (
            <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>
              Saved
            </span>
          )}
        </div>

        {/* Account & Cloud Sync */}
        <section className="rounded-2xl bg-white/[0.05] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4" style={{ color: 'var(--theme-primary)' }} />
              <h2 className="font-display text-sm font-bold text-white">Account & Sync</h2>
            </div>
            <span className="text-xs text-white/55 tabular-nums">
              {user ? `${playlists.length} playlists · ${favorites.length} liked` : 'Local'}
            </span>
          </div>

          {user ? (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Account'}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <div
                      className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold shrink-0"
                      style={{
                        backgroundColor: 'rgba(var(--theme-primary-rgb), 0.2)',
                        color: 'var(--theme-primary)',
                      }}
                    >
                      {(user.displayName || user.email || 'U')[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">
                      {user.displayName || 'Listener'}
                    </p>
                    <p className="text-xs text-white/55 truncate">{syncSubtitle}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  aria-label="Sign out"
                  className="h-9 px-3 rounded-full hover:bg-rose-500/15 text-xs font-medium text-rose-300 inline-flex items-center gap-1.5 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  disabled={syncStatus === 'syncing'}
                  className="theme-primary-btn h-9 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-55"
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
                  className="h-9 px-4 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-xs font-medium text-white inline-flex items-center gap-1.5 disabled:opacity-55"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Pull Cloud</span>
                </button>
                <Link
                  to={`/playlists/${TOP_TEN_PLAYLIST_ID}`}
                  className="h-9 px-4 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-xs font-medium text-white/85 inline-flex items-center"
                >
                  Top 10 Chart
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-white/60">{syncSubtitle}</p>
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="theme-primary-btn h-10 px-4 rounded-full text-xs font-bold inline-flex items-center gap-2 shrink-0"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign in with Google</span>
              </button>
            </div>
          )}
        </section>

        {/* Playback & Layout */}
        <section className="rounded-2xl bg-white/[0.05] divide-y divide-white/[0.06] overflow-hidden">
          {/* Navigation Layout */}
          <div className="p-4 sm:p-5 space-y-3">
            <h2 className="font-display text-sm font-bold text-white">Navigation Layout</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {NAV_OPTIONS.map((option) => {
                const active = navMode === option.mode;
                return (
                  <button
                    key={option.mode}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setNavMode(option.mode);
                      flashSaved();
                    }}
                    className={`h-11 px-3.5 rounded-xl flex items-center justify-center gap-2 text-xs font-semibold transition-all ${
                      active
                        ? 'theme-chip-active'
                        : 'bg-white/[0.06] text-white/70 hover:text-white hover:bg-white/[0.12]'
                    }`}
                  >
                    <option.icon className="w-4 h-4 shrink-0" />
                    <span>{option.title}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Stream Quality */}
          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Gauge className="w-4 h-4" style={{ color: 'var(--theme-primary)' }} />
              <h2 className="font-display text-sm font-bold text-white">Stream Quality</h2>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {QUALITY_OPTIONS.map((option) => {
                const active = quality === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => handleQualityChange(option.value)}
                    className={`h-10 rounded-xl text-xs font-semibold transition-all ${
                      active
                        ? 'theme-chip-active'
                        : 'bg-white/[0.06] text-white/65 hover:text-white hover:bg-white/[0.12]'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Data Saver Pill Toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={dataSaver}
            onClick={() => handleDataSaverToggle(!dataSaver)}
            className="w-full p-4 sm:p-5 flex items-center justify-between gap-4 text-left hover:bg-white/[0.04] transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Wifi className="w-4 h-4 shrink-0" style={{ color: 'var(--theme-primary)' }} />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">Data Saver</p>
                <p className="text-xs text-white/55 truncate">
                  Light thumbnails & lower bandwidth
                </p>
              </div>
            </div>
            <span
              className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200"
              style={{
                backgroundColor: dataSaver ? 'var(--theme-primary)' : 'rgba(255,255,255,0.18)',
              }}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full transition-transform duration-200 ${
                  dataSaver ? 'translate-x-6 bg-[#070b14]' : 'translate-x-1 bg-white'
                }`}
              />
            </span>
          </button>
        </section>

        {/* Import / Export & Wrapped */}
        <section className="rounded-2xl bg-white/[0.05] divide-y divide-white/[0.06] overflow-hidden">
          <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ArrowUpDown className="w-4 h-4" style={{ color: 'var(--theme-primary)' }} />
              <div>
                <p className="font-display text-sm font-bold text-white">Playlists Backup</p>
                <p className="text-xs text-white/55">Spotify · YouTube · Apple Music · CSV</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setImportExportTab('import')}
                className="theme-primary-btn h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import</span>
              </button>
              <button
                type="button"
                onClick={() => setImportExportTab('export')}
                className="h-9 px-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-xs font-medium text-white inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--theme-primary)' }} />
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-white">Wrapped</p>
                <p className="text-xs text-white/55 truncate">
                  {unlockedReports.length > 0
                    ? `${unlockedReports.length} stories unlocked`
                    : 'Unlocks automatically at month-end'}
                </p>
              </div>
            </div>
            {(unlockedReports[0] || activePreviewReport) && (
              <button
                type="button"
                onClick={() => setActiveWrapped(unlockedReports[0] || activePreviewReport!)}
                className="h-9 px-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-xs font-semibold text-white shrink-0"
              >
                {unlockedReports.length > 0 ? 'Play Story' : 'Preview'}
              </button>
            )}
          </div>
        </section>

        {/* App, Android APK & Info */}
        <section className="rounded-2xl bg-white/[0.05] divide-y divide-white/[0.06] overflow-hidden">
          <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">Web App</p>
              <p className="text-xs text-white/55">
                {isInstalled ? 'Installed on device' : 'Add to home screen'}
              </p>
            </div>
            {!isInstalled && <PWAInstallButton />}
          </div>

          <Link
            to="/downloads"
            className="p-4 sm:p-5 flex items-center justify-between gap-4 hover:bg-white/[0.04] transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Smartphone className="w-4 h-4 shrink-0" style={{ color: 'var(--theme-primary)' }} />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">Android APK</p>
                <p className="text-xs text-white/55">Download mobile release</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/45 shrink-0" />
          </Link>

          <div className="p-4 sm:p-5">
            <button
              type="button"
              onClick={() => setShowInfo((prev) => !prev)}
              className="w-full flex items-center justify-between gap-4 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--theme-primary)' }} />
                <span className="text-sm font-semibold text-white">About</span>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-white/45 transition-transform ${
                  showInfo ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showInfo && (
              <p className="mt-3 text-xs text-white/55 leading-relaxed">
                7K Music streams audio via the official YouTube IFrame Player API without
                downloading or storing media files.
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
