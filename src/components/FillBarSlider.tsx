import React, { useCallback, useEffect, useRef, useState } from 'react';

export type FillBarVariant =
  | 'cyan'
  | 'volume'
  | 'amber'
  | 'violet'
  | 'rose'
  | 'emerald'
  | 'indigo';

interface FillBarSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  variant?: FillBarVariant;
  size?: 'default' | 'compact';
  formatValue?: (val: number) => string;
  onChange: (next: number) => void;
}

export const FillBarSlider: React.FC<FillBarSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 0.01,
  defaultValue,
  variant = 'cyan',
  size = 'default',
  formatValue,
  onChange,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const lastTapTimeRef = useRef<number>(0);

  const [active, setActive] = useState(false);
  const [hovered, setHovered] = useState(false);

  const fraction = Math.max(0, Math.min(1, (value - min) / Math.max(1e-6, max - min)));

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const raw = (clientX - rect.left) / Math.max(1, rect.width);
      const clamped = Math.max(0, Math.min(1, raw));
      const mapped = min + clamped * (max - min);
      const stepped =
        step >= 1
          ? Math.round(mapped / step) * step
          : Number((Math.round(mapped / step) * step).toFixed(4));
      onChange(Math.max(min, Math.min(max, stepped)));
    },
    [min, max, step, onChange]
  );

  // Non-passive native touch listeners to prevent mobile/touchscreen browsers from hijacking slider drags
  useEffect(() => {
    const el = trackRef.current;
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
        updateFromClientX(e.touches[0].clientX);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      if (e.touches.length === 1) {
        updateFromClientX(e.touches[0].clientX);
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
  }, [defaultValue, onChange, updateFromClientX]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return; // Handled directly by non-passive touch listeners
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    activePointerIdRef.current = e.pointerId;
    setActive(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateFromClientX(e.clientX);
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
    const delta = (max - min) * 0.025 * dir;
    const next = Math.max(min, Math.min(max, value + delta));
    const stepped = step >= 1 ? Math.round(next / step) * step : Number(next.toFixed(3));
    onChange(stepped);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const stepAmt = (max - min) * 0.04;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      onChange(Math.min(max, value + stepAmt));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      onChange(Math.max(min, value - stepAmt));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(max);
    }
  };

  const variantStyles: Record<FillBarVariant, { border: string; fill: string }> = {
    cyan: {
      border: 'border-[#255973]/90 hover:border-[#38bdf8]/85',
      fill: 'bg-gradient-to-r from-[#0c6882] to-[#1182a1]',
    },
    volume: {
      border: 'border-[#8d8d24]/80 hover:border-[#baba32]',
      fill: 'bg-gradient-to-r from-[#7e7e12] to-[#989819]',
    },
    amber: {
      border: 'border-[#9a6318]/85 hover:border-[#f59e0b]/85',
      fill: 'bg-gradient-to-r from-[#854d0e] to-[#d97706]',
    },
    violet: {
      border: 'border-[#6d28d9]/85 hover:border-[#a78bfa]/85',
      fill: 'bg-gradient-to-r from-[#5b21b6] to-[#7c3aed]',
    },
    rose: {
      border: 'border-[#9f1239]/85 hover:border-[#fb7185]/85',
      fill: 'bg-gradient-to-r from-[#881337] to-[#e11d48]',
    },
    emerald: {
      border: 'border-[#065f46]/85 hover:border-[#34d399]/85',
      fill: 'bg-gradient-to-r from-[#064e3b] to-[#10b981]',
    },
    indigo: {
      border: 'border-[#1d4ed8]/85 hover:border-[#60a5fa]/85',
      fill: 'bg-gradient-to-r from-[#1e3a8a] to-[#2563eb]',
    },
  };

  const { border: borderClass, fill: fillClass } = variantStyles[variant];
  const isCompact = size === 'compact';
  const isBipolar = min < 0 && max > 0;
  const zeroFrac = isBipolar ? (0 - min) / Math.max(1e-6, max - min) : 0;
  const barLeftFrac = isBipolar ? Math.min(zeroFrac, fraction) : 0;
  const barWidthFrac = isBipolar ? Math.abs(fraction - zeroFrac) : fraction;

  const displayReadout = formatValue
    ? formatValue(value)
    : `${Math.round(fraction * 100)}%`;

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Number(value.toFixed(2))}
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
      title="Drag to adjust · Double-click to reset"
      className={`relative ${
        isCompact ? 'h-[21px] p-[1.5px]' : 'h-[30px] p-[2px]'
      } w-full touch-none select-none bg-[#040c16]/90 border ${borderClass} cursor-ew-resize transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400`}
    >
      <div className="relative h-full w-full overflow-hidden bg-black/55">
        {isBipolar ? (
          <>
            <div
              className={`absolute inset-y-0 ${fillClass} transition-opacity duration-150 ${
                active || hovered ? 'opacity-100' : 'opacity-90'
              }`}
              style={{
                left: `${barLeftFrac * 100}%`,
                width: `${barWidthFrac * 100}%`,
              }}
            />
            <div
              className="pointer-events-none absolute inset-y-0 w-px bg-white/40"
              style={{ left: `${zeroFrac * 100}%` }}
            />
          </>
        ) : (
          <div
            className={`h-full w-full origin-left ${fillClass} transition-opacity duration-150 ${
              active || hovered ? 'opacity-100' : 'opacity-90'
            }`}
            style={{ transform: `scaleX(${barWidthFrac})` }}
          />
        )}
      </div>

      <div
        className={`pointer-events-none absolute inset-0 flex items-center justify-between ${
          isCompact ? 'px-2' : 'px-2.5'
        }`}
      >
        <span
          className={`font-mono ${
            isCompact ? 'text-[10px]' : 'text-[11px]'
          } tabular-nums text-white/85 transition-opacity duration-150 ${
            active || hovered ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {displayReadout}
        </span>
        <span
          className={`${
            isCompact ? 'text-[11px]' : 'text-[13px]'
          } font-medium tracking-wide text-slate-100 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] whitespace-nowrap shrink-0`}
        >
          {label}
        </span>
      </div>
    </div>
  );
};
