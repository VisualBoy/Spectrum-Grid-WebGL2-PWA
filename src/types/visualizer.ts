export type AudioInputMode = 'mic' | 'file';

export enum SpectrumVisualMode {
  MirroredRainbow = 'mirrored-rainbow',
  LinearHeight = 'linear-height',
}

export interface VisualizerSettings {
  inputMode: AudioInputMode;
  selectedDeviceId: string;
  volume: number; // 0.0 - 3.0 (default 1.15)
  bassGain: number; // 0.0 - 2.5 (default 1.0)
  midGain: number; // 0.0 - 2.5 (default 1.0)
  hiGain: number; // 0.0 - 2.5 (default 1.0)
  logScale: boolean;
  muteInput: boolean;
  visualMode: SpectrumVisualMode;
  width: number; // 0.25 - 1.75 normalized slider -> world X width
  depth: number; // 0.25 - 1.75 normalized slider -> world Z depth
  fftRange: number; // 0.08 - 1.0
  speed: number; // 0.0 - 2.0
  extrusion: number; // 0.0 - 2.5
  tessellation: number; // 64 - 384 subdivisions
  bloomIntensity: number; // 0.0 - 2.0
  occluderTransparency: number; // 0.0 (opaque occluder) - 1.0 (fully transparent X-ray)
  pingPongPan: number; // 0.0 - 1.0 automatic horizontal ping-pong panning
  brownianOrbit: number; // 0.0 - 1.0 automatic Brownian yaw sway & distance breathing
  pingPongRange: number; // 0.1 - 2.0 pan excursion multiplier
  pingPongSpeed: number; // 0.1 - 2.0 pan oscillation frequency multiplier
  pingPongScaleX: number; // 0.0 - 2.0 horizontal right pan multiplier
  pingPongScaleY: number; // 0.0 - 2.0 vertical up pan multiplier
  pingPongScaleZ: number; // 0.0 - 2.0 forward/depth pan multiplier
  brownianRange: number; // 0.1 - 2.0 Brownian displacement range multiplier
  brownianSpeed: number; // -1.0 - +1.0 Brownian noise evolution speed & direction
  brownianOctaves: number; // 0 - 3 Simplex FBM octave count
  brownianScaleX: number; // 0 - 360 degrees pitch rotation around view
  brownianScaleY: number; // 0 - 360 degrees yaw orbit around spectrum grid
  brownianScaleZ: number; // 0 - 360 degrees roll rotation around view direction
}

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
}

export interface FilePlaybackState {
  fileName: string | null;
  isPlaying: boolean;
  duration: number;
  loop: boolean;
}

export interface BandLevels {
  bass: number;
  mid: number;
  hi: number;
}

export const DEFAULT_SETTINGS: VisualizerSettings = {
  inputMode: 'mic',
  selectedDeviceId: '',
  volume: 1.15,
  bassGain: 1.0,
  midGain: 1.0,
  hiGain: 1.0,
  logScale: true,
  muteInput: true,
  visualMode: SpectrumVisualMode.MirroredRainbow,
  width: 0.62,
  depth: 0.78,
  fftRange: 0.68,
  speed: 0.72,
  extrusion: 0.65,
  tessellation: 224,
  bloomIntensity: 0.75,
  occluderTransparency: 0.35,
  pingPongPan: 0.0,
  brownianOrbit: 0.0,
  pingPongRange: 1.0,
  pingPongSpeed: 1.0,
  pingPongScaleX: 1.0,
  pingPongScaleY: 0.0,
  pingPongScaleZ: 0.0,
  brownianRange: 1.0,
  brownianSpeed: 0.5,
  brownianOctaves: 2,
  brownianScaleX: 45,
  brownianScaleY: 120,
  brownianScaleZ: 25,
};
