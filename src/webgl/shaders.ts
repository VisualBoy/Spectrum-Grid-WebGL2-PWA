export const GRID_VERTEX_SHADER = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec2 a_uv;

uniform mat4 u_viewProj;
uniform sampler2D u_dispTex;
uniform float u_writeRow;
uniform float u_fractPhase;
uniform float u_historyRows;
uniform float u_worldWidth;
uniform float u_worldDepth;
uniform float u_extrusion;
uniform int u_visualMode; // 0 = Mirrored X-Rainbow, 1 = Linear Left-to-Right + Height Glow

out vec2 v_uv;
out float v_freqU;
out float v_rawAmp;
out float v_height;
out float v_slope;
out float v_depthFade;

float sampleWaterfall(float freqU, float gridV) {
  float usableRows = u_historyRows - 4.0;
  float rowCoord = u_writeRow + u_fractPhase - gridV * usableRows - 1.5;
  float texY = (mod(rowCoord + u_historyRows * 4.0, u_historyRows) + 0.5) / u_historyRows;
  float texX = clamp(freqU, 0.002, 0.998);

  // Subtle 3-tap horizontal smoothing for sleek organic ridge silhouettes
  float dx = 1.0 / 512.0;
  float c = texture(u_dispTex, vec2(texX, texY)).r;
  float l = texture(u_dispTex, vec2(clamp(texX - dx, 0.002, 0.998), texY)).r;
  float r = texture(u_dispTex, vec2(clamp(texX + dx, 0.002, 0.998), texY)).r;
  return 0.22 * l + 0.56 * c + 0.22 * r;
}

void main() {
  v_uv = a_uv;

  // Map grid X (0..1) to normalized FFT frequency coordinate (0..1)
  float freqU = (u_visualMode == 0)
    ? (1.0 - abs(a_uv.x * 2.0 - 1.0))
    : a_uv.x;

  v_freqU = freqU;

  // Attenuate far horizon smoothly so distant waves dissolve into pitch black
  float horizonFade = smoothstep(1.0, 0.3, a_uv.y);
  // Subtle front-lip taper so entry row never pops abruptly
  float frontPolish = mix(0.88, 1.0, smoothstep(0.0, 0.035, a_uv.y));
  v_depthFade = horizonFade;

  float amp = sampleWaterfall(freqU, a_uv.y) * horizonFade * frontPolish;
  // Estimate local slope along X and Z for incandescent ridge-edge glow
  float ampDx = sampleWaterfall(clamp(freqU + 0.006, 0.0, 1.0), a_uv.y) * horizonFade;
  float ampDz = sampleWaterfall(freqU, min(1.0, a_uv.y + 0.012)) * horizonFade;

  v_rawAmp = amp;
  float height = amp * u_extrusion;
  v_height = height;
  v_slope = clamp((abs(amp - ampDx) * 18.0 + abs(amp - ampDz) * 12.0) * (0.35 + u_extrusion * 0.045), 0.0, 2.5);

  float worldX = (a_uv.x - 0.5) * u_worldWidth;
  // Grid extends from front (+0.42 * depth) back into negative Z (-0.58 * depth)
  float worldZ = (0.42 - a_uv.y) * u_worldDepth;

  gl_Position = u_viewProj * vec4(worldX, height, worldZ, 1.0);
}
`;

export const GRID_OCCLUDER_FRAG_SHADER = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
in float v_freqU;
in float v_rawAmp;
in float v_height;
in float v_slope;
in float v_depthFade;

uniform int u_visualMode;
uniform float u_occluderOpacity;

out vec4 fragColor;

vec3 spectrumRainbow(float t) {
  // Authentic DX11 Spectrum Grid palette:
  // 0.0 Red -> 0.16 Orange -> 0.30 Yellow -> 0.48 Green -> 0.72 Cyan -> 0.87 Blue -> 1.0 Violet/Magenta
  vec3 c0 = vec3(1.00, 0.08, 0.02);
  vec3 c1 = vec3(1.00, 0.45, 0.02);
  vec3 c2 = vec3(0.98, 0.94, 0.08);
  vec3 c3 = vec3(0.06, 0.96, 0.22);
  vec3 c4 = vec3(0.04, 0.90, 1.00);
  vec3 c5 = vec3(0.18, 0.35, 1.00);
  vec3 c6 = vec3(0.82, 0.16, 1.00);

  if (t < 0.16) return mix(c0, c1, t / 0.16);
  if (t < 0.31) return mix(c1, c2, (t - 0.16) / 0.15);
  if (t < 0.50) return mix(c2, c3, (t - 0.31) / 0.19);
  if (t < 0.73) return mix(c3, c4, (t - 0.50) / 0.23);
  if (t < 0.87) return mix(c4, c5, (t - 0.73) / 0.14);
  return mix(c5, c6, clamp((t - 0.87) / 0.13, 0.0, 1.0));
}

void main() {
  vec3 tint = (u_visualMode == 0)
    ? spectrumRainbow(v_freqU)
    : spectrumRainbow(clamp(1.0 - v_rawAmp * 0.85, 0.0, 1.0));

  // Solid dark silhouette body with subtle valley ambient glow scaled by occluder opacity
  float sheen = clamp(v_rawAmp * 0.045, 0.0, 0.06) * v_depthFade;
  float alpha = clamp(u_occluderOpacity, 0.0, 1.0) * mix(0.85, 1.0, v_depthFade);
  fragColor = vec4(tint * sheen, alpha);
}
`;

