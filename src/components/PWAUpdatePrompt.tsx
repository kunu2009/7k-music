import { useEffect, useState } from 'react';
import { RefreshCcw, X } from 'lucide-react';

type ServiceWorkerRegistrationWithWaiting = ServiceWorkerRegistration & {
  waiting: ServiceWorker | null;
};

export function PWAUpdatePrompt() {
  const [showPrompt, setShowPrompt] = useState(false);
  const [registration, setRegistration] = useState<ServiceWorkerRegistrationWithWaiting | null>(null);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      return;
    }

    let active = true;
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloaded = false;

    const notifyIfWaiting = (nextRegistration: ServiceWorkerRegistrationWithWaiting | null) => {
      if (!active || !nextRegistration) return;
      if (nextRegistration.waiting) {
        setRegistration(nextRegistration);
        setShowPrompt(true);
      }
    };

    void navigator.serviceWorker.getRegistration().then((currentRegistration) => {
      notifyIfWaiting(currentRegistration as ServiceWorkerRegistrationWithWaiting | null);

      if (!currentRegistration) {
        return;
      }

      const handleUpdateFound = () => {
        const installingWorker = currentRegistration.installing;
        if (!installingWorker) {
          return;
        }

        installingWorker.addEventListener('statechange', () => {
          if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
            notifyIfWaiting(currentRegistration as ServiceWorkerRegistrationWithWaiting);
          }
        });
      };

      currentRegistration.addEventListener('updatefound', handleUpdateFound);
      currentRegistration.update().catch(() => {
        // Ignore update check failures.
      });
    });

    const handleControllerChange = () => {
      if (import.meta.env.DEV || !hadController || reloaded) {
        return;
      }
      reloaded = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    return () => {
      active = false;
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, []);

  const handleReload = () => {
    if (registration?.waiting) {
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
    setShowPrompt(false);
  };

  if (!showPrompt) {
    return null;
  }

  return (
    <div className="fixed bottom-24 right-4 left-4 md:left-auto md:w-80 z-[85]">
      <div className="glass-surface rounded-2xl border border-blue-200/20 p-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-400/20 flex items-center justify-center shrink-0">
            <RefreshCcw className="w-4 h-4 text-blue-200" />
          </div>

          <div className="flex-1 min-w-0">
            <h3 className="text-white text-sm font-semibold">Update available</h3>
            <p className="text-blue-100/70 text-xs mt-1">
              Reload to use the latest version of 7K Music.
            </p>

            <div className="flex gap-2 mt-3">
              <button
                type="button"
                onClick={handleReload}
                className="px-3.5 py-1.5 rounded-lg bg-blue-100 hover:bg-white text-slate-950 font-semibold text-xs transition-colors"
              >
                Reload
              </button>
              <button
                type="button"
                onClick={() => setShowPrompt(false)}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-blue-100 text-xs transition-colors"
              >
                Later
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowPrompt(false)}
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