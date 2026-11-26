import { WifiOff, RefreshCw } from 'lucide-react';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

export function NetworkBanner() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 left-4 z-50 md:bottom-6">
      <div className="glass-surface rounded-xl px-3.5 py-2 flex items-center gap-3 border-amber-300/30">
        <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
        <span className="text-xs font-medium text-blue-50 whitespace-nowrap">
          Offline — Cached content active
        </span>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 text-xs font-medium text-white transition-colors whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry
        </button>
      </div>
    </div>
  );
}