export const GRID_WIRE_FRAG_SHADER = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
in float v_freqU;
in float v_rawAmp;
in float v_height;
in float v_slope;
in float v_depthFade;

uniform int u_visualMode;
uniform float u_wireOpacityScale;

out vec4 fragColor;

vec3 spectrumRainbow(float t) {
  vec3 c0 = vec3(1.00, 0.07, 0.02);
  vec3 c1 = vec3(1.00, 0.46, 0.02);
  vec3 c2 = vec3(1.00, 0.95, 0.08);
  vec3 c3 = vec3(0.05, 0.98, 0.20);
  vec3 c4 = vec3(0.04, 0.92, 1.00);
  vec3 c5 = vec3(0.18, 0.34, 1.00);
  vec3 c6 = vec3(0.84, 0.15, 1.00);

  if (t < 0.16) return mix(c0, c1, t / 0.16);
  if (t < 0.31) return mix(c1, c2, (t - 0.16) / 0.15);
  if (t < 0.50) return mix(c2, c3, (t - 0.31) / 0.19);
  if (t < 0.73) return mix(c3, c4, (t - 0.50) / 0.23);
  if (t < 0.87) return mix(c4, c5, (t - 0.73) / 0.14);
  return mix(c5, c6, clamp((t - 0.87) / 0.13, 0.0, 1.0));
}

vec3 linearHeightPalette(float freqU, float energy) {
  // Base calm grid: deep violet-cobalt-cyan across left-to-right frequencies,
  // shifting into luminous cyan -> emerald -> gold -> hot crimson/white as height rises
  vec3 quietBase = mix(vec3(0.32, 0.16, 0.85), vec3(0.06, 0.62, 0.95), freqU);
  vec3 midGlow = mix(vec3(0.05, 0.95, 0.82), vec3(0.18, 1.00, 0.35), clamp(energy * 1.2, 0.0, 1.0));
  vec3 highPeak = mix(vec3(1.00, 0.78, 0.08), vec3(1.00, 0.18, 0.06), clamp((energy - 0.45) * 1.6, 0.0, 1.0));

  vec3 col = mix(quietBase, midGlow, smoothstep(0.05, 0.42, energy));
  col = mix(col, highPeak, smoothstep(0.42, 0.92, energy));
  return col;
}

void main() {
  float edgeFade = smoothstep(0.0, 0.02, v_uv.x) * smoothstep(1.0, 0.98, v_uv.x);
  float visibility = v_depthFade * mix(0.65, 1.0, edgeFade);

  vec3 color;
  if (u_visualMode == 0) {
    // Mode 0: Mirrored X-Rainbow with HDR peak & ridge intensification
    vec3 baseRainbow = spectrumRainbow(v_freqU);
    float quietFactor = smoothstep(0.0, 0.24, v_rawAmp); // Attenua se l'audio è basso
    float baseLum = (0.12 + 1.5 * pow(clamp(v_rawAmp, 0.0, 1.4), 0.85) + 0.4 * v_slope) * quietFactor;
    vec3 hotCore = vec3(1.0, 0.98, 1.0) * pow(clamp(v_rawAmp - 0.48, 0.0, 1.0), 1.8) * 0.8;
    color = (baseRainbow * baseLum + hotCore) * visibility;
  } else {
    // Mode 1: Left-to-right FFT with height-based brightness & spectral glow
    float energy = clamp(v_rawAmp * 1.1, 0.0, 1.35);
    vec3 baseCol = linearHeightPalette(v_freqU, energy);
    float quietFactor = smoothstep(0.0, 0.24, energy);
    float brightness = (0.12 + 2.0 * pow(energy, 1.2) + 0.5 * v_slope) * quietFactor;
    vec3 hotCore = vec3(1.0, 0.96, 0.92) * pow(clamp(energy - 0.55, 0.0, 1.0), 1.7) * 0.8;
    color = (baseCol * brightness + hotCore) * visibility;
  }

  // Dynamic distance opacity scaled by front vs occluded wireframe pass
  float alpha = mix(0.7, 1.0, v_depthFade) * u_wireOpacityScale;
  fragColor = vec4(color, alpha);
}
`;

export const FULLSCREEN_VERT_SHADER = `#version 300 es
precision highp float;
precision highp int;

