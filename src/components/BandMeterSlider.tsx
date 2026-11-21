import React, { useCallback, useEffect, useRef, useState } from 'react';

export type BandColorVariant = 'bass' | 'mid' | 'hi';

interface BandMeterSliderProps {
  label: string;
  variant: BandColorVariant;
  gain: number;
  min?: number;
  max?: number;
  defaultValue?: number;
  meterBarRef: React.RefObject<HTMLDivElement | null>;
  onChange: (nextGain: number) => void;
}

const VARIANT_STYLES: Record<
  BandColorVariant,
  {
    frameBorder: string;
    frameActiveBorder: string;
    meterFill: string;
    railFill: string;
    handleLine: string;
    readoutText: string;
  }
> = {
  bass: {
    frameBorder: 'border-[#7c1919] hover:border-[#c92a2a]',
    frameActiveBorder: 'border-[#ef4444]',
    meterFill: 'bg-[#991515]',
    railFill: 'bg-[#ff4d4d]',
    handleLine: 'bg-[#ff6b6b]',
    readoutText: 'text-red-300',
  },
  mid: {
    frameBorder: 'border-[#196b27] hover:border-[#24a138]',
    frameActiveBorder: 'border-[#22c55e]',
    meterFill: 'bg-[#167c26]',
    railFill: 'bg-[#34d399]',
    handleLine: 'bg-[#4ade80]',
    readoutText: 'text-emerald-300',
  },
  hi: {
    frameBorder: 'border-[#174882] hover:border-[#2476cf]',
    frameActiveBorder: 'border-[#38bdf8]',
    meterFill: 'bg-[#124b8f]',
    railFill: 'bg-[#38bdf8]',
    handleLine: 'bg-[#60a5fa]',
    readoutText: 'text-sky-300',
  },
};

export const BandMeterSlider: React.FC<BandMeterSliderProps> = ({
  label,
  variant,
  gain,
  min = 0.0,
  max = 2.0,
  defaultValue = 1.0,
  meterBarRef,
  onChange,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const chamberRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const lastTapTimeRef = useRef<number>(0);

  const [active, setActive] = useState(false);
  const [hovered, setHovered] = useState(false);

  const fraction = Math.max(0, Math.min(1, (gain - min) / Math.max(1e-6, max - min)));
  const styles = VARIANT_STYLES[variant];

  const updateFromClientY = useCallback(
    (clientY: number) => {
      const el = chamberRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      // Vertical bottom-to-top mapping
      const raw = (rect.bottom - clientY) / Math.max(1, rect.height);
      const clamped = Math.max(0, Math.min(1, raw));
      const mapped = min + clamped * (max - min);
      onChange(Number(mapped.toFixed(2)));
    },
    [min, max, onChange]
  );

  // Non-passive native touch listeners to prevent mobile/touchscreen browsers from scrolling the HUD panel
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const onTouchStart = (e: TouchEvent) => {
      e.stopPropagation();
      if (e.touches.length === 1) {
        if (e.cancelable) e.preventDefault();
        const now = performance.now();
        if (now - lastTapTimeRef.current < 280) {
          onChange(defaultValue);
          lastTapTimeRef.current = 0;
          return;
        }
        lastTapTimeRef.current = now;
        setActive(true);
        updateFromClientY(e.touches[0].clientY);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      if (e.touches.length === 1) {
        updateFromClientY(e.touches[0].clientY);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      e.stopPropagation();
      setActive(false);
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: false });
    el.addEventListener('touchcancel', onTouchEnd, { passive: false });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [defaultValue, onChange, updateFromClientY]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return; // Handled directly by non-passive touch listeners
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    activePointerIdRef.current = e.pointerId;
    setActive(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    updateFromClientY(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateFromClientY(e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    activePointerIdRef.current = null;
    setActive(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const dir = e.deltaY < 0 ? 1 : -1;
    const next = Math.max(min, Math.min(max, gain + dir * 0.05));
    onChange(Number(next.toFixed(2)));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      onChange(Number(Math.min(max, gain + 0.05).toFixed(2)));
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      onChange(Number(Math.max(min, gain - 0.05).toFixed(2)));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(max);
    }
  };

  const pctText = `${Math.round(gain * 100)}%`;

  return (
    <div
      ref={rootRef}
      role="slider"
      tabIndex={0}
      aria-label={`${label} sensitivity`}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Number(gain.toFixed(2))}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onChange(defaultValue);
      }}
      title={`${label} Sensitivity: ${pctText} · Drag vertically or scroll · Double-click to reset`}
      className={`relative h-[88px] touch-none select-none border bg-[#05080d] p-[3px] flex flex-col justify-between overflow-hidden cursor-ns-resize transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${
        active ? styles.frameActiveBorder : styles.frameBorder
      }`}
    >
      {/* Top Band Label / Live Gain Readout on Hover or Drag */}
      <div className="relative z-20 flex items-center justify-center pt-0.5 pointer-events-none">
        {active || hovered ? (
          <span className={`font-mono text-[11px] font-semibold tabular-nums ${styles.readoutText}`}>
            {pctText}
          </span>
        ) : (
          <span className="text-center text-[12.5px] font-medium text-slate-300">
            {label}
          </span>
        )}
      </div>

      {/* Live Meter Chamber + Interactive Border-Bar Sensitivity Overlay */}
      <div
        ref={chamberRef}
        className="pointer-events-none absolute inset-x-[3px] bottom-[3px] top-[24px] overflow-hidden bg-black/55"
      >
        {/* 60 FPS Live Audio Level Fill (Center Chamber) */}
        <div
          ref={meterBarRef}
          className={`h-full w-full origin-bottom ${styles.meterFill}`}
          style={{ transform: 'scaleY(0.02)' }}
        />

        {/* Left & Right Illuminated Border-Bar Sensitivity Rails */}
        <div
          className={`absolute left-0 bottom-0 top-0 w-[3px] origin-bottom ${styles.railFill} transition-opacity duration-150 ${
            active || hovered ? 'opacity-100' : 'opacity-75'
          }`}
          style={{ transform: `scaleY(${fraction})` }}
        />
        <div
          className={`absolute right-0 bottom-0 top-0 w-[3px] origin-bottom ${styles.railFill} transition-opacity duration-150 ${
            active || hovered ? 'opacity-100' : 'opacity-75'
          }`}
          style={{ transform: `scaleY(${fraction})` }}
        />

        {/* Horizontal Sensitivity Crossbar Handle */}
        <div
          className="absolute inset-x-0 h-[7px] -mb-[3.5px] flex items-center justify-between"
          style={{ bottom: `${fraction * 100}%` }}
        >
          <span className={`h-[5px] w-[5px] ${styles.handleLine}`} />
          <span
            className={`h-[1.5px] flex-1 ${styles.handleLine} transition-opacity duration-150 ${
              active || hovered ? 'opacity-95' : 'opacity-45'
            }`}
          />
          <span className={`h-[5px] w-[5px] ${styles.handleLine}`} />
        </div>
      </div>
    </div>
  );
};
