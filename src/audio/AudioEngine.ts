import {
  AudioDeviceOption,
  AudioInputMode,
  BandLevels,
  FilePlaybackState,
} from '../types/visualizer';

export const SPECTRUM_TEX_WIDTH = 512;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function computeBandSensitivity(
  freq: number,
  bassGain: number,
  midGain: number,
  hiGain: number
): number {
  if (freq <= 160) return bassGain;
  const logF = Math.log2(Math.max(16, freq));
  // Smooth log-frequency crossovers around ~250 Hz (160..380 Hz) and ~2.6 kHz (1850..3600 Hz)
  const bassToMid = smoothstep(Math.log2(160), Math.log2(380), logF);
  const midToHi = smoothstep(Math.log2(1850), Math.log2(3600), logF);
  const lowMid = bassGain + (midGain - bassGain) * bassToMid;
  return lowMid + (hiGain - lowMid) * midToHi;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2.0 * p1 +
      (-p0 + p2) * t +
      (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 +
      (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3)
  );
}

export class AudioEngine {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private monitorGain: GainNode | null = null;

  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;

  private audioEl: HTMLAudioElement;
  private fileSource: MediaElementAudioSourceNode | null = null;
  private currentFileUrl: string | null = null;

  private activeMode: AudioInputMode = 'mic';
  private isMuted = true;
  private micConnected = false;

  private floatFftData = new Float32Array(2048);
  private linearBins = new Float32Array(2048);
  private smoothedRow = new Float32Array(SPECTRUM_TEX_WIDTH);
  private smoothedBands: BandLevels = { bass: 0, mid: 0, hi: 0 };

  private onDevicesChange?: (devices: AudioDeviceOption[], activeId: string) => void;
  private onFileStateChange?: (state: FilePlaybackState) => void;
  private onMicStatusChange?: (connected: boolean, error: string | null) => void;

  private fileState: FilePlaybackState = {
    fileName: null,
    isPlaying: false,
    duration: 0,
    loop: true,
  };