out vec2 v_uv;

void main() {
  vec2 pos = vec2(
    (gl_VertexID == 1) ? 3.0 : -1.0,
    (gl_VertexID == 2) ? 3.0 : -1.0
  );
  v_uv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

export const BRIGHT_PASS_FRAG_SHADER = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
uniform sampler2D u_sceneTex;
uniform vec2 u_texelSize;

out vec4 fragColor;

void main() {
  // 4-tap box downsample filter to eliminate sub-pixel line shimmer in bloom
  vec2 o = u_texelSize * 0.5;
  vec3 c = 0.25 * (
    texture(u_sceneTex, v_uv + vec2(-o.x, -o.y)).rgb +
    texture(u_sceneTex, v_uv + vec2( o.x, -o.y)).rgb +
    texture(u_sceneTex, v_uv + vec2(-o.x,  o.y)).rgb +
    texture(u_sceneTex, v_uv + vec2( o.x,  o.y)).rgb
  );

  float peak = max(c.r, max(c.g, c.b));
  float threshold = 0.32;
  float knee = 0.25;
  float soft = clamp(peak - threshold + knee, 0.0, 2.0 * knee);
  soft = (soft * soft) / (4.0 * knee + 0.0001);
  float contrib = max(soft, peak - threshold) / max(peak, 0.0001);

  fragColor = vec4(c * contrib, 1.0);
}
`;

export const BLUR_FRAG_SHADER = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
uniform sampler2D u_inputTex;
uniform vec2 u_direction; // (1/w, 0) or (0, 1/h)

out vec4 fragColor;

void main() {
  // 9-tap Gaussian using bilinear hardware offsets (5 texture fetches)
  vec3 sum = texture(u_inputTex, v_uv).rgb * 0.2270270270;
  vec2 off1 = u_direction * 1.3846153846;
  vec2 off2 = u_direction * 3.2307692308;

  sum += texture(u_inputTex, v_uv + off1).rgb * 0.3162162162;
  sum += texture(u_inputTex, v_uv - off1).rgb * 0.3162162162;
  sum += texture(u_inputTex, v_uv + off2).rgb * 0.0702702703;
  sum += texture(u_inputTex, v_uv - off2).rgb * 0.0702702703;

  fragColor = vec4(sum, 1.0);
}
`;

export const COMPOSITE_FRAG_SHADER = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
uniform sampler2D u_sceneTex;
uniform sampler2D u_bloomTightTex;
uniform sampler2D u_bloomWideTex;
uniform float u_bloomStrength;

out vec4 fragColor;

vec3 spectralTonemap(vec3 hdr) {
  // Chromaticity-preserving tone curve so saturated neon colors stay rich while bright peaks gleam white-hot
  float maxC = max(hdr.r, max(hdr.g, hdr.b));
  if (maxC < 0.0001) return vec3(0.0);
  float mappedMax = (maxC * (1.0 + maxC * 0.12)) / (1.0 + maxC * 0.88);
  vec3 preserved = hdr * (mappedMax / maxC);
  // Subtle incandescent desaturation at extreme HDR peaks
  float hot = smoothstep(1.35, 3.6, maxC);
  return mix(preserved, vec3(mappedMax), hot * 0.36);
}

void main() {
  vec3 scene = texture(u_sceneTex, v_uv).rgb;
  vec3 bloomTight = texture(u_bloomTightTex, v_uv).rgb;
  vec3 bloomWide = texture(u_bloomWideTex, v_uv).rgb;

  vec3 combined = scene + u_bloomStrength * (bloomTight * 0.85 + bloomWide * 1.15);
  vec3 ldr = spectralTonemap(combined);
  // Gamma-correct to sRGB output
  ldr = pow(clamp(ldr, 0.0, 1.0), vec3(1.0 / 2.2));

  fragColor = vec4(ldr, 1.0);
}
`;
