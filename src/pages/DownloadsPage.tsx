import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  BatteryCharging,
  CheckCircle2,
  Disc3,
  Download,
  FolderArchive,
  Github,
  Headphones,
  Lock,
  Pause,
  Radio,
  RefreshCw,
  SkipBack,
  SkipForward,
  Smartphone,
  Terminal,
} from 'lucide-react';
import { SectionBackdrop } from '@/components/SectionBackdrop';
import { usePlayer } from '@/context/PlayerContext';

const WRAPPER_DOWNLOAD_URL = '/api/android-wrapper';
const GITHUB_REPO_STORAGE_KEY = '7kmusic.androidGithubRepo';

interface ApkStatusResponse {
  available: boolean;
  source: 'hosted' | 'github-release' | null;
  downloadUrl: string | null;
  fileName?: string;
  version?: string;
  sizeBytes?: number;
  builtAt?: string | null;
  repo?: string | null;
}

const NATIVE_FEATURES = [
  {
    icon: Disc3,
    title: 'Vinyl Lockscreen Artwork',
    description:
      'Renders a 512x512 grooved vinyl record disc around the active track cover and tints the lockscreen player using the song’s cover palette.',
  },
  {
    icon: Radio,
    title: 'Foreground Audio Focus',
    description:
      'Dedicated MediaPlaybackService acquires AudioFocusRequest (AUDIOFOCUS_GAIN) so Android prioritizes playback over other apps.',
  },
  {
    icon: Lock,
    title: 'Screen-Off & Background Play',
    description:
      'BackgroundAwareWebView and PARTIAL_WAKE_LOCK keep the media clock active when you lock your screen or switch apps.',
  },
  {
    icon: Headphones,
    title: 'Hardware & Headset Controls',
    description:
      'MediaSessionCompat powers Bluetooth/lockscreen Play, Pause, Next, Previous, Seek, and auto-pauses when headphones unplug.',
  },
];

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export const DownloadsPage: React.FC = () => {
  const { currentVideo } = usePlayer();
  const [apkStatus, setApkStatus] = useState<ApkStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [widgetStyle, setWidgetStyle] = useState<'card' | 'circle' | 'minibar'>('card');
  const [repoInput, setRepoInput] = useState(() => {
    try {
      return localStorage.getItem(GITHUB_REPO_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const fetchApkStatus = useCallback(async (repoSlug: string) => {
    setLoadingStatus(true);
    try {
      const clean = repoSlug.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
      const url = clean
        ? `/api/android-apk-status?repo=${encodeURIComponent(clean)}`
        : '/api/android-apk-status';
      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as ApkStatusResponse;
        setApkStatus(data);
      }
    } catch {
      setApkStatus({ available: false, source: null, downloadUrl: null });
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void fetchApkStatus(repoInput);
  }, [fetchApkStatus, repoInput]);

  const handleSaveRepo = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = repoInput
      .trim()
      .replace(/^https?:\/\/github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/^\/+|\/+$/g, '');
    setRepoInput(cleaned);
    try {
      if (cleaned) {
        localStorage.setItem(GITHUB_REPO_STORAGE_KEY, cleaned);
      } else {
        localStorage.removeItem(GITHUB_REPO_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
    void fetchApkStatus(cleaned);
  };

  const previewTitle = currentVideo?.title || 'After Hours (Vinyl Edition)';
  const previewArtist = currentVideo?.channelTitle || '7K Music · Vinyl Lockscreen';
  const previewCover = currentVideo
    ? `/api/youtube?action=cover&id=${encodeURIComponent(currentVideo.id)}`
    : '/pwa-512x512.png';

  return (
    <div className="app-page px-4 sm:px-6 pt-5 md:pt-7 pb-12">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              to="/settings"
              aria-label="Back to Settings"
              className="min-h-[40px] min-w-[40px] rounded-xl glass-surface inline-flex items-center justify-center text-blue-100 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Android App &amp; APK
              </h1>
              <p className="text-xs sm:text-sm text-blue-100/70">
                Midnight-cobalt native shell with foreground audio focus &amp; lockscreen vinyl player
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void fetchApkStatus(repoInput)}
            disabled={loadingStatus}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-surface text-xs font-medium text-blue-100/85 hover:text-white transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
            <span>Check APK Build</span>
          </button>
        </div>

        {/* Direct Installable APK Banner (when built by GitHub Action & committed or released) */}
        <section className="relative overflow-hidden glass-surface rounded-3xl p-5 sm:p-6 border border-blue-200/20 space-y-5">
          <SectionBackdrop
            art="cobaltHalftone"
            priority
            imageOpacityClass="opacity-[0.3]"
            scrimClassName="bg-gradient-to-r from-[#050b1b]/95 via-[#07122c]/85 to-[#081533]/75"
          />

          <div className="relative z-[1] flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-xl">
              <div className="flex items-center gap-2 text-white font-semibold text-base">
                {apkStatus?.available ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                ) : (
                  <Smartphone className="w-4 h-4 text-blue-200" />
                )}
                <span>
                  {apkStatus?.available
                    ? `Installable APK Ready (${apkStatus.version || 'v2.1.0'})`
                    : '7K Music Native Android Wrapper (Kotlin · Android 7.0+)'}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-blue-100/75 leading-relaxed">
                {apkStatus?.available
                  ? `Signed Android APK built via GitHub Actions${apkStatus.sizeBytes ? ` · ${formatBytes(apkStatus.sizeBytes)}` : ''}. Tap to download and install directly on your Android phone.`
                  : 'Download the wrapper bundle below and push to GitHub — the included GitHub Action compiles, signs, and commits the installable .apk straight back into this website automatically.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {apkStatus?.available && apkStatus.downloadUrl && (
                <a
                  href={apkStatus.downloadUrl}
                  download={apkStatus.fileName || '7k-music-android.apk'}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>Install 7K Music APK</span>
                </a>
              )}

              <a
                href={WRAPPER_DOWNLOAD_URL}
                download="7k-music-android-wrapper.zip"
                className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                  apkStatus?.available
                    ? 'border border-blue-200/25 bg-white/10 hover:bg-white/15 text-white'
                    : 'bg-blue-100 hover:bg-white text-slate-950'
                }`}
              >
                <FolderArchive className="w-4 h-4" />
                <span>Download Wrapper + Auto-Builder (.zip)</span>
              </a>
            </div>
          </div>

          {/* Link GitHub Repo for instant Release APK detection */}
          <form
            onSubmit={handleSaveRepo}
            className="relative z-[1] flex flex-wrap items-center gap-2 pt-3 border-t border-white/10"
          >
            <Github className="w-4 h-4 text-blue-200 shrink-0" />
            <input
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="Optional: username/7k-music-repo (links your GitHub Release APK here)"
              className="flex-1 min-w-[220px] min-h-[40px] rounded-xl bg-black/35 border border-blue-200/20 px-3 text-xs text-white placeholder:text-blue-100/45 focus:outline-none focus:border-blue-300/60"
            />
            <button
              type="submit"
              className="min-h-[40px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-blue-200/20 text-xs font-medium text-white transition-colors"
            >
              Link Repo
            </button>
          </form>
        </section>

        {/* Native Home Screen Widget Styles & Lockscreen Vinyl Preview */}
        <section className="glass-surface rounded-3xl p-5 sm:p-6 border border-blue-200/15 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-200">
              <BatteryCharging className="w-4 h-4" />
              <span>3 Home Screen Widget Styles</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white">
              Choose Vinyl Card, Circle Vinyl Disc, or Mini Bar
            </h2>
            <p className="text-xs sm:text-sm text-blue-100/75 leading-relaxed">
              Long-press your Android home screen &rarr; <strong className="text-white">Widgets &rarr; 7K Music</strong> and pick from three styles synced live with background playback (connected directly to <strong className="text-white">7kmusic.vercel.app</strong>).
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              {(
                [
                  { id: 'card', label: 'Card (4×2)' },
                  { id: 'circle', label: 'Circle Vinyl (2×2)' },
                  { id: 'minibar', label: 'Mini Bar (4×1)' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setWidgetStyle(tab.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium transition-colors border ${
                    widgetStyle === tab.id
                      ? 'bg-blue-100 text-slate-950 border-blue-100'
                      : 'bg-white/5 text-blue-100/80 border-blue-200/15 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-center">
            {widgetStyle === 'card' && (
              <div className="w-full rounded-2xl bg-gradient-to-br from-[#10214a] via-[#081127] to-[#040712] border border-blue-200/25 p-4 shadow-2xl space-y-3">
                <div className="flex items-center justify-between text-[10px] tracking-wider uppercase text-blue-200/80 font-semibold">
                  <span>7K MUSIC · SPINNING</span>
                  <span>4×2 Vinyl Card</span>
                </div>

                <div className="flex items-center gap-3.5">
                  <div className="relative w-[78px] h-[78px] shrink-0 flex items-center justify-center">
                    <div className="w-[70px] h-[70px] rounded-full bg-gradient-to-br from-zinc-800 via-zinc-950 to-black border border-white/20 flex items-center justify-center shadow-lg animate-[spin_6s_linear_infinite]">
                      <div className="w-10 h-10 rounded-full overflow-hidden border border-white/45 relative">
                        <img
                          src={previewCover}
                          alt={previewTitle}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="absolute w-2.5 h-2.5 rounded-full bg-blue-100 flex items-center justify-center">
                        <div className="w-1 h-1 rounded-full bg-slate-950" />
                      </div>
                    </div>
                    <div className="pointer-events-none absolute -top-0.5 right-0 flex flex-col items-end">
                      <div className="w-3 h-3 rounded-full bg-amber-300 border border-slate-950 shadow" />
                      <div className="w-0.5 h-8 bg-amber-200/90 origin-top rotate-[22deg] -mt-1 mr-1 rounded-full" />
                    </div>
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div>
                      <p className="text-sm font-semibold text-white truncate">{previewTitle}</p>
                      <p className="text-xs text-blue-100/75 truncate">{previewArtist}</p>
                    </div>
                    <div className="h-1 rounded-full bg-white/15 overflow-hidden">
                      <div className="w-2/5 h-full rounded-full bg-blue-200" />
                    </div>
                    <div className="flex items-center gap-3 pt-1 text-blue-100">
                      <SkipBack className="w-4 h-4 opacity-85" />
                      <div className="w-8 h-8 rounded-full bg-blue-100 text-slate-950 flex items-center justify-center">
                        <Pause className="w-4 h-4" />
                      </div>
                      <SkipForward className="w-4 h-4 opacity-85" />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {widgetStyle === 'circle' && (
              <div className="relative w-40 h-40 flex items-center justify-center">
                <div className="absolute inset-0 rounded-full bg-blue-500/20 blur-xl" />
                <div className="relative w-32 h-32 rounded-full bg-gradient-to-br from-zinc-800 via-zinc-950 to-black border border-white/25 flex items-center justify-center shadow-2xl animate-[spin_6s_linear_infinite]">
                  <div className="w-[74px] h-[74px] rounded-full overflow-hidden border border-white/45 relative">
                    <img
                      src={previewCover}
                      alt={previewTitle}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
                <div className="absolute w-9 h-9 rounded-full bg-blue-100 text-slate-950 flex items-center justify-center shadow-lg">
                  <Pause className="w-4 h-4" />
                </div>
                <div className="pointer-events-none absolute top-2 right-3 flex flex-col items-end">
                  <div className="w-3.5 h-3.5 rounded-full bg-amber-300 border border-slate-950 shadow" />
                  <div className="w-0.5 h-10 bg-amber-200/90 origin-top rotate-[22deg] -mt-1 mr-1 rounded-full" />
                </div>
                <div className="absolute bottom-1 px-2.5 py-0.5 rounded-full bg-[#050a18]/90 border border-blue-200/25 max-w-[136px]">
                  <p className="text-[10px] font-semibold text-white truncate">{previewTitle}</p>
                </div>
              </div>
            )}

            {widgetStyle === 'minibar' && (
              <div className="w-full rounded-full bg-gradient-to-r from-[#13295d] via-[#09132b] to-[#040712] border border-blue-200/25 px-3.5 py-2.5 shadow-2xl flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-gradient-to-br from-zinc-800 via-zinc-950 to-black border border-white/20 flex items-center justify-center shrink-0 animate-[spin_6s_linear_infinite]">
                  <div className="w-6 h-6 rounded-full overflow-hidden border border-white/40">
                    <img
                      src={previewCover}
                      alt={previewTitle}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white truncate">{previewTitle}</p>
                  <p className="text-[11px] text-blue-100/75 truncate">{previewArtist}</p>
                </div>
                <div className="flex items-center gap-1.5 text-blue-100 shrink-0">
                  <SkipBack className="w-3.5 h-3.5 opacity-85" />
                  <div className="w-8 h-8 rounded-full bg-blue-100 text-slate-950 flex items-center justify-center">
                    <Pause className="w-3.5 h-3.5" />
                  </div>
                  <SkipForward className="w-3.5 h-3.5 opacity-85" />
                </div>
              </div>
            )}
          </div>
        </section>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {NATIVE_FEATURES.map(({ icon: Icon, title, description }) => (
            <div key={title} className="glass-surface rounded-2xl p-4 sm:p-5 space-y-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-300/15 border border-blue-200/20 flex items-center justify-center text-blue-200 shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-semibold text-white">{title}</h3>
              </div>
              <p className="text-xs text-blue-100/72 leading-relaxed">{description}</p>
            </div>
          ))}
        </div>

        {/* Automated GitHub Actions + 1-Command Setup */}
        <section className="glass-surface rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-white font-semibold text-sm">
            <Terminal className="w-4 h-4 text-blue-200" />
            <span>How GitHub Actions Builds &amp; Adds the APK Automatically</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-blue-200/15 bg-black/20 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Github className="w-4 h-4 text-blue-200" />
                <span>1-Command Push Script Included</span>
              </div>
              <p className="text-xs text-blue-100/72 leading-relaxed">
                After downloading the project or wrapper zip, run this once to push to your GitHub repo and trigger the signed APK build:
              </p>
              <pre className="rounded-xl bg-black/45 border border-white/10 p-2.5 text-[11px] text-blue-100 overflow-x-auto">
                bash scripts/push-and-build-apk.sh https://github.com/YOUR_NAME/7k-music.git
              </pre>
            </div>

            <div className="rounded-2xl border border-blue-200/15 bg-black/20 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                <span>What the Workflow Outputs</span>
              </div>
              <ol className="text-xs text-blue-100/75 space-y-1.5 list-decimal list-inside leading-relaxed">
                <li>Builds and signs <code className="text-blue-100">7k-music-android.apk</code> (directly installable on any phone).</li>
                <li>Commits the APK straight to <code className="text-blue-100">public/apk/7k-music-android.apk</code> on your repo so the site serves it directly.</li>
                <li>Also publishes a GitHub Release so linking <code className="text-blue-100">username/repo</code> above turns on 1-click install immediately.</li>
              </ol>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
