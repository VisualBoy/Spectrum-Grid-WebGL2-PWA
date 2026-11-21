# Changelog

All notable changes to **SPECTRUM GRID** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.4.0] - 2026-11-20

### Added
- **Live Demo Deployment**: Published live interactive build at [https://glitchlab.xyz/app/spectrum-grid/](https://glitchlab.xyz/app/spectrum-grid/).
- **Automatic Camera Motion Sliders (`Ping-Pong Pan` & `Brownian Orbit`)**: Added two POV-relative procedural camera sliders layered smoothly on top of manual mouse/touch orbiting using a zero-GC Klak `DampedSpring` **Smooth Follow** solver (`proceduralMotion.ts`).
- **Mouse-Matched 3D Brownian Quaternion Orbit (`0°–360°`)**: Implemented `YawY * PitchX * RollZ` quaternion orbit composition centered on the active look-at target and view direction—matching left-drag mouse orbiting for **Rotate X (Pitch)** and **Rotate Y (Orbit)** plus view-axis **Rotate Z (Roll)** and subtle distance breathing without gimbal lock.
- **Endless Linear Rotation Mode (`Noise Octaves = 0`)**: Added a `Noise Octaves` (`0–3`) slider where `0 (Linear)` transitions smoothly into continuous endless 360° rotation with `2π`-synchronized spring wrapping for shortest-path settling.
- **Bipolar Speed Direction (`-1.00x .. 0 .. +1.00x`)**: Upgraded `FillBarSlider` to render center-zero bipolar fills so `Brownian Speed` can smoothly slow, pause at `0`, or reverse rotation direction.
- **Color-Coded Collapsible `Tune` Drawer & 3-Axis Pan Scaling**: Added thinner (`21px`) color-coded tuning sliders for **Pan Range**, **Pan Speed**, **Pan X / Y / Z Scale**, **Brownian Range**, **Brownian Speed**, **Noise Octaves**, and **Rotate X / Y / Z (`0°–360°`)**.

---

## [1.3.1] - 2026-10-27

### Fixed
- **Touchscreen Slider & Scroll Isolation**: Added `touch-action: none`, `overscroll-behavior: none`, and non-passive native `touchstart`/`touchmove`/`touchend` handlers (with double-tap reset) across `FillBarSlider`, `BandMeterSlider`, and the audio seek bar so dragging sliders on touchscreens adjusts values cleanly without panning or dragging the UI.

---

## [1.3.0] - 2026-10-27

### Added
- **Progressive Web App (PWA) Support**: Configured `vite-plugin-pwa` with automatic service worker precaching, offline Google Fonts runtime caching, and a compliant Web App Manifest (`SpectrumGrid`, `display: standalone`).
- **Custom Multi-Resolution App Icons**: Generated brand SVG (`icon.svg`), `192×192` and `512×512` PNG icons, safe-zone padded `512×512` Android maskable icon (`pwa-maskable-512x512.png`), and `180×180` iOS `apple-touch-icon.png`.
- **In-App Install Prompt & Offline Indicator**: Added `PWAInstallButton` in the top-right HUD (supporting Chromium/Android native `beforeinstallprompt`, iOS Safari home-screen guide, and standalone tab helper) alongside `OfflineIndicator` for offline live performance readiness.

---

## [1.2.0] - 2026-10-23

### Added
- **Interactive Bass / Mid / Hi Vertical Sensitivity Sliders**: Upgraded the three live vertical level meters into interactive vertical sliders (`0% – 200%`, unity at `100%`) featuring dual illuminated side border-bars, a horizontal threshold crossbar, scroll-wheel fine-tuning, hover/drag percentage readouts, and double-click reset.
- **Smooth 3-Band FFT EQ Crossovers**: Added continuous log-frequency sensitivity shaping (`computeBandSensitivity`) across Bass (`< 250 Hz`), Mid (`250 Hz – 2.6 kHz`), and Hi (`> 2.6 kHz`) in `AudioEngine` so band adjustments sculpt both the live level meters and 3D terrain ridges without step discontinuities.

---

## [1.1.0] - 2026-10-23

### Added
- **Bloom Intensity Slider**: Added real-time control (`0% – 100%`) over multi-scale HDR Gaussian bloom strength in the final composite shader.
- **Occluder Transparency Slider**: Added continuous control (`0% – 100%`) over foreground ridge occlusion using a two-stage disjoint depth-test pipeline (`LEQUAL` front wireframe pass + `GREATER` attenuated behind-terrain wireframe pass paired with `u_occluderOpacity` on the terrain silhouette).

### Changed
- **Horizon & Quiet-Floor Shader Curves**: Refined horizon distance attenuation (`smoothstep(1.0, 0.3, a_uv.y)`), low-signal noise floor gating (`quietFactor`), spectral tone-mapping shoulder compression, waterfall scroll speed scaling (`120 rows/sec`), and extended vertical camera pan range.
- **Compact HUD Spacing**: Tuned vertical spacing inside the right-side `SETTINGS` panel so all geometry, FFT, and post-processing sliders fit cleanly within standard desktop viewports.

---

## [1.0.0] - 2026-10-23

### Added
- **Pure WebGL2 Displacement Waterfall Engine**: Implemented custom `#version 300 es` GLSL shaders, hardware-filtered `R16F` ring-buffer waterfall texture (`512 × 256`), dynamic quad wireframe + depth-occluder VAO generation (`Tessellation`), and WebGL context loss/restore recovery.
- **Multi-Pass Separable HDR Bloom**: Implemented `RGBA16F` offscreen rendering, 4-tap anti-shimmer bright-pass extraction, 9-tap hardware-bilinear Gaussian blur across half- and quarter-resolution FBOs, and chromaticity-preserving tone mapping.
- **Web Audio 4096-FFT Analyzer & Input Routing**: Added live Microphone / Line-In / Loopback hardware device enumeration and switching, local audio file upload and full-window drag-and-drop (`MP3`, `WAV`, `OGG`, `FLAC`, `M4A`, `AAC`) with transport controls, `Log Scale` / linear frequency resampling, and feedback-safe `Mute input` speaker isolation.
- **Switchable Visual Modes**: Added real-time toggle between **Mirrored Rainbow** (center-symmetric horizontal rainbow spectrum) and **Linear + Height** (left-to-right FFT with height-driven brightness).
- **Damped 3D Orbit Camera**: Implemented zero-GC perspective/view matrix math with mouse and touch orbit, scroll/pinch zoom, right-drag pan, and double-click camera reset.
- **Classic Cyan Settings HUD**: Recreated the translucent cyan-bordered Visualboy `SETTINGS` overlay with live 60 FPS `Bass` / `Mid` / `Hi` meters, `Volume` bar, parameter fill-bar sliders, green tabular `FPS` counter, and `H` / gear-button full-screen toggle.

### Fixed
- **GLSL ES 3.00 Uniform Precision Matching**: Matched `precision highp int;` declarations across all vertex and fragment shaders to ensure cross-stage uniform compatibility for `u_visualMode`.
