/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { AudioEngine, SPECTRUM_TEX_WIDTH } from './audio/AudioEngine';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SettingsHud } from './components/SettingsHud';
import {
  AudioDeviceOption,
  DEFAULT_SETTINGS,
  FilePlaybackState,
  VisualizerSettings,
} from './types/visualizer';
import { SpectrumRenderer } from './webgl/SpectrumRenderer';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<SpectrumRenderer | null>(null);
  const audioRef = useRef<AudioEngine | null>(null);

  const [hudOpen, setHudOpen] = useState(true);
  const [webglSupported, setWebglSupported] = useState(true);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [settings, setSettings] = useState<VisualizerSettings>(DEFAULT_SETTINGS);
  const settingsRef = useRef<VisualizerSettings>(DEFAULT_SETTINGS);

  const [devices, setDevices] = useState<AudioDeviceOption[]>([]);
  const [micConnected, setMicConnected] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const [fileState, setFileState] = useState<FilePlaybackState>({
    fileName: null,
    isPlaying: false,
    duration: 0,
    loop: true,
  });
  const fileStateRef = useRef<FilePlaybackState>(fileState);
  fileStateRef.current = fileState;

  // Direct DOM refs for 60 FPS telemetry (zero React re-renders per frame)
  const fpsRef = useRef<HTMLSpanElement | null>(null);
  const bassBarRef = useRef<HTMLDivElement | null>(null);
  const midBarRef = useRef<HTMLDivElement | null>(null);
  const hiBarRef = useRef<HTMLDivElement | null>(null);
  const fileProgressFillRef = useRef<HTMLDivElement | null>(null);
  const fileTimeTextRef = useRef<HTMLSpanElement | null>(null);

  const handleUpdateSettings = useCallback((patch: Partial<VisualizerSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      settingsRef.current = next;

      if (patch.muteInput !== undefined) {
        audioRef.current?.setMuteInput(patch.muteInput);
      }
      if (patch.inputMode !== undefined && patch.inputMode !== prev.inputMode) {
        if (patch.inputMode === 'file') {
          audioRef.current?.switchMode('file');
        }
      }
      return next;
    });
  }, []);

  const handleEnableMic = useCallback(async (deviceId?: string) => {
    if (!audioRef.current) return;
    await audioRef.current.connectMicrophone(deviceId);
  }, []);

  const handleLoadFile = useCallback(async (file: File) => {
    if (!audioRef.current) return;
    setSettings((prev) => {
      const next: VisualizerSettings = {
        ...prev,
        inputMode: 'file',
        muteInput: false,
      };
      settingsRef.current = next;
      return next;
    });
    audioRef.current.setMuteInput(false);
    await audioRef.current.loadAudioFile(file);
  }, []);

  const handleTogglePlayFile = useCallback(() => {
    audioRef.current?.toggleFilePlayback();
  }, []);

  const handleToggleLoopFile = useCallback(() => {
    const nextLoop = !fileStateRef.current.loop;
    audioRef.current?.setFileLoop(nextLoop);
  }, []);

  const handleSeekFile = useCallback((fraction: number) => {
    const dur = fileStateRef.current.duration;
    if (dur > 0) {
      audioRef.current?.seekFile(fraction * dur);
    }
  }, []);

  const handleResetCamera = useCallback(() => {
    rendererRef.current?.resetCamera();
  }, []);

  // Initialize isolated WebGL2 canvas & AudioEngine once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const canvas = document.createElement('canvas');
    canvas.className = 'block w-full h-full touch-none cursor-grab active:cursor-grabbing';
    container.innerHTML = '';
    container.appendChild(canvas);

    const renderer = new SpectrumRenderer(canvas);
    rendererRef.current = renderer;

    if (!renderer.isWebGL2Available()) {
      setWebglSupported(false);
      return () => {
        renderer.dispose();
      };
    }

    const audio = new AudioEngine({
      onDevicesChange: (devList, activeId) => {
        setDevices(devList);
        if (activeId) {
          setSettings((prev) => {
            const next = { ...prev, selectedDeviceId: activeId };
            settingsRef.current = next;
            return next;
          });
        }
      },
      onFileStateChange: (nextFileState) => {
        setFileState(nextFileState);
      },
      onMicStatusChange: (connected, error) => {
        setMicConnected(connected);
        setMicError(error);
      },
    });
    audio.setMuteInput(settingsRef.current.muteInput);
    audioRef.current = audio;

    // Auto-connect mic silently ONLY if permission was already granted by the user
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          if (status.state === 'granted' && settingsRef.current.inputMode === 'mic') {
            void audio.connectMicrophone();
          } else {
            void audio.refreshDevices();
          }
        })
        .catch(() => {
          void audio.refreshDevices();
        });
    }

    const spectrumRow = new Float32Array(SPECTRUM_TEX_WIDTH);
    let rafId = 0;
    let timerId = 0;
    let disposed = false;

    let lastTime = performance.now();
    let fpsFrameCount = 0;
    let fpsAccumSec = 0;

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const rawDt = (now - lastTime) * 0.001;
      lastTime = now;
      const dt = Math.max(0.001, Math.min(0.08, rawDt));

      const curSettings = settingsRef.current;
      const bands = audio.sampleSpectrum(spectrumRow, {
        volume: curSettings.volume,
        bassGain: curSettings.bassGain,
        midGain: curSettings.midGain,
        hiGain: curSettings.hiGain,
        logScale: curSettings.logScale,
        fftRange: curSettings.fftRange,
        dt,
      });

      // Update Bass / Mid / Hi bars via compositor-only scaleY transforms
      if (bassBarRef.current) {
        bassBarRef.current.style.transform = `scaleY(${Math.max(0.02, Math.min(1, bands.bass)).toFixed(3)})`;
      }
      if (midBarRef.current) {
        midBarRef.current.style.transform = `scaleY(${Math.max(0.02, Math.min(1, bands.mid)).toFixed(3)})`;
      }
      if (hiBarRef.current) {
        hiBarRef.current.style.transform = `scaleY(${Math.max(0.02, Math.min(1, bands.hi)).toFixed(3)})`;
      }

      // Update file playback progress bar if active
      const fs = fileStateRef.current;
      if (curSettings.inputMode === 'file' && fs.fileName && fs.duration > 0) {
        const curSec = audio.getFileCurrentTime();
        const prog = Math.max(0, Math.min(1, curSec / fs.duration));
        if (fileProgressFillRef.current) {
          fileProgressFillRef.current.style.transform = `scaleX(${prog.toFixed(4)})`;
        }
        if (fileTimeTextRef.current) {
          fileTimeTextRef.current.textContent = `${formatTime(curSec)} / ${formatTime(fs.duration)}`;
        }
      }

      // Update FPS counter every 350ms
      fpsFrameCount++;
      fpsAccumSec += rawDt;
      if (fpsAccumSec >= 0.35) {
        const measuredFps = Math.round(fpsFrameCount / Math.max(0.001, fpsAccumSec));
        if (fpsRef.current) {
          fpsRef.current.textContent = `${measuredFps} FPS`;
        }
        fpsFrameCount = 0;
        fpsAccumSec = 0;
      }

      renderer.renderFrame(dt, spectrumRow, curSettings);

      if (renderer.isSoftwareGl) {
        renderer.afterSoftwareDraw(tick, (id) => {
          timerId = id;
        });
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      audio.dispose();
      renderer.dispose();
      audioRef.current = null;
      rendererRef.current = null;
    };
  }, []);

  // Keyboard shortcuts: 'H' to toggle HUD, 'Space' to toggle file playback
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setHudOpen((prev) => !prev);
      } else if (e.key === ' ' && settingsRef.current.inputMode === 'file' && fileStateRef.current.fileName) {
        e.preventDefault();
        audioRef.current?.toggleFilePlayback();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Full-window drag-and-drop for local audio files
  const dragDepthRef = useRef(0);

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDraggingFile(true);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFile(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFile(false);

    const file = e.dataTransfer.files?.[0];
    if (file && (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a|aac|webm)$/i.test(file.name))) {
      void handleLoadFile(file);
    }
  };

  return (
    <main
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative w-screen h-screen overflow-hidden bg-black"
    >
      {/* Isolated Full-Screen WebGL2 Canvas Mount */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0 w-full h-full bg-black" />

      {/* Graceful WebGL2 Fallback */}
      {!webglSupported && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black px-6">
          <div className="max-w-md border border-sky-500/60 bg-[#050f1b] p-6 text-center">
            <h2
              className="text-lg font-semibold text-sky-400 mb-2"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              WebGL2 Required
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              SPECTRUM GRID requires a browser with hardware or software WebGL 2.0 support to render floating-point GPU displacement textures.
            </p>
          </div>
        </div>
      )}

      {/* Drag & Drop Audio File Overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none fixed inset-4 z-30 flex items-center justify-center border-2 border-dashed border-sky-400/85 bg-black/75">
          <div className="flex flex-col items-center gap-2 text-center">
            <Upload className="w-8 h-8 text-sky-400" />
            <p
              className="text-lg font-semibold tracking-wide text-slate-100"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Drop Audio File to Visualize
            </p>
            <p className="text-xs text-slate-400">Supports MP3, WAV, OGG, FLAC, M4A, AAC</p>
          </div>
        </div>
      )}

      {/* Semantic Cyan HUD & Settings Overlay */}
      {webglSupported && (
        <SettingsHud
          hudOpen={hudOpen}
          onToggleHud={() => setHudOpen((prev) => !prev)}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          devices={devices}
          micConnected={micConnected}
          micError={micError}
          onEnableMic={handleEnableMic}
          onLoadFile={handleLoadFile}
          fileState={fileState}
          onTogglePlayFile={handleTogglePlayFile}
          onToggleLoopFile={handleToggleLoopFile}
          onSeekFile={handleSeekFile}
          onResetCamera={handleResetCamera}
          fpsRef={fpsRef}
          bassBarRef={bassBarRef}
          midBarRef={midBarRef}
          hiBarRef={hiBarRef}
          fileProgressFillRef={fileProgressFillRef}
          fileTimeTextRef={fileTimeTextRef}
        />
      )}
      {/* Offline Connectivity Indicator */}
      <OfflineIndicator />
    </main>
  );
}
