import React, { useState } from 'react';
import { Download, ExternalLink, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  // Native Chromium / Android / Desktop install prompt
  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="flex items-center gap-1.5 h-8 px-2.5 bg-[#071c2b] hover:bg-[#0c6882] border border-[#2482ad] text-[12px] font-medium text-sky-200 hover:text-white transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
        title="Install SPECTRUM GRID as a standalone desktop or mobile app"
      >
        <Download className="w-3.5 h-3.5 text-sky-400" />
        <span>Install App</span>
      </button>
    );
  }

  // iOS Safari OR Embedded Preview Iframe fallback guide
  if (isIOS || isInIframe) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="flex items-center gap-1.5 h-8 px-2.5 bg-[#071c2b] hover:bg-[#0c2d44] border border-[#2482ad]/80 text-[12px] font-medium text-sky-200 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
          title="Install SPECTRUM GRID as an app"
        >
          <Download className="w-3.5 h-3.5 text-sky-400" />
          <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>
        </button>

        {showGuide && (
          <div
            onClick={() => setShowGuide(false)}
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-[#030b14] border border-[#0284c7] shadow-[inset_0_0_0_1px_rgba(56,189,248,0.2),0_16px_48px_rgba(0,0,0,0.9)] p-5"
            >
              <div className="flex items-center justify-between mb-3">
                <h3
                  className="text-[16px] font-semibold tracking-wide text-[#38bdf8]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {isIOS ? 'INSTALL ON IPHONE / IPAD' : 'INSTALL STANDALONE APP'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install guide"
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isIOS ? (
                <ol className="space-y-2 text-[13px] text-slate-300 leading-relaxed list-decimal list-inside">
                  <li>
                    Tap the <strong className="text-white">Share</strong> button in the Safari toolbar.
                  </li>
                  <li>
                    Scroll down and select <strong className="text-white">Add to Home Screen</strong>.
                  </li>
                  <li>
                    Tap <strong className="text-white">Add</strong> to launch SPECTRUM GRID full-screen.
                  </li>
                </ol>
              ) : (
                <div className="space-y-3 text-[13px] text-slate-300 leading-relaxed">
                  <p>
                    Browsers disable direct PWA installation inside embedded preview frames. Open SPECTRUM GRID in its own browser tab to install it to your desktop or home screen:
                  </p>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setShowGuide(false)}
                    className="w-full h-9 px-3 bg-[#0c6882] hover:bg-[#1182a1] border border-sky-400/60 text-white text-[12.5px] font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <span>Open in New Tab to Install</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-4 w-full h-8 bg-[#061320] hover:bg-[#0a1e32] border border-[#1f4b61] text-[12px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
