import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Cpu, Download, HelpCircle, ShieldCheck, Smartphone } from 'lucide-react';
import {
  ANDROID_APK_OPTIONS,
  ANDROID_RELEASE_META,
  AndroidAbi,
  detectPreferredAndroidAbi,
} from '@/utils/androidDownloads';
import { SectionBackdrop } from '@/components/SectionBackdrop';

export const DownloadsPage: React.FC = () => {
  const [showHelp, setShowHelp] = useState(false);

  const recommendedAbi = useMemo<AndroidAbi>(() => {
    if (typeof navigator === 'undefined') {
      return 'arm64-v8a';
    }
    return detectPreferredAndroidAbi(navigator.userAgent || '');
  }, []);

  const recommendedApk = useMemo(
    () => ANDROID_APK_OPTIONS.find((option) => option.abi === recommendedAbi) || ANDROID_APK_OPTIONS[0],
    [recommendedAbi]
  );

  return (
    <div className="app-page px-4 sm:px-6 pt-5 md:pt-7">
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
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Android Downloads
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setShowHelp((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-surface text-xs font-medium text-blue-100/85 hover:text-white transition-colors"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>ABI Guide</span>
          </button>
        </div>

        <section className="relative overflow-hidden glass-surface rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 border border-blue-200/18">
          <SectionBackdrop
            art="cobaltHalftone"
            priority
            imageOpacityClass="opacity-[0.28]"
            scrimClassName="bg-gradient-to-r from-[#050b1b]/95 via-[#07122c]/82 to-[#07122d]/72"
          />
          <div className="relative z-[1] space-y-1">
            <div className="flex items-center gap-2 text-white font-semibold">
              <Smartphone className="w-4 h-4 text-blue-200" />
              <span>Recommended: {recommendedApk.label}</span>
            </div>
            <p className="text-xs text-blue-100/72 tabular-nums">
              {ANDROID_RELEASE_META.versionLabel} · {ANDROID_RELEASE_META.buildLabel} · {recommendedApk.sizeLabel}
            </p>
          </div>

          <a
            href={recommendedApk.href}
            download
            className="relative z-[1] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-100 hover:bg-white text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Download APK</span>
          </a>
        </section>

        {showHelp && (
          <div className="glass-surface rounded-2xl p-4 text-xs text-blue-100/75 space-y-1.5">
            <p><strong className="text-white">arm64-v8a:</strong> Most modern Android phones.</p>
            <p><strong className="text-white">armeabi-v7a:</strong> Older 32-bit Android devices.</p>
            <p><strong className="text-white">x86_64:</strong> Desktop Android emulators and Chromebooks.</p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {ANDROID_APK_OPTIONS.map((option) => {
            const isRecommended = option.abi === recommendedAbi;
            return (
              <div
                key={option.abi}
                className={`glass-surface rounded-2xl p-4 flex flex-col justify-between gap-4 ${
                  isRecommended ? 'border-blue-300/45' : ''
                }`}
              >
                <div className="space-y-1.5">
                  <p className="text-white font-semibold text-sm">{option.label}</p>
                  <p className="text-blue-100/65 text-xs">{option.description}</p>
                  <p className="text-blue-100/75 text-xs flex items-center gap-1.5 tabular-nums pt-1">
                    <Cpu className="w-3.5 h-3.5" />
                    <span>{option.abi}</span>
                    <span>·</span>
                    <span>{option.sizeLabel}</span>
                  </p>
                </div>

                <a
                  href={option.href}
                  download
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200/20 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs font-medium text-white transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
              </div>
            );
          })}
        </div>

        <div className="glass-surface rounded-2xl p-4 flex items-start gap-3">
          <ShieldCheck className="w-4 h-4 text-blue-200 mt-0.5 shrink-0" />
          <p className="text-xs text-blue-100/70 leading-relaxed">
            If Android prompts during installation, enable &ldquo;Install unknown apps&rdquo; for your browser or files app and retry.
          </p>
        </div>
      </div>
    </div>
  );
};
