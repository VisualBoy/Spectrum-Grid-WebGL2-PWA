import React, { useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  FolderOpen,
  Mic,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Settings,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AudioDeviceOption,
  DEFAULT_SETTINGS,
  FilePlaybackState,
  SpectrumVisualMode,
  VisualizerSettings,
} from '../types/visualizer';
import { BandMeterSlider } from './BandMeterSlider';
import { FillBarSlider } from './FillBarSlider';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsHudProps {
  hudOpen: boolean;
  onToggleHud: () => void;
  settings: VisualizerSettings;
  onUpdateSettings: (patch: Partial<VisualizerSettings>) => void;
  devices: AudioDeviceOption[];
  micConnected: boolean;
  micError: string | null;
  onEnableMic: (deviceId?: string) => void;
  onLoadFile: (file: File) => void;
  fileState: FilePlaybackState;
  onTogglePlayFile: () => void;
  onToggleLoopFile: () => void;
  onSeekFile: (fraction: number) => void;
  onResetCamera: () => void;
  fpsRef: React.RefObject<HTMLSpanElement | null>;
  bassBarRef: React.RefObject<HTMLDivElement | null>;
  midBarRef: React.RefObject<HTMLDivElement | null>;
  hiBarRef: React.RefObject<HTMLDivElement | null>;
  fileProgressFillRef: React.RefObject<HTMLDivElement | null>;
  fileTimeTextRef: React.RefObject<HTMLSpanElement | null>;
}