  constructor(callbacks?: {
    onDevicesChange?: (devices: AudioDeviceOption[], activeId: string) => void;
    onFileStateChange?: (state: FilePlaybackState) => void;
    onMicStatusChange?: (connected: boolean, error: string | null) => void;
  }) {
    this.onDevicesChange = callbacks?.onDevicesChange;
    this.onFileStateChange = callbacks?.onFileStateChange;
    this.onMicStatusChange = callbacks?.onMicStatusChange;

    this.audioEl = new Audio();
    this.audioEl.crossOrigin = 'anonymous';
    this.audioEl.preload = 'auto';
    this.audioEl.loop = true;

    this.audioEl.addEventListener('loadedmetadata', () => {
      this.fileState = {
        ...this.fileState,
        duration: Number.isFinite(this.audioEl.duration) ? this.audioEl.duration : 0,
      };
      this.emitFileState();
    });

    this.audioEl.addEventListener('play', () => {
      this.fileState = { ...this.fileState, isPlaying: true };
      this.emitFileState();
    });

    this.audioEl.addEventListener('pause', () => {
      this.fileState = { ...this.fileState, isPlaying: false };
      this.emitFileState();
    });

    this.audioEl.addEventListener('ended', () => {
      if (!this.audioEl.loop) {
        this.fileState = { ...this.fileState, isPlaying: false };
        this.emitFileState();
      }
    });

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', this.handleDeviceChange);
    }
  }

  private handleDeviceChange = () => {
    void this.refreshDevices();
  };

  private emitFileState(): void {
    this.onFileStateChange?.({ ...this.fileState });
  }

  private ensureContext(): AudioContext {
    if (!this.audioCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioCtx({ latencyHint: 'interactive' });

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 4096;
      this.analyser.smoothingTimeConstant = 0.62;
      this.analyser.minDecibels = -96;
      this.analyser.maxDecibels = -10;

      this.floatFftData = new Float32Array(this.analyser.frequencyBinCount);
      this.linearBins = new Float32Array(this.analyser.frequencyBinCount);

      this.monitorGain = this.audioCtx.createGain();
      this.monitorGain.gain.value = this.isMuted ? 0 : 1;
      this.monitorGain.connect(this.audioCtx.destination);
    }

    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }

    return this.audioCtx;
  }

  private disconnectActiveGraph(): void {
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // Ignore already disconnected
      }
    }
    if (this.fileSource) {
      try {
        this.fileSource.disconnect();
      } catch {
        // Ignore already disconnected
      }
    }
  }

  private routeActiveSource(): void {
    if (!this.analyser || !this.monitorGain) return;
    this.disconnectActiveGraph();

    if (this.activeMode === 'mic' && this.micSource) {
      this.micSource.connect(this.analyser);
      this.micSource.connect(this.monitorGain);
    } else if (this.activeMode === 'file' && this.fileSource) {
      this.fileSource.connect(this.analyser);
      this.fileSource.connect(this.monitorGain);
    }
  }

  public async refreshDevices(preferredId?: string): Promise<AudioDeviceOption[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = all
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Audio Input ${idx + 1}`,
        }));

      const activeTrackDevice =
        this.micStream?.getAudioTracks()[0]?.getSettings().deviceId || preferredId || '';
      this.onDevicesChange?.(audioInputs, activeTrackDevice);
      return audioInputs;
    } catch {
      return [];
    }
  }

  public async connectMicrophone(deviceId?: string): Promise<boolean> {
    const ctx = this.ensureContext();
    this.activeMode = 'mic';

    if (!this.audioEl.paused) {
      this.audioEl.pause();
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      this.micConnected = false;
      this.onMicStatusChange?.(false, 'Microphone API is unavailable in this browser.');
      return false;
    }

    // Stop previous microphone tracks cleanly before acquiring new stream
    this.stopMicTracks();

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          video: false,
        });
      } catch {
        // Fallback if strict raw constraints or exact deviceId fail
        stream = await navigator.mediaDevices.getUserMedia({
          audio: deviceId ? { deviceId } : true,
          video: false,
        });
      }

      this.micStream = stream;
      this.micSource = ctx.createMediaStreamSource(stream);
      this.routeActiveSource();
      this.micConnected = true;

      const resolvedId = stream.getAudioTracks()[0]?.getSettings().deviceId || deviceId || '';
      await this.refreshDevices(resolvedId);
      this.onMicStatusChange?.(true, null);
      return true;
    } catch (err) {
      this.micConnected = false;
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission denied. Allow mic access or load an audio file.'
          : 'Unable to open audio input device.';
      this.onMicStatusChange?.(false, message);
      return false;
    }
  }

  private stopMicTracks(): void {
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // Ignore
      }
      this.micSource = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
    this.micConnected = false;
  }

  public async loadAudioFile(file: File): Promise<void> {
    const ctx = this.ensureContext();
    this.activeMode = 'file';

    // Release mic stream when switching to local file mode
    this.stopMicTracks();
    this.onMicStatusChange?.(false, null);

    if (!this.fileSource) {
      this.fileSource = ctx.createMediaElementSource(this.audioEl);
    }

    if (this.currentFileUrl) {
      URL.revokeObjectURL(this.currentFileUrl);
    }

    const url = URL.createObjectURL(file);
    this.currentFileUrl = url;
    this.audioEl.src = url;
    this.audioEl.load();

    this.fileState = {
      ...this.fileState,
      fileName: file.name,
      duration: 0,
      isPlaying: false,
    };
    this.emitFileState();

    this.routeActiveSource();

    try {
      await this.audioEl.play();
    } catch {
      // Autoplay blocked until explicit click
    }
  }

  public switchMode(mode: AudioInputMode, deviceId?: string): void {
    this.activeMode = mode;
    if (mode === 'mic') {
      if (!this.audioEl.paused) {
        this.audioEl.pause();
      }
      void this.connectMicrophone(deviceId);
    } else {
      this.stopMicTracks();
      this.onMicStatusChange?.(false, null);
      if (this.fileSource) {
        this.routeActiveSource();
      }
    }
  }

  public setMuteInput(muted: boolean): void {
    this.isMuted = muted;
    if (this.monitorGain && this.audioCtx) {
      const now = this.audioCtx.currentTime;
      this.monitorGain.gain.cancelScheduledValues(now);
      this.monitorGain.gain.setTargetAtTime(muted ? 0 : 1, now, 0.015);
    }
  }

  public toggleFilePlayback(): void {
    if (!this.currentFileUrl) return;
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    if (this.activeMode !== 'file') {
      this.activeMode = 'file';
      this.routeActiveSource();
    }
    if (this.audioEl.paused) {
      void this.audioEl.play();
    } else {
      this.audioEl.pause();
    }
  }

  public setFileLoop(loop: boolean): void {
    this.audioEl.loop = loop;
    this.fileState = { ...this.fileState, loop };
    this.emitFileState();
  }

  public seekFile(timeSec: number): void {
    if (!this.currentFileUrl || !Number.isFinite(timeSec)) return;
    this.audioEl.currentTime = Math.max(0, Math.min(timeSec, this.audioEl.duration || 0));
  }

  public getFileCurrentTime(): number {
    return this.audioEl.currentTime || 0;
  }

  public isMicActive(): boolean {
    return this.micConnected && this.activeMode === 'mic';
  }

  /**
   * Samples the current FFT frame into `outRow` (512 normalized floats)
   * and returns smoothed Bass / Mid / Hi energy levels.
   */
  public sampleSpectrum(
    outRow: Float32Array,
    options: {
      volume: number;
      bassGain: number;
      midGain: number;
      hiGain: number;
      logScale: boolean;
      fftRange: number;
      dt: number;
    }
  ): BandLevels {
    const { volume, bassGain, midGain, hiGain, logScale, fftRange, dt } = options;

    const hasActiveSignal =
      this.analyser !== null &&
      this.audioCtx !== null &&
      this.audioCtx.state === 'running' &&
      ((this.activeMode === 'mic' && this.micConnected) ||
        (this.activeMode === 'file' && !this.audioEl.paused && this.currentFileUrl !== null));

    const attackAlpha = 1.0 - Math.exp(-36.0 * dt);
    const releaseAlpha = 1.0 - Math.exp(-11.5 * dt);

    if (!hasActiveSignal || !this.analyser || !this.audioCtx) {
      for (let i = 0; i < SPECTRUM_TEX_WIDTH; i++) {
        this.smoothedRow[i] *= 1.0 - releaseAlpha;
        if (this.smoothedRow[i] < 0.0005) this.smoothedRow[i] = 0;
        outRow[i] = this.smoothedRow[i];
      }
      this.smoothedBands.bass *= 1.0 - releaseAlpha;
      this.smoothedBands.mid *= 1.0 - releaseAlpha;
      this.smoothedBands.hi *= 1.0 - releaseAlpha;
      return this.smoothedBands;
    }

    this.analyser.getFloatFrequencyData(this.floatFftData);

    const binCount = this.floatFftData.length;
    const sampleRate = this.audioCtx.sampleRate || 48000;
    const nyquist = sampleRate * 0.5;
    const binHz = nyquist / binCount;

    const minDb = -92.0;
    const maxDb = -12.0;
    const invDbSpan = 1.0 / (maxDb - minDb);

    // Convert dBFS bins to normalized perceptual magnitudes with smooth 3-band EQ sensitivity
    let bassSum = 0;
    let bassCount = 0;
    let midSum = 0;
    let midCount = 0;
    let hiSum = 0;
    let hiCount = 0;

    for (let b = 0; b < binCount; b++) {
      const db = this.floatFftData[b];
      let norm = Number.isFinite(db) ? (db - minDb) * invDbSpan : 0;
      norm = Math.max(0, Math.min(1.35, norm));

      const freq = b * binHz;
      // Gentle perceptual high-frequency tilt so synth highs & cymbals match bass presence
      const tilt = 0.86 + 0.34 * Math.min(1.0, Math.log2(Math.max(1.0, freq / 90.0)) / 7.5);
      const bandGain = computeBandSensitivity(freq, bassGain, midGain, hiGain);
      // Slight power curve for crisp silence floor and punchy musical peaks
      const shaped = Math.pow(norm, 1.55) * tilt * volume * bandGain;
      this.linearBins[b] = shaped;

      if (freq >= 24 && freq < 250) {
        bassSum += shaped * shaped;
        bassCount++;
      } else if (freq >= 250 && freq < 2600) {
        midSum += shaped * shaped;
        midCount++;
      } else if (freq >= 2600 && freq <= 16500) {
        hiSum += shaped * shaped;
        hiCount++;
      }
    }

    const rawBass = Math.min(1.0, (bassCount > 0 ? Math.sqrt(bassSum / bassCount) : 0) * 1.45);
    const rawMid = Math.min(1.0, (midCount > 0 ? Math.sqrt(midSum / midCount) : 0) * 1.65);
    const rawHi = Math.min(1.0, (hiCount > 0 ? Math.sqrt(hiSum / hiCount) : 0) * 1.9);

    this.smoothedBands.bass +=
      (rawBass - this.smoothedBands.bass) *
      (rawBass > this.smoothedBands.bass ? attackAlpha : releaseAlpha);
    this.smoothedBands.mid +=
      (rawMid - this.smoothedBands.mid) *
      (rawMid > this.smoothedBands.mid ? attackAlpha : releaseAlpha);
    this.smoothedBands.hi +=
      (rawHi - this.smoothedBands.hi) *
      (rawHi > this.smoothedBands.hi ? attackAlpha : releaseAlpha);

    // Resample FFT bins onto SPECTRUM_TEX_WIDTH (512) frequency columns
    const minFreq = 26.0;
    const clampedRange = Math.max(0.06, Math.min(1.0, fftRange));
    const maxFreq = Math.max(minFreq + 200.0, Math.min(nyquist * 0.92, 20000.0 * clampedRange));
    const logRatio = Math.log(maxFreq / minFreq);

    for (let i = 0; i < SPECTRUM_TEX_WIDTH; i++) {
      const t = i / (SPECTRUM_TEX_WIDTH - 1);
      const tPrev = Math.max(0, (i - 0.5) / (SPECTRUM_TEX_WIDTH - 1));
      const tNext = Math.min(1, (i + 0.5) / (SPECTRUM_TEX_WIDTH - 1));

      let freq: number;
      let freqPrev: number;
      let freqNext: number;

      if (logScale) {
        freq = minFreq * Math.exp(logRatio * t);
        freqPrev = minFreq * Math.exp(logRatio * tPrev);
        freqNext = minFreq * Math.exp(logRatio * tNext);
      } else {
        freq = minFreq + (maxFreq - minFreq) * t;
        freqPrev = minFreq + (maxFreq - minFreq) * tPrev;
        freqNext = minFreq + (maxFreq - minFreq) * tNext;
      }

      const exactBin = freq / binHz;
      const binStart = freqPrev / binHz;
      const binEnd = freqNext / binHz;
      const span = binEnd - binStart;

      let val = 0;
      if (span <= 1.25) {
        // Smooth Catmull-Rom cubic interpolation across low-frequency bins
        const b1 = Math.max(1, Math.min(binCount - 2, Math.floor(exactBin)));
        const frac = exactBin - b1;
        const p0 = this.linearBins[Math.max(1, b1 - 1)];
        const p1 = this.linearBins[b1];
        const p2 = this.linearBins[Math.min(binCount - 1, b1 + 1)];
        const p3 = this.linearBins[Math.min(binCount - 1, b1 + 2)];
        val = Math.max(0, catmullRom(p0, p1, p2, p3, frac));
      } else {
        // Peak-weighted envelope across multi-bin high-frequency intervals so sharp harmonics never alias out
        const i0 = Math.max(1, Math.floor(binStart));
        const i1 = Math.min(binCount - 1, Math.ceil(binEnd));
        let maxV = 0;
        let sumV = 0;
        let cnt = 0;
        for (let k = i0; k <= i1; k++) {
          const v = this.linearBins[k];
          if (v > maxV) maxV = v;
          sumV += v;
          cnt++;
        }
        const avgV = cnt > 0 ? sumV / cnt : 0;
        val = maxV * 0.72 + avgV * 0.28;
      }

      const prev = this.smoothedRow[i];
      const alpha = val > prev ? attackAlpha : releaseAlpha;
      const next = prev + (val - prev) * alpha;
      this.smoothedRow[i] = next;
      outRow[i] = next;
    }

    return this.smoothedBands;
  }

  public dispose(): void {
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.removeEventListener) {
      navigator.mediaDevices.removeEventListener('devicechange', this.handleDeviceChange);
    }
    this.stopMicTracks();
    this.audioEl.pause();
    this.audioEl.src = '';
    if (this.currentFileUrl) {
      URL.revokeObjectURL(this.currentFileUrl);
      this.currentFileUrl = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
  }
}
