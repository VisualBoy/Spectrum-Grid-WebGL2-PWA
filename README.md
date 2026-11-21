# SPECTRUM GRID

**SPECTRUM GRID** is a real-time, audioreactive 3D Fast Fourier Transform (FFT) waterfall visualizer built in pure **WebGL2** and the **Web Audio API**. Inspired by Visualboy's original DirectX 11 *Audio Spectrum Grid*, it streams live frequency data into a scrolling floating-point GPU displacement texture to sculpt a luminous 3D wireframe terrain at 60+ FPS.

**Live Demo:** [https://glitchlab.xyz/app/spectrum-grid/](https://glitchlab.xyz/app/spectrum-grid/)

![SPECTRUM GRID WebGL2 Preview](public/assets/aistudio/image_45748005.png)

---

## Features

- **Pure WebGL2 Displacement Engine (`#version 300 es`)**
  - Zero external 3D scene-graph dependencies.
  - Uses a hardware-filtered `R16F` 2D ring-buffer texture (`512 × 256`) updated one row per step via `texSubImage2D` with sub-texel fractional phase interpolation for jitter-free Z-scrolling at any speed.
  - Pure quad wireframe topology (horizontal X-ridges + longitudinal Z-trails with zero diagonal triangle clutter).
- **Continuous Translucent Terrain Occlusion**
  - Two-stage disjoint depth-buffered rendering (`LEQUAL` front ridges + `GREATER` occluded ridges behind foreground hills) lets you dial cleanly between **0% solid dark silhouettes**, **partial translucent mountains**, and **100% X-ray holographic wireframe**.
- **Multi-Pass HDR Gaussian Bloom & Spectral Tone Mapping**
  - Offscreen floating-point framebuffer (`RGBA16F` with automatic `RGBA8` fallback), soft-knee bright-pass downsampling, separable 9-tap bilinear Gaussian blur across half- and quarter-resolution targets, and chromaticity-preserving HDR tone mapping.
- **High-Precision Web Audio FFT Pipeline**
  - 4096-sample floating-point FFT (`getFloatFrequencyData`) with Catmull-Rom cubic interpolation across low bass bins and peak-weighted envelopes across high-frequency intervals.
  - Smooth log-frequency 3-band EQ sensitivity crossovers (**Bass**, **Mid**, **Hi**) combined directly into the live vertical level meters.
- **Dual Audio Input Modes**
  - **Microphone / Line-In / Loopback**: Enumerates hardware audio input devices with raw uncompressed musical capture (`echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`) and feedback-safe speaker muting (`Mute input`).
  - **Local Audio Files**: Upload or drag-and-drop `MP3`, `WAV`, `OGG`, `FLAC`, `M4A`, or `AAC` tracks with built-in play/pause, loop, and scrub controls.
- **Switchable Spectrum & Color Modes**
  - **Mirrored Rainbow**: Center-symmetric FFT mapping (`Bass` on outer red/orange flanks → `Mid` on emerald flanks → `Hi` in the cyan/violet center) with peak and slope HDR intensification.
  - **Linear + Height**: Left-to-right frequency layout where vertical peak extrusion drives luminance and spectral color shifts.
- **Damped 3D Mouse & Touch Orbit Camera**
  - Smooth exponential damping across spherical azimuth, polar elevation, zoom distance, and 3D pan target, with dedicated non-passive touchscreen slider locking so finger drags adjust sliders cleanly without panning the UI.
- **Procedural Auto Motion with Klak `SmoothFollow` (`Ping-Pong Pan` & `Brownian Orbit`)**
  - View-relative horizontal ping-pong panning (`X / Y / Z`) and full `0°–360°` 3D quaternion **Brownian Orbit** (World-Y azimuth, Local-X pitch, View-Z roll, and subtle radial breathing) driven by `0–3` octave Simplex FBM noise—or endless linear 360° rotation at `0 (Linear)`—with reversible `-1.00x .. 0 .. +1.00x` speed and a `DampedSpring` Smooth Follow solver layered cleanly over manual orbiting.
- **Installable Offline-Ready PWA**
  - Full Progressive Web App support (`vite-plugin-pwa` + Workbox service worker) with offline asset/font caching, desktop & mobile `standalone` app windowing, Android maskable + iOS touch icons, and an in-app **Install App** button.

---

## Camera & Keyboard Controls

| Input / Shortcut | Action |
| :--- | :--- |
| **Left-Drag** (or 1-finger touch) | Orbit 3D camera around the spectrum grid |
| **Scroll Wheel** (or 2-finger pinch) | Zoom camera in / out |
| **Right / Middle-Drag** (or `Shift` + Left-Drag) | Pan camera target horizontally and vertically |
| **Double-Click Canvas** (or **Reset View**) | Smoothly return camera to default perspective |
| **`H` Key** (or top-right **Gear Icon**) | Hide / show the HUD for clean full-screen VJ projection |
| **`Space` Key** | Play / pause loaded local audio file |
| **Drag & Drop Audio File** | Switch to Audio File mode and immediately visualize track |
| **Double-Click Any Slider / Band Meter** | Reset that parameter to its default value |

---

## Settings HUD Reference

- **Microphone / Audio File**: Switch between live hardware audio inputs (microphones, audio interfaces, loopback channels) and local audio file playback.
- **Bass / Mid / Hi Vertical Meter-Sliders**: Live 60 FPS frequency band meters overlaid with interactive vertical border-bar sensitivity sliders (`0% – 200%`, default `100%`). Drag vertically or scroll over each box to boost or cut individual bands.
- **Volume**: Master visual input gain (`0% – 100%` mapped to `0.0× – 3.0×`).
- **Log Scale**: Toggles logarithmic human-hearing frequency distribution vs. linear FFT bin spacing.
- **Mute input**: Silences speaker monitoring (`MonitorGainNode = 0`) while keeping the FFT visualizer active at full sensitivity—ideal for preventing microphone feedback loops.
- **Mirrored Rainbow / Linear + Height**: Switches frequency symmetry and HDR color palette modes in real time across the entire waterfall history.
- **Width / Depth**: Scales the physical 3D world width (X) and waterfall history depth (Z) of the terrain.
- **FFT Range**: Adjusts the upper frequency cutoff (`1.6 kHz – 20.0 kHz`) to zoom into active musical harmonics.
- **Speed**: Controls waterfall Z-scroll velocity (`0` freezes scrolling while keeping the front row live).
- **Extrusion**: Controls vertical Y-displacement amplitude of spectral peaks.
- **Tessellation**: Dynamically rebuilds grid subdivision resolution (`64 – 352`) without clearing audio waterfall history.
- **Bloom Intensity**: Controls multi-scale HDR Gaussian glow strength in the final composite pass.
- **Occluder Transparency**: Controls how strongly foreground ridges occlude wireframe lines behind them (`0%` opaque silhouette to `100%` full see-through wireframe).
- **Auto Motion — Ping-Pong Pan (`0% – 100%`)**: Sweeps the camera smoothly along its live horizontal screen-right axis (`X`) relative to your current heading, with `DampedSpring` return when slid back to `0%`.
- **Auto Motion — Brownian Orbit (`0% – 100%`)**: Orbits and tilts the camera continuously around the spectrum grid centered on your active look point using 2D Simplex Fractional Brownian Motion (`Octaves 1–3`) or endless linear rotation (`Octaves = 0`).
- **Auto Motion — Collapsible `Tune` Drawer**: Compact, color-coded sub-sliders for **Pan Range**, **Pan Speed**, **Pan X / Y / Z Scale**, **Brownian Range**, centered bipolar **Brownian Speed** (`-1.00x` reverse · `0` pause · `+1.00x` forward), **Noise Octaves (`0–3`)**, and **`0°–360°` Rotate X (Pitch) / Y (Orbit) / Z (Roll)** bounds.

---

## Project Structure

```text
src/
├── audio/
│   └── AudioEngine.ts         # Web Audio context, device/file routing, 4096-FFT resampler & 3-band EQ
├── components/
│   ├── BandMeterSlider.tsx    # Live 60 FPS vertical meter + touch-safe border-bar sensitivity slider
│   ├── FillBarSlider.tsx      # Horizontal/bipolar drag, touch & wheel scrub slider with double-click/tap reset
│   ├── OfflineIndicator.tsx   # Subtle offline readiness indicator when running disconnected
│   ├── PWAInstallButton.tsx   # Cross-platform PWA installation prompt & iOS Safari helper
│   └── SettingsHud.tsx        # Toggleable cyan SETTINGS HUD, Auto Motion Tune drawer & FPS overlay
├── hooks/
│   ├── useOnlineStatus.ts     # Reactive browser online/offline state hook
│   └── usePWAInstall.ts       # beforeinstallprompt, standalone & platform detection hook
├── types/
│   └── visualizer.ts          # Visualizer state interfaces, enums & default parameters
├── webgl/
│   ├── OrbitCamera.ts         # Zero-GC damped spherical/quaternion 3D orbit, Ping-Pong & Brownian camera
│   ├── proceduralMotion.ts    # Klak-inspired DampedSpring SmoothFollow, 2D Simplex FBM & quaternion math
│   ├── SpectrumRenderer.ts    # Pure WebGL2 VAO/FBO manager, R16F waterfall ring-buffer & bloom passes
│   └── shaders.ts             # Custom #version 300 es GLSL vertex, wireframe, occluder & bloom shaders
├── App.tsx                    # Lifecycle orchestration, animation loop & drag-and-drop handler
├── index.css                  # Tailwind CSS v4, touch-lock & typography configuration
└── main.tsx                   # Application entry point & service worker registration
```

---

## Getting Started

### Prerequisites
- Node.js 18+ (or Bun)
- A modern browser with **WebGL 2.0** and **Web Audio API** support

### Installation & Development

```bash
# Install dependencies
npm install

# Start development server on http://localhost:3000
npm run dev
```

### Type-Checking & Production Build

```bash
# Run TypeScript type check
npm run lint

# Build production bundle into dist/
npm run build
```

---

## Credits

Concept, visual direction, and original DirectX 11 *Audio Spectrum Grid* by **© Visualboy**.
