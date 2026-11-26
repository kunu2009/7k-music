import React, { useState } from 'react';
import { Download, Share2, PlusSquare, X } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  fullWidth?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  fullWidth = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Install 7K Music App"
        title="Install App"
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-blue-100 text-slate-950 font-semibold text-xs px-3.5 py-2 min-h-[40px] hover:bg-white transition-colors whitespace-nowrap shrink-0 ${
          fullWidth ? 'w-full' : ''
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        {!compact && <span>Install App</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Install 7K Music on iOS"
          title="Install App"
          className={`inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200/25 bg-blue-500/15 text-blue-100 font-medium text-xs px-3.5 py-2 min-h-[40px] hover:bg-blue-500/25 transition-colors whitespace-nowrap shrink-0 ${
            fullWidth ? 'w-full' : ''
          }`}
        >
          <Download className="w-4 h-4 shrink-0" />
          {!compact && <span>Install App</span>}
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm glass-surface rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-white">Install on iPhone or iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close"
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg hover:bg-white/10 text-blue-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-sm text-blue-100/85">
                <li className="flex items-center gap-2">
                  <span>1. Tap</span>
                  <Share2 className="w-4 h-4 text-blue-200 shrink-0" />
                  <strong className="text-white">Share</strong>
                  <span>in Safari.</span>
                </li>
                <li className="flex items-center gap-2">
                  <span>2. Tap</span>
                  <PlusSquare className="w-4 h-4 text-blue-200 shrink-0" />
                  <strong className="text-white">Add to Home Screen</strong>.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-xl bg-blue-100 text-slate-950 py-2.5 text-sm font-semibold hover:bg-white transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
