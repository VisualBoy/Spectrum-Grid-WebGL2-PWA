<div align="center">

# SPECTRUM GRID

![GLSL WebGL2](https://img.shields.io/badge/GLSL-WebGL2-orange)
![Static Badge](https://img.shields.io/badge/PWA-Rady-green)
![Web Audio API](https://img.shields.io/badge/WebAudio-API-violet)


**Real-time, audioreactive 3D FFT waterfall visualizer built in pure WebGL2 and the Web Audio API for streams live frequency data into a scrolling floating-point GPU displacement texture to sculpt a scrolling 3D wireframe terrain at 60+ FPS**

![Static Badge](https://img.shields.io/badge/demo-SPECTRUM%20GRID-blue?style=for-the-badge&logo=labex&link=https%3A%2F%2Fglitchlab.xyz%2Fapp%2Fspectrum-grid%2F)



<img width="1800" height="960" alt="SPECTRUM GRID Preview" src="https://github.com/user-attachments/assets/a37220ea-ad1b-4fc7-8396-dc0d3dbcad9e" />

</div>


## ✨ Key Features

### 🎨 Graphics & Rendering Engine
- **Pure WebGL2 Displacement Engine (`#version 300 es`)**: Built with zero external 3D scene-graph dependencies. Uses a hardware-filtered `R16F` 2D ring-buffer texture (`512 × 256`) updated one row per step via `texSubImage2D` with sub-texel fractional phase interpolation for jitter-free Z-scrolling at any speed.
- **Clean Quad Wireframe Topology**: Renders pure horizontal X-ridges and longitudinal Z-trails with zero diagonal triangle clutter.
- **Continuous Translucent Terrain Occlusion**: Two-stage disjoint depth-buffered rendering (`LEQUAL` front ridges + `GREATER` occluded ridges) lets you smoothly dial between **0% solid dark silhouettes**, **partial translucent mountains**, and **100% X-ray holographic wireframe**.
- **Multi-Pass HDR Gaussian Bloom & Tone Mapping**: Offscreen floating-point framebuffer (`RGBA16F` with automatic `RGBA8` fallback), soft-knee bright-pass downsampling, separable 9-tap bilinear Gaussian blur across half- and quarter-resolution targets, and chromaticity-preserving HDR tone mapping.
- **Switchable Spectrum & Color Modes**:
  - **Mirrored Rainbow**: Center-symmetric FFT mapping (*Bass* on outer red/orange flanks → *Mid* on emerald flanks → *Hi* in the cyan/violet center) with peak and slope HDR intensification.
  - **Linear + Height**: Left-to-right frequency layout where vertical peak extrusion drives luminance and spectral color shifts.

### 🔊 Audio & Camera Pipeline
- **High-Precision Web Audio FFT Pipeline**: 4096-sample floating-point FFT (`getFloatFrequencyData`) with Catmull-Rom cubic interpolation across low bass bins and peak-weighted envelopes across high-frequency intervals, paired with smooth log-frequency 3-band EQ crossovers (**Bass**, **Mid**, **Hi**).
- **Dual Audio Input Modes**:
  - **Microphone / Line-In / Loopback**: Hardware input device selection with raw uncompressed musical capture (`echoCancellation`, `noiseSuppression`, and `autoGainControl` disabled) and feedback-safe speaker muting (**Mute input**).
  - **Local Audio Files**: Upload or drag-and-drop `MP3`, `WAV`, `OGG`, `FLAC`, `M4A`, or `AAC` tracks with built-in play/pause, loop, and scrub controls.
- **Damped 3D Mouse & Touch Orbit Camera**: Exponential damping across spherical azimuth, polar elevation, zoom distance, and 3D pan target, featuring non-passive touchscreen slider locking so finger drags adjust controls cleanly without panning the UI.
- **Procedural Auto Motion (`Ping-Pong Pan` & `Brownian Orbit`)**: View-relative horizontal panning (`X / Y / Z`) and `0°–360°` 3D quaternion **Brownian Orbit** driven by `0–3` octave Simplex FBM noise (or endless linear 360° rotation at `0`), featuring reversible `-1.00x .. +1.00x` speed and a Klak `DampedSpring` Smooth Follow solver layered cleanly over manual orbiting.
- **Installable Offline-Ready PWA**: Full Progressive Web App support (`vite-plugin-pwa` + Workbox) with offline asset/font caching, desktop & mobile `standalone` windowing, and an in-app **Install App** prompt.

---

## 🎮 Camera & Keyboard Controls

| Input / Shortcut | Action |
| :--- | :--- |
| **Left-Drag** *(or 1-finger touch)* | Orbit 3D camera around the spectrum grid |
| **Scroll Wheel** *(or 2-finger pinch)* | Zoom camera in / out |
| **Right / Middle-Drag** *(or `Shift` + Left-Drag)* | Pan camera target horizontally and vertically |
| **Double-Click Canvas** *(or **Reset View**)* | Smoothly return camera to default perspective |
| **`H` Key** *(or top-right **Gear Icon**)* | Toggle HUD visibility for clean full-screen VJ projection |
| **`Space` Key** | Play / pause loaded local audio file |
| **Drag & Drop Audio File** | Switch to Audio File mode and immediately visualize track |
| **Double-Click Any Slider / Meter** | Reset that parameter to its default value |

---

## 🎛️ Settings Panel Reference

### Audio Parameters

<img align="right" width="234" height="300" alt="Audio Parameters Panel" src="https://github.com/user-attachments/assets/4018a6ea-d1bb-4461-9dc8-e9666d58024a" />

- **Microphone / Audio File**: Switch between live hardware audio inputs (microphones, audio interfaces, loopback channels) and local audio playback.
- **Bass / Mid / Hi Vertical Meter-Sliders**: Live 60 FPS frequency band meters overlaid with interactive vertical border-bar sensitivity sliders (`0% – 200%`, default `100%`). Drag vertically or scroll over each box to boost or cut bands.
- **Volume**: Master visual input gain (`0% – 100%` mapped to `0.0× – 3.0×`).
- **Log Scale**: Toggles logarithmic human-hearing frequency distribution vs. linear FFT bin spacing.
- **Mute input**: Silences speaker monitoring (`MonitorGainNode = 0`) while keeping the visualizer active at full sensitivity—ideal for preventing microphone feedback loops.
- **Mirrored Rainbow / Linear + Height**: Switches frequency symmetry and HDR color palette modes in real time across the entire waterfall history.

<br clear="right"/>

### Spectrum-Grid Parameters

<img align="right" width="266" height="300" alt="Spectrum-Grid Parameters Panel" src="https://github.com/user-attachments/assets/a06a8900-654d-48ef-a6c7-29b75c442645" />

- **Width / Depth**: Scales the physical 3D world width (`X`) and waterfall history depth (`Z`) of the terrain.
- **FFT Range**: Adjusts the upper frequency cutoff (`1.6 kHz – 20.0 kHz`) to zoom into active musical harmonics.
- **Speed**: Controls waterfall Z-scroll velocity (`0` freezes scrolling while keeping the front row live).
- **Extrusion**: Controls vertical Y-displacement amplitude of spectral peaks.
- **Tessellation**: Dynamically rebuilds grid subdivision resolution (`64 – 352`) without clearing audio waterfall history.
- **Bloom Intensity**: Controls multi-scale HDR Gaussian glow strength in the final composite pass.
- **Occluder Transparency**: Controls how strongly foreground ridges occlude wireframe lines behind them (`0%` opaque silhouette to `100%` full see-through wireframe).

<br clear="right"/>

### Motion Parameters

<img align="right" width="244" height="300" alt="Motion Parameters Panel" src="https://github.com/user-attachments/assets/3f65d487-d85a-4da8-a485-4efa0e712fd3" />

- **Ping-Pong Pan (`0% – 100%`)**: Sweeps the camera smoothly along its live horizontal screen-right axis (`X`) relative to your current heading, with `DampedSpring` return when slid back to `0%`.
- **Brownian Orbit (`0% – 100%`)**: Orbits and tilts the camera continuously around the active look point using 2D Simplex Fractional Brownian Motion (`Octaves 1–3`) or endless linear rotation (`Octaves = 0`).
- **Collapsible `Tune` Drawer**: Compact, color-coded sub-sliders for **Pan Range**, **Pan Speed**, **Pan X / Y / Z Scale**, **Brownian Range**, centered bipolar **Brownian Speed** (`-1.00x` reverse · `0` pause · `+1.00x` forward), **Noise Octaves (`0–3`)**, and **`0°–360°` Rotate X (Pitch) / Y (Orbit) / Z (Roll)** bounds.

<br clear="right"/>

---

## 📁 Project Structure

```text
src/
├── audio/
│   └── AudioEngine.ts         # Web Audio context, device/file routing, 4096-FFT resampler & 3-band EQ
├── components/
│   ├── BandMeterSlider.tsx    # Live 60 FPS vertical meter + touch-safe border-bar sensitivity slider
│   ├── FillBarSlider.tsx      # Horizontal/bipolar drag, touch & wheel scrub slider with double-tap reset
│   ├── OfflineIndicator.tsx   # PWA offline status badge and install prompt handler
│   └── SettingsPanel.tsx      # Collapsible HUD drawer for Audio, Grid, and Auto Motion controls
├── render/
│   ├── SpectrumRenderer.ts    # WebGL2 engine, R16F ring-buffer texture, depth occlusion & HDR bloom
│   └── shaders/               # GLSL 300 es vertex/fragment shaders (displacement, blur, tone mapping)
├── camera/
│   └── OrbitMotionCamera.ts   # Damped spherical orbit camera + Klak SmoothFollow & Simplex FBM motion
└── App.tsx                    # Main application state, keyboard/drop listeners & render loop
```

---

## 🚀 Getting Started

```bash
# Install dependencies
npm install

# Start local development server
npm run dev

# Build production PWA bundle
npm run build
```
