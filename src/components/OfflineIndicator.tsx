import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-11 left-6 z-40 flex items-center gap-2 border border-amber-500/60 bg-[#050c14]/90 px-3 py-1.5 text-[11.5px] font-medium text-amber-300"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Ready for local audio &amp; microphone</span>
    </div>
  );
};