export const SettingsHud: React.FC<SettingsHudProps> = ({
  hudOpen,
  onToggleHud,
  settings,
  onUpdateSettings,
  devices,
  micConnected,
  micError,
  onEnableMic,
  onLoadFile,
  fileState,
  onTogglePlayFile,
  onToggleLoopFile,
  onSeekFile,
  onResetCamera,
  fpsRef,
  bassBarRef,
  midBarRef,
  hiBarRef,
  fileProgressFillRef,
  fileTimeTextRef,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [motionTuneOpen, setMotionTuneOpen] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onLoadFile(file);
    }
    e.target.value = '';
  };

  const handleScrubBarPointerOrTouch = (clientX: number, target: HTMLDivElement) => {
    const rect = target.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onSeekFile(frac);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Top Row: Optional Title (left) & FPS + Settings Gear Toggle (right) */}
      <div className="flex items-start justify-between px-6 pt-4">
        <div
          className={`transition-opacity duration-200 ${
            hudOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <h1
            className="text-[25px] font-bold tracking-tight text-slate-100 leading-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Audio Spectrum Grid
          </h1>
          <div className="flex items-center gap-3 text-[13px] text-slate-400 mt-0.5">
            <span>WebGL2 Realtime FFTs Spectrum Analizer</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onResetCamera}
              className="pointer-events-auto inline-flex items-center gap-1 text-slate-400 hover:text-sky-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Reset 3D Orbit Camera (or double-click canvas)"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset View</span>
            </button>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-3">
          {hudOpen && <PWAInstallButton />}
          <span
            ref={fpsRef}
            className="font-mono text-[13px] font-semibold tabular-nums text-[#22c55e] tracking-tight"
          >
            60 FPS
          </span>
          <button
            type="button"
            onClick={onToggleHud}
            aria-label={hudOpen ? 'Hide settings panel' : 'Show settings panel'}
            title="Toggle Settings Panel (H)"
            className={`flex h-9 w-9 items-center justify-center rounded transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${
              hudOpen
                ? 'text-slate-300 hover:text-sky-400 bg-white/5'
                : 'text-slate-500 hover:text-slate-200 bg-transparent'
            }`}
          >
            <Settings className="h-6 w-6" strokeWidth={1.8} />
          </button>
        </div>
      </div>

      {/* Right-Side Faithful Cyan SETTINGS Panel */}
      <aside
        aria-label="Visualizer Settings"
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className={`pointer-events-auto fixed right-6 top-14 w-[312px] max-h-[calc(100vh-5.5rem)] overflow-y-auto overscroll-contain touch-pan-y bg-[#030b14]/86 border border-[#0284c7]/80 shadow-[inset_0_0_0_1px_rgba(56,189,248,0.18),0_12px_36px_rgba(0,0,0,0.85)] px-5 py-3.5 transition-all duration-200 ${
          hudOpen
            ? 'opacity-100 translate-x-0'
            : 'opacity-0 translate-x-6 pointer-events-none'
        }`}
      >
        <h2
          className="text-center text-[17px] font-semibold tracking-[0.08em] text-[#299fd6] mb-3"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          SETTINGS
        </h2>

        {/* Audio Source Selector: Microphone vs Local Audio File */}
        <div className="grid grid-cols-2 gap-1.5 mb-2.5 p-0.5 bg-[#02060c] border border-[#1d4459]">
          <button
            type="button"
            onClick={() => {
              onUpdateSettings({ inputMode: 'mic', muteInput: true });
              onEnableMic(settings.selectedDeviceId || undefined);
            }}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              settings.inputMode === 'mic'
                ? 'bg-[#0c6882] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Microphone</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!fileState.fileName) {
                fileInputRef.current?.click();
              } else {
                onUpdateSettings({ inputMode: 'file', muteInput: false });
              }
            }}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              settings.inputMode === 'file'
                ? 'bg-[#0c6882] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Audio File</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac"
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Active Audio Device Dropdown OR Local Audio File Transport */}
        {settings.inputMode === 'mic' ? (
          <div className="mb-3.5">
            {!micConnected ? (
              <button
                type="button"
                onClick={() => onEnableMic(settings.selectedDeviceId || undefined)}
                className="w-full h-[32px] px-3 bg-[#071c2b] hover:bg-[#0c2d44] border border-[#2482ad] text-[12.5px] font-medium text-sky-200 flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Mic className="w-3.5 h-3.5 text-sky-400" />
                <span>Enable Microphone / Line-In</span>
              </button>
            ) : (
              <div className="relative">
                <select
                  aria-label="Audio input device"
                  value={settings.selectedDeviceId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    onUpdateSettings({ selectedDeviceId: nextId });
                    onEnableMic(nextId);
                  }}
                  className="w-full h-[32px] appearance-none bg-[#040c16] border border-[#275e78] hover:border-sky-400/80 pl-2.5 pr-7 text-[12.5px] text-slate-100 truncate cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
                >
                  {devices.length === 0 ? (
                    <option value="">Default Audio Input</option>
                  ) : (
                    devices.map((dev) => (
                      <option key={dev.deviceId} value={dev.deviceId} className="bg-[#050f1c] text-slate-100">
                        {dev.label}
                      </option>
                    ))
                  )}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-[#299fd6]" />
              </div>
            )}
            {micError && (
              <p className="mt-1.5 text-[11px] leading-snug text-amber-300/95">
                {micError}
              </p>
            )}
          </div>
        ) : (
          <div className="mb-3.5 space-y-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 h-[30px] px-2.5 bg-[#040c16] hover:bg-[#091c2e] border border-[#275e78] text-[12px] text-slate-200 flex items-center justify-between gap-2 cursor-pointer overflow-hidden"
                title={fileState.fileName || 'Choose local audio file'}
              >
                <span className="truncate">
                  {fileState.fileName ? fileState.fileName : 'Select audio file...'}
                </span>
                <FolderOpen className="w-3.5 h-3.5 text-[#299fd6] shrink-0" />
              </button>

              {fileState.fileName && (
                <>
                  <button
                    type="button"
                    onClick={onTogglePlayFile}
                    aria-label={fileState.isPlaying ? 'Pause audio' : 'Play audio'}
                    title={fileState.isPlaying ? 'Pause' : 'Play'}
                    className="h-[30px] w-[30px] flex items-center justify-center bg-[#0c6882] hover:bg-[#1182a1] text-white border border-sky-400/50 cursor-pointer shrink-0"
                  >
                    {fileState.isPlaying ? (
                      <Pause className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onToggleLoopFile}
                    aria-label="Toggle loop"
                    title={fileState.loop ? 'Loop enabled' : 'Loop disabled'}
                    className={`h-[30px] w-[30px] flex items-center justify-center border cursor-pointer shrink-0 transition-colors ${
                      fileState.loop
                        ? 'bg-[#09293b] border-sky-400/70 text-sky-300'
                        : 'bg-[#040c16] border-[#275e78] text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    <Repeat className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>

            {fileState.fileName && (
              <div className="space-y-1">
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    handleScrubBarPointerOrTouch(e.clientX, e.currentTarget);
                  }}
                  onTouchStart={(e) => {
                    e.stopPropagation();
                    if (e.touches[0]) handleScrubBarPointerOrTouch(e.touches[0].clientX, e.currentTarget);
                  }}
                  onTouchMove={(e) => {
                    e.stopPropagation();
                    if (e.touches[0]) handleScrubBarPointerOrTouch(e.touches[0].clientX, e.currentTarget);
                  }}
                  className="h-2.5 w-full touch-none bg-[#02070d] border border-[#1f4b61] cursor-pointer overflow-hidden"
                  title="Click or drag to seek"
                >
                  <div
                    ref={fileProgressFillRef}
                    className="h-full w-full origin-left bg-[#299fd6]"
                    style={{ transform: 'scaleX(0)' }}
                  />
                </div>
                <div className="flex justify-end">
                  <span
                    ref={fileTimeTextRef}
                    className="font-mono text-[10.5px] tabular-nums text-slate-400"
                  >
                    00:00 / 00:00
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Bass / Mid / Hi Live Vertical Meters + Interactive Sensitivity Sliders */}
        <div className="grid grid-cols-3 gap-3 mb-3.5">
          <BandMeterSlider
            label="Bass"
            variant="bass"
            gain={settings.bassGain}
            defaultValue={DEFAULT_SETTINGS.bassGain}
            meterBarRef={bassBarRef}
            onChange={(bassGain) => onUpdateSettings({ bassGain })}
          />
          <BandMeterSlider
            label="Mid"
            variant="mid"
            gain={settings.midGain}
            defaultValue={DEFAULT_SETTINGS.midGain}
            meterBarRef={midBarRef}
            onChange={(midGain) => onUpdateSettings({ midGain })}
          />
          <BandMeterSlider
            label="Hi"
            variant="hi"
            gain={settings.hiGain}
            defaultValue={DEFAULT_SETTINGS.hiGain}
            meterBarRef={hiBarRef}
            onChange={(hiGain) => onUpdateSettings({ hiGain })}
          />
        </div>

        {/* Volume Olive-Gold Horizontal Bar */}
        <div className="mb-3.5">
          <FillBarSlider
            label="Volume"
            variant="volume"
            value={settings.volume}
            min={0.0}
            max={3.0}
            step={0.02}
            defaultValue={DEFAULT_SETTINGS.volume}
            formatValue={(v) => `${Math.round((v / 3.0) * 100)}%`}
            onChange={(volume) => onUpdateSettings({ volume })}
          />
        </div>

        {/* Log Scale & Mute Input Checkboxes */}
        <div className="flex items-center justify-between gap-3 mb-3.5 px-0.5">
          <button
            type="button"
            role="checkbox"
            aria-checked={settings.logScale}
            onClick={() => onUpdateSettings({ logScale: !settings.logScale })}
            className="flex items-center gap-2 text-[12.5px] text-slate-200 hover:text-white cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none"
          >
            <span className="flex h-[22px] w-[22px] items-center justify-center border border-[#1e6a91] bg-[#030a12]">
              {settings.logScale && <Check className="h-4 w-4 text-[#299fd6]" strokeWidth={2.6} />}
            </span>
            <span>Log Scale</span>
          </button>

          <button
            type="button"
            role="checkbox"
            aria-checked={settings.muteInput}
            onClick={() => onUpdateSettings({ muteInput: !settings.muteInput })}
            className="flex items-center gap-2 text-[12.5px] text-slate-200 hover:text-white cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none"
            title="Silences speaker monitoring while keeping FFT visualization active"
          >
            <span className="flex h-[22px] w-[22px] items-center justify-center border border-[#1e6a91] bg-[#030a12]">
              {settings.muteInput && <Check className="h-4 w-4 text-[#299fd6]" strokeWidth={2.6} />}
            </span>
            <span>Mute input</span>
          </button>
        </div>

        {/* Switchable Spectrum / Color Mapping Selector */}
        <div className="grid grid-cols-2 gap-1.5 mb-3.5 p-0.5 bg-[#02060c] border border-[#1d4459]">
          <button
            type="button"
            onClick={() => onUpdateSettings({ visualMode: SpectrumVisualMode.MirroredRainbow })}
            className={`py-1.5 px-2 text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              settings.visualMode === SpectrumVisualMode.MirroredRainbow
                ? 'bg-[#0c6882] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Symmetric center-mirrored FFT with horizontal rainbow gradient"
          >
            Mirrored Rainbow
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ visualMode: SpectrumVisualMode.LinearHeight })}
            className={`py-1.5 px-2 text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              settings.visualMode === SpectrumVisualMode.LinearHeight
                ? 'bg-[#0c6882] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Left-to-right FFT with height-driven brightness and peak glow"
          >
            Linear + Height
          </button>
        </div>

        {/* Geometry, Rendering & FFT Parameter Sliders */}
        <div className="space-y-1.5">
          <FillBarSlider
            label="Width"
            value={settings.width}
            min={0.2}
            max={1.6}
            step={0.01}
            defaultValue={DEFAULT_SETTINGS.width}
            onChange={(width) => onUpdateSettings({ width })}
          />
          <FillBarSlider
            label="Depth"
            value={settings.depth}
            min={0.2}
            max={1.6}
            step={0.01}
            defaultValue={DEFAULT_SETTINGS.depth}
            onChange={(depth) => onUpdateSettings({ depth })}
          />

          <div className="pt-1 space-y-1.5">
            <FillBarSlider
              label="FFT Range"
              value={settings.fftRange}
              min={0.08}
              max={1.0}
              step={0.01}
              defaultValue={DEFAULT_SETTINGS.fftRange}
              formatValue={(v) => `${(20 * v).toFixed(1)} kHz`}
              onChange={(fftRange) => onUpdateSettings({ fftRange })}
            />
            <FillBarSlider
              label="Speed"
              value={settings.speed}
              min={0.0}
              max={1.8}
              step={0.01}
              defaultValue={DEFAULT_SETTINGS.speed}
              onChange={(speed) => onUpdateSettings({ speed })}
            />
            <FillBarSlider
              label="Extrusion"
              value={settings.extrusion}
              min={0.0}
              max={2.0}
              step={0.01}
              defaultValue={DEFAULT_SETTINGS.extrusion}
              onChange={(extrusion) => onUpdateSettings({ extrusion })}
            />
            <FillBarSlider
              label="Tessellation"
              value={settings.tessellation}
              min={64}
              max={352}
              step={8}
              defaultValue={DEFAULT_SETTINGS.tessellation}
              formatValue={(v) => `${Math.round(v)}`}
              onChange={(tessellation) => onUpdateSettings({ tessellation })}
            />
          </div>

          <div className="pt-1 space-y-1.5">
            <FillBarSlider
              label="Bloom Intensity"
              value={settings.bloomIntensity}
              min={0.0}
              max={2.0}
              step={0.01}
              defaultValue={DEFAULT_SETTINGS.bloomIntensity}
              formatValue={(v) => `${Math.round((v / 2.0) * 100)}%`}
              onChange={(bloomIntensity) => onUpdateSettings({ bloomIntensity })}
            />
            <FillBarSlider
              label="Occluder Transparency"
              value={settings.occluderTransparency}
              min={0.0}
              max={1.0}
              step={0.01}
              defaultValue={DEFAULT_SETTINGS.occluderTransparency}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(occluderTransparency) => onUpdateSettings({ occluderTransparency })}
            />
          </div>

          <div className="pt-1.5 space-y-1.5 border-t border-[#164258]/70">
            <div className="flex items-center justify-between px-0.5 pt-0.5">
              <span className="text-[11px] font-medium tracking-wide text-[#57b2dc]">
                Auto Motion
              </span>
              <button
                type="button"
                aria-expanded={motionTuneOpen}
                onClick={() => setMotionTuneOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-sky-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="Fine-tune range, speed, and X/Y/Z motion weights"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Tune</span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform duration-150 ${
                    motionTuneOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>

            <FillBarSlider
              label="Ping-Pong Pan"
              value={settings.pingPongPan}
              min={0.0}
              max={1.0}
              step={0.01}
              defaultValue={DEFAULT_SETTINGS.pingPongPan}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(pingPongPan) => onUpdateSettings({ pingPongPan })}
            />
            <FillBarSlider
              label="Brownian Orbit"
              value={settings.brownianOrbit}
              min={0.0}
              max={1.0}
              step={0.01}
              defaultValue={DEFAULT_SETTINGS.brownianOrbit}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(brownianOrbit) => onUpdateSettings({ brownianOrbit })}
            />

            {motionTuneOpen && (
              <div className="pt-1 space-y-1">
                <FillBarSlider
                  label="Pan Range"
                  variant="amber"
                  size="compact"
                  value={settings.pingPongRange}
                  min={0.1}
                  max={2.0}
                  step={0.05}
                  defaultValue={DEFAULT_SETTINGS.pingPongRange}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(pingPongRange) => onUpdateSettings({ pingPongRange })}
                />
                <FillBarSlider
                  label="Pan Speed"
                  variant="amber"
                  size="compact"
                  value={settings.pingPongSpeed}
                  min={0.1}
                  max={2.0}
                  step={0.05}
                  defaultValue={DEFAULT_SETTINGS.pingPongSpeed}
                  formatValue={(v) => `${v.toFixed(2)}x`}
                  onChange={(pingPongSpeed) => onUpdateSettings({ pingPongSpeed })}
                />
                <FillBarSlider
                  label="Pan X Scale"
                  variant="rose"
                  size="compact"
                  value={settings.pingPongScaleX}
                  min={0.0}
                  max={2.0}
                  step={0.05}
                  defaultValue={DEFAULT_SETTINGS.pingPongScaleX}
                  formatValue={(v) => `${v.toFixed(2)}x`}
                  onChange={(pingPongScaleX) => onUpdateSettings({ pingPongScaleX })}
                />
                <FillBarSlider
                  label="Pan Y Scale"
                  variant="emerald"
                  size="compact"
                  value={settings.pingPongScaleY}
                  min={0.0}
                  max={2.0}
                  step={0.05}
                  defaultValue={DEFAULT_SETTINGS.pingPongScaleY}
                  formatValue={(v) => `${v.toFixed(2)}x`}
                  onChange={(pingPongScaleY) => onUpdateSettings({ pingPongScaleY })}
                />
                <FillBarSlider
                  label="Pan Z Scale"
                  variant="indigo"
                  size="compact"
                  value={settings.pingPongScaleZ}
                  min={0.0}
                  max={2.0}
                  step={0.05}
                  defaultValue={DEFAULT_SETTINGS.pingPongScaleZ}
                  formatValue={(v) => `${v.toFixed(2)}x`}
                  onChange={(pingPongScaleZ) => onUpdateSettings({ pingPongScaleZ })}
                />
                <FillBarSlider
                  label="Brownian Range"
                  variant="violet"
                  size="compact"
                  value={settings.brownianRange}
                  min={0.1}
                  max={2.0}
                  step={0.05}
                  defaultValue={DEFAULT_SETTINGS.brownianRange}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(brownianRange) => onUpdateSettings({ brownianRange })}
                />
                <FillBarSlider
                  label="Brownian Speed"
                  variant="violet"
                  size="compact"
                  value={settings.brownianSpeed}
                  min={-1.0}
                  max={1.0}
                  step={0.02}
                  defaultValue={0.0}
                  formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}x`}
                  onChange={(brownianSpeed) => onUpdateSettings({ brownianSpeed })}
                />
                <FillBarSlider
                  label="Noise Octaves"
                  variant="amber"
                  size="compact"
                  value={settings.brownianOctaves}
                  min={0}
                  max={3}
                  step={1}
                  defaultValue={DEFAULT_SETTINGS.brownianOctaves}
                  formatValue={(v) => (Math.round(v) === 0 ? '0 (Linear)' : `${Math.round(v)}`)}
                  onChange={(brownianOctaves) => onUpdateSettings({ brownianOctaves })}
                />
                <FillBarSlider
                  label="Rotate X (Pitch)"
                  variant="rose"
                  size="compact"
                  value={settings.brownianScaleX}
                  min={0}
                  max={360}
                  step={1}
                  defaultValue={DEFAULT_SETTINGS.brownianScaleX}
                  formatValue={(v) => `${Math.round(v)}°`}
                  onChange={(brownianScaleX) => onUpdateSettings({ brownianScaleX })}
                />
                <FillBarSlider
                  label="Rotate Y (Orbit)"
                  variant="emerald"
                  size="compact"
                  value={settings.brownianScaleY}
                  min={0}
                  max={360}
                  step={1}
                  defaultValue={DEFAULT_SETTINGS.brownianScaleY}
                  formatValue={(v) => `${Math.round(v)}°`}
                  onChange={(brownianScaleY) => onUpdateSettings({ brownianScaleY })}
                />
                <FillBarSlider
                  label="Rotate Z (Roll)"
                  variant="indigo"
                  size="compact"
                  value={settings.brownianScaleZ}
                  min={0}
                  max={360}
                  step={1}
                  defaultValue={DEFAULT_SETTINGS.brownianScaleZ}
                  formatValue={(v) => `${Math.round(v)}°`}
                  onChange={(brownianScaleZ) => onUpdateSettings({ brownianScaleZ })}
                />
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Bottom Row: Subtle Orbit Hint (left when HUD open) & © VISUALBOY Watermark (right) */}
      <div className="flex items-end justify-between px-6 pb-3.5">
        <div
          className={`text-[11.5px] text-slate-500 transition-opacity duration-200 ${
            hudOpen ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <span>Left-drag: Orbit</span>
          <span className="mx-2" aria-hidden="true">·</span>
          <span>Scroll: Zoom</span>
          <span className="mx-2" aria-hidden="true">·</span>
          <span>Right-drag: Pan</span>
          <span className="mx-2" aria-hidden="true">·</span>
          <span>H: Hide HUD</span>
        </div>

        <div
          className="text-[13px] font-medium tracking-[0.06em] text-white/35"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          © VISUALBOY
        </div>
      </div>
    </div>
  );
};
