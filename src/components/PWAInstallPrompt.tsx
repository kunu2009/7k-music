import { useState, useEffect } from 'react';
import { X, Share2, PlusSquare } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';

export function PWAInstallPrompt() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showPrompt, setShowPrompt] = useState(false);

  useEffect(() => {
    if (isInstalled) return;
    if (!isInstallable && !isIOS) return;

    const dismissed = localStorage.getItem('pwa-install-dismissed-v3');
    if (dismissed) return;

    const timer = window.setTimeout(() => {
      setShowPrompt(true);
    }, 12000);

    return () => window.clearTimeout(timer);
  }, [isInstallable, isInstalled, isIOS]);

  const handleInstall = async () => {
    if (isIOS) {
      handleDismiss();
      return;
    }
    await install();
    setShowPrompt(false);
  };

  const handleDismiss = () => {
    setShowPrompt(false);
    localStorage.setItem('pwa-install-dismissed-v3', 'true');
  };

  if (!showPrompt || isInstalled) return null;

  return (
    <div className="fixed bottom-[9.5rem] md:bottom-24 right-4 left-4 md:left-auto md:w-80 z-40 chrome-fixed-bar">
      <div className="glass-surface rounded-2xl p-4 border border-blue-200/20">
        <div className="flex items-start gap-3">
          <img
            src="/7kmusic.png"
            alt="7K Music"
            className="w-11 h-11 rounded-xl object-cover ring-1 ring-blue-200/25 shadow-md shrink-0"
          />

          <div className="flex-1 min-w-0">
            <h3 className="text-white text-sm font-semibold">Install 7K Music</h3>
            <p className="text-blue-100/70 text-xs mt-1">
              {isIOS
                ? 'Add to your Home Screen for full-screen playback.'
                : 'Launch directly from your home screen or desktop.'}
            </p>

            {isIOS && (
              <p className="mt-2 text-[11px] text-blue-100/80">
                Tap <Share2 className="inline w-3 h-3" /> Share, then{' '}
                <PlusSquare className="inline w-3 h-3" /> Add to Home Screen.
              </p>
            )}

            <div className="flex gap-2 mt-3">
              {!isIOS && (
                <button
                  type="button"
                  onClick={() => void handleInstall()}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-100 hover:bg-white text-slate-950 font-semibold text-xs transition-colors"
                >
                  Install
                </button>
              )}
              <button
                type="button"
                onClick={handleDismiss}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-blue-100 text-xs transition-colors"
              >
                Dismiss
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Close"
            className="p-1 rounded-lg hover:bg-white/10 text-blue-100/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
