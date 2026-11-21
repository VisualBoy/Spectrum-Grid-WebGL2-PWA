import { SPECTRUM_TEX_WIDTH } from '../audio/AudioEngine';
import { SpectrumVisualMode, VisualizerSettings } from '../types/visualizer';
import { OrbitCamera } from './OrbitCamera';
import {
  BLUR_FRAG_SHADER,
  BRIGHT_PASS_FRAG_SHADER,
  COMPOSITE_FRAG_SHADER,
  FULLSCREEN_VERT_SHADER,
  GRID_OCCLUDER_FRAG_SHADER,
  GRID_VERTEX_SHADER,
  GRID_WIRE_FRAG_SHADER,
} from './shaders';

const HISTORY_ROWS = 256;

interface FboTarget {
  fbo: WebGLFramebuffer;
  colorTex: WebGLTexture;
  depthRb: WebGLRenderbuffer | null;
  width: number;
  height: number;
}

export class SpectrumRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  public readonly isSoftwareGl: boolean;
  public readonly camera = new OrbitCamera();

  // Shader programs
  private occluderProg: WebGLProgram | null = null;
  private wireProg: WebGLProgram | null = null;
  private brightProg: WebGLProgram | null = null;
  private blurProg: WebGLProgram | null = null;
  private compositeProg: WebGLProgram | null = null;

  private emptyVao: WebGLVertexArrayObject | null = null;

  // Grid geometry resources
  private gridVao: WebGLVertexArrayObject | null = null;
  private wireVao: WebGLVertexArrayObject | null = null;
  private gridUvVbo: WebGLBuffer | null = null;
  private triIbo: WebGLBuffer | null = null;
  private wireIbo: WebGLBuffer | null = null;
  private triIndexCount = 0;
  private wireIndexCount = 0;
  private currentTessellation = 0;

  // Scrolling GPU displacement texture (512 x 256 R16F)
  private dispTex: WebGLTexture | null = null;
  private writeRow = 0;
  private scrollPhase = 0;

  // Offscreen HDR + Bloom framebuffers
  private useFloatFbo = false;
  private sceneFbo: FboTarget | null = null;
  private bloomHalfA: FboTarget | null = null;
  private bloomHalfB: FboTarget | null = null;
  private bloomQuarterA: FboTarget | null = null;
  private bloomQuarterB: FboTarget | null = null;

  private viewportW = 1;
  private viewportH = 1;
  private contextLost = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.isSoftwareGl = SpectrumRenderer.detectSoftwareGl();

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.initWebGL();
    this.camera.attach(this.canvas);
  }

  private static detectSoftwareGl(): boolean {
    try {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return false;
    }
  }

  public isWebGL2Available(): boolean {
    return this.gl !== null;
  }

  public resetCamera(): void {
    this.camera.resetView();
  }

  public afterSoftwareDraw(cb: () => void, onTimerId: (id: number) => void): void {
    const gl = this.gl;
    if (!gl) {
      onTimerId(window.setTimeout(cb, 80));
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        onTimerId(window.setTimeout(poll, 5));
      } else {
        if (sync) gl.deleteSync(sync);
        onTimerId(window.setTimeout(cb, 80));
      }
    };
    onTimerId(window.setTimeout(poll, 5));
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = () => {
    this.contextLost = false;
    this.currentTessellation = 0;
    this.initWebGL();
  };

  private compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Failed to create WebGL2 shader');
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
      gl.deleteShader(shader);
      throw new Error(log);
    }
    return shader;
  }

  private createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
    const vs = this.compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    if (!prog) throw new Error('Failed to create WebGL2 program');
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || 'Unknown program link error';
      gl.deleteProgram(prog);
      throw new Error(log);
    }
    return prog;
  }

  private initWebGL(): void {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false, // Handled via offscreen HDR scene + Gaussian bloom pipeline
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      this.gl = null;
      return;
    }
    this.gl = gl;

    // Enable floating-point render targets when supported (core WebGL2 extension)
    const floatExt = gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    this.useFloatFbo = Boolean(floatExt);

    this.occluderProg = this.createProgram(gl, GRID_VERTEX_SHADER, GRID_OCCLUDER_FRAG_SHADER);
    this.wireProg = this.createProgram(gl, GRID_VERTEX_SHADER, GRID_WIRE_FRAG_SHADER);
    this.brightProg = this.createProgram(gl, FULLSCREEN_VERT_SHADER, BRIGHT_PASS_FRAG_SHADER);
    this.blurProg = this.createProgram(gl, FULLSCREEN_VERT_SHADER, BLUR_FRAG_SHADER);
    this.compositeProg = this.createProgram(gl, FULLSCREEN_VERT_SHADER, COMPOSITE_FRAG_SHADER);

    this.emptyVao = gl.createVertexArray();

    this.initDisplacementTexture(gl);
    this.resizeIfNeeded(true);
  }

  private initDisplacementTexture(gl: WebGL2RenderingContext): void {
    if (this.dispTex) {
      gl.deleteTexture(this.dispTex);
    }
    const tex = gl.createTexture();
    if (!tex) return;
    this.dispTex = tex;

    gl.bindTexture(gl.TEXTURE_2D, tex);
    // R16F is natively texture-filterable (gl.LINEAR) in WebGL 2.0 core across all GPUs
    const zeroData = new Float32Array(SPECTRUM_TEX_WIDTH * HISTORY_ROWS);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R16F,
      SPECTRUM_TEX_WIDTH,
      HISTORY_ROWS,
      0,
      gl.RED,
      gl.FLOAT,
      zeroData
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.bindTexture(gl.TEXTURE_2D, null);

    this.writeRow = 0;
    this.scrollPhase = 0;
  }

  private createFbo(
    gl: WebGL2RenderingContext,
    width: number,
    height: number,
    withDepth: boolean
  ): FboTarget {
    const w = Math.max(2, Math.floor(width));
    const h = Math.max(2, Math.floor(height));

    const fbo = gl.createFramebuffer()!;
    const colorTex = gl.createTexture()!;

    gl.bindTexture(gl.TEXTURE_2D, colorTex);
    if (this.useFloatFbo) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTex, 0);

    let depthRb: WebGLRenderbuffer | null = null;
    if (withDepth) {
      depthRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    }

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE && this.useFloatFbo) {
      // Automatic fallback to RGBA8 if float FBO completeness fails on exotic driver
      this.useFloatFbo = false;
      gl.bindTexture(gl.TEXTURE_2D, colorTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    return { fbo, colorTex, depthRb, width: w, height: h };
  }

  private destroyFbo(gl: WebGL2RenderingContext, target: FboTarget | null): void {
    if (!target) return;
    gl.deleteFramebuffer(target.fbo);
    gl.deleteTexture(target.colorTex);
    if (target.depthRb) gl.deleteRenderbuffer(target.depthRb);
  }

  private rebuildFramebuffers(gl: WebGL2RenderingContext, w: number, h: number): void {
    this.destroyFbo(gl, this.sceneFbo);
    this.destroyFbo(gl, this.bloomHalfA);
    this.destroyFbo(gl, this.bloomHalfB);
    this.destroyFbo(gl, this.bloomQuarterA);
    this.destroyFbo(gl, this.bloomQuarterB);

    this.sceneFbo = this.createFbo(gl, w, h, true);
    this.bloomHalfA = this.createFbo(gl, w * 0.5, h * 0.5, false);
    this.bloomHalfB = this.createFbo(gl, w * 0.5, h * 0.5, false);
    this.bloomQuarterA = this.createFbo(gl, w * 0.25, h * 0.25, false);
    this.bloomQuarterB = this.createFbo(gl, w * 0.25, h * 0.25, false);
  }

  private rebuildGridGeometry(gl: WebGL2RenderingContext, tessellation: number): void {
    const segX = Math.max(32, Math.min(420, Math.round(tessellation)));
    const segZ = Math.max(32, Math.min(320, Math.round(tessellation * 0.78)));

    if (this.gridVao) gl.deleteVertexArray(this.gridVao);
    if (this.wireVao) gl.deleteVertexArray(this.wireVao);
    if (this.gridUvVbo) gl.deleteBuffer(this.gridUvVbo);
    if (this.triIbo) gl.deleteBuffer(this.triIbo);
    if (this.wireIbo) gl.deleteBuffer(this.wireIbo);

    const cols = segX + 1;
    const rows = segZ + 1;
    const vertCount = cols * rows;

    const uvs = new Float32Array(vertCount * 2);
    let ptr = 0;
    for (let z = 0; z < rows; z++) {
      const v = z / segZ;
      for (let x = 0; x < cols; x++) {
        uvs[ptr++] = x / segX;
        uvs[ptr++] = v;
      }
    }

    // Solid depth-occluder triangles
    const triIndices = new Uint32Array(segX * segZ * 6);
    let tPtr = 0;
    for (let z = 0; z < segZ; z++) {
      const row0 = z * cols;
      const row1 = (z + 1) * cols;
      for (let x = 0; x < segX; x++) {
        const i00 = row0 + x;
        const i10 = i00 + 1;
        const i01 = row1 + x;
        const i11 = i01 + 1;
        triIndices[tPtr++] = i00;
        triIndices[tPtr++] = i01;
        triIndices[tPtr++] = i10;
        triIndices[tPtr++] = i10;
        triIndices[tPtr++] = i01;
        triIndices[tPtr++] = i11;
      }
    }

    // Pure quad wireframe (X-lines + Z-lines, zero diagonal clutter!)
    const horizLineSegments = rows * segX;
    const depthLineSegments = cols * segZ;
    const wireIndices = new Uint32Array((horizLineSegments + depthLineSegments) * 2);
    let wPtr = 0;

    // Horizontal X lines across every Z row
    for (let z = 0; z < rows; z++) {
      const rowOffset = z * cols;
      for (let x = 0; x < segX; x++) {
        wireIndices[wPtr++] = rowOffset + x;
        wireIndices[wPtr++] = rowOffset + x + 1;
      }
    }

    // Longitudinal Z lines along every X column
    for (let x = 0; x < cols; x++) {
      for (let z = 0; z < segZ; z++) {
        wireIndices[wPtr++] = z * cols + x;
        wireIndices[wPtr++] = (z + 1) * cols + x;
      }
    }

    this.gridUvVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.gridUvVbo);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);

    // Triangle VAO
    this.gridVao = gl.createVertexArray();
    gl.bindVertexArray(this.gridVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.gridUvVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);

    this.triIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.triIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triIndices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    // Quad Wireframe VAO
    this.wireVao = gl.createVertexArray();
    gl.bindVertexArray(this.wireVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.gridUvVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);

    this.wireIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.wireIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wireIndices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    this.triIndexCount = triIndices.length;
    this.wireIndexCount = wireIndices.length;
    this.currentTessellation = segX;
  }

  private resizeIfNeeded(force = false): void {
    if (!this.gl) return;
    const dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const displayW = Math.max(2, Math.floor(this.canvas.clientWidth * dpr));
    const displayH = Math.max(2, Math.floor(this.canvas.clientHeight * dpr));

    if (force || this.canvas.width !== displayW || this.canvas.height !== displayH) {
      this.canvas.width = displayW;
      this.canvas.height = displayH;
      this.viewportW = displayW;
      this.viewportH = displayH;
      this.rebuildFramebuffers(this.gl, displayW, displayH);
    }
  }

  private uploadSpectrumRow(gl: WebGL2RenderingContext, rowIndex: number, data: Float32Array): void {
    if (!this.dispTex) return;
    gl.bindTexture(gl.TEXTURE_2D, this.dispTex);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      rowIndex,
      SPECTRUM_TEX_WIDTH,
      1,
      gl.RED,
      gl.FLOAT,
      data
    );
  }

  public renderFrame(dt: number, spectrumRow: Float32Array, settings: VisualizerSettings): void {
    if (!this.gl || this.contextLost) return;
    const gl = this.gl;

    this.resizeIfNeeded();

    const targetTess = Math.max(48, Math.min(384, Math.round(settings.tessellation)));
    if (targetTess !== this.currentTessellation || !this.gridVao || !this.wireVao) {
      this.rebuildGridGeometry(gl, targetTess);
    }

    // Update scrolling ring-buffer waterfall texture
    const rowsPerSec = settings.speed * 120.0;
    if (rowsPerSec <= 0.001) {
      // Even when paused on Z-scroll, keep updating the front active row live!
      this.uploadSpectrumRow(gl, this.writeRow, spectrumRow);
    } else {
      this.scrollPhase += dt * rowsPerSec;
      // Always update the current writeRow so live audio responds immediately within sub-rows
      this.uploadSpectrumRow(gl, this.writeRow, spectrumRow);
      let steps = 0;
      while (this.scrollPhase >= 1.0 && steps < 8) {
        this.scrollPhase -= 1.0;
        this.writeRow = (this.writeRow + 1) % HISTORY_ROWS;
        this.uploadSpectrumRow(gl, this.writeRow, spectrumRow);
        steps++;
      }
      if (this.scrollPhase >= 1.0) {
        this.scrollPhase = this.scrollPhase % 1.0;
      }
    }

    const aspect = this.viewportW / Math.max(1, this.viewportH);
    this.camera.update(dt, aspect, settings);

    const worldWidth = 22.0 + settings.width * 72.0;
    const worldDepth = 24.0 + settings.depth * 86.0;
    const worldExtrusion = settings.extrusion * 22.0;
    const visualModeInt = settings.visualMode === SpectrumVisualMode.MirroredRainbow ? 0 : 1;

    if (!this.sceneFbo || !this.occluderProg || !this.wireProg) return;

    // =========================================================================
    // PASS 1: Render Depth-Occluded 3D Spectrum Grid to Offscreen HDR Scene FBO
    // =========================================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo.fbo);
    gl.viewport(0, 0, this.sceneFbo.width, this.sceneFbo.height);
    gl.clearColor(0.0, 0.0, 0.0, 1.0);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.dispTex);

    const occluderTransp = Math.max(0.0, Math.min(1.0, settings.occluderTransparency));
    const occluderOpacity = 1.0 - occluderTransp;

    // 1A: Terrain depth pre-pass + dark ambient body (writes closest surface depth)
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2.0);

    gl.useProgram(this.occluderProg);
    this.setGridUniforms(
      gl,
      this.occluderProg,
      worldWidth,
      worldDepth,
      worldExtrusion,
      visualModeInt
    );
    gl.uniform1f(gl.getUniformLocation(this.occluderProg, 'u_occluderOpacity'), occluderOpacity);
    gl.bindVertexArray(this.gridVao);
    gl.drawElements(gl.TRIANGLES, this.triIndexCount, gl.UNSIGNED_INT, 0);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // 1B: Visible front-surface Quad Wireframe Lines (100% crisp intensity)
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL);

    gl.useProgram(this.wireProg);
    this.setGridUniforms(gl, this.wireProg, worldWidth, worldDepth, worldExtrusion, visualModeInt);
    const wireOpacityLoc = gl.getUniformLocation(this.wireProg, 'u_wireOpacityScale');
    gl.uniform1f(wireOpacityLoc, 1.0);
    gl.bindVertexArray(this.wireVao);
    gl.drawElements(gl.LINES, this.wireIndexCount, gl.UNSIGNED_INT, 0);

    // 1C: Occluded behind-terrain Quad Wireframe Lines (attenuated by occluderTransparency)
    if (occluderTransp > 0.002) {
      gl.depthFunc(gl.GREATER);
      gl.uniform1f(wireOpacityLoc, occluderTransp);
      gl.drawElements(gl.LINES, this.wireIndexCount, gl.UNSIGNED_INT, 0);
    }

    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    // =========================================================================
    // PASS 2: Multi-Scale Separable HDR Gaussian Bloom
    // =========================================================================
    if (
      !this.bloomHalfA ||
      !this.bloomHalfB ||
      !this.bloomQuarterA ||
      !this.bloomQuarterB ||
      !this.brightProg ||
      !this.blurProg ||
      !this.compositeProg
    ) {
      return;
    }

    gl.bindVertexArray(this.emptyVao);

    // 2A: Bright-pass extraction into Half-Res FBO A
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomHalfA.fbo);
    gl.viewport(0, 0, this.bloomHalfA.width, this.bloomHalfA.height);
    gl.useProgram(this.brightProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneFbo.colorTex);
    gl.uniform1i(gl.getUniformLocation(this.brightProg, 'u_sceneTex'), 0);
    gl.uniform2f(
      gl.getUniformLocation(this.brightProg, 'u_texelSize'),
      1.0 / this.sceneFbo.width,
      1.0 / this.sceneFbo.height
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2B: Blur Half-Res horizontally (HalfA -> HalfB) & vertically (HalfB -> HalfA)
    gl.useProgram(this.blurProg);
    gl.uniform1i(gl.getUniformLocation(this.blurProg, 'u_inputTex'), 0);
    const blurDirLoc = gl.getUniformLocation(this.blurProg, 'u_direction');

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomHalfB.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomHalfA.colorTex);
    gl.uniform2f(blurDirLoc, 1.0 / this.bloomHalfA.width, 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomHalfA.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomHalfB.colorTex);
    gl.uniform2f(blurDirLoc, 0.0, 1.0 / this.bloomHalfA.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2C: Downsample + Wide Blur on Quarter-Res (HalfA -> QuarterB -> QuarterA)
    if (!this.isSoftwareGl) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomQuarterB.fbo);
      gl.viewport(0, 0, this.bloomQuarterB.width, this.bloomQuarterB.height);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomHalfA.colorTex);
      gl.uniform2f(blurDirLoc, 1.25 / this.bloomQuarterB.width, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomQuarterA.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomQuarterB.colorTex);
      gl.uniform2f(blurDirLoc, 0.0, 1.25 / this.bloomQuarterA.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // =========================================================================
    // PASS 3: Final HDR Composite & Spectral Tone Mapping to Screen
    // =========================================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.viewportW, this.viewportH);
    gl.useProgram(this.compositeProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneFbo.colorTex);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'u_sceneTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomHalfA.colorTex);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'u_bloomTightTex'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(
      gl.TEXTURE_2D,
      this.isSoftwareGl ? this.bloomHalfA.colorTex : this.bloomQuarterA.colorTex
    );
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'u_bloomWideTex'), 2);

    gl.uniform1f(
      gl.getUniformLocation(this.compositeProg, 'u_bloomStrength'),
      Math.max(0.0, settings.bloomIntensity)
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);
  }

  private setGridUniforms(
    gl: WebGL2RenderingContext,
    prog: WebGLProgram,
    worldWidth: number,
    worldDepth: number,
    worldExtrusion: number,
    visualModeInt: number
  ): void {
    gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'u_viewProj'), false, this.camera.viewProjMatrix);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_dispTex'), 0);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_writeRow'), this.writeRow);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_fractPhase'), this.scrollPhase);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_historyRows'), HISTORY_ROWS);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_worldWidth'), worldWidth);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_worldDepth'), worldDepth);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_extrusion'), worldExtrusion);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_visualMode'), visualModeInt);
  }

  public dispose(): void {
    this.camera.detach();
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    const gl = this.gl;
    if (!gl) return;

    this.destroyFbo(gl, this.sceneFbo);
    this.destroyFbo(gl, this.bloomHalfA);
    this.destroyFbo(gl, this.bloomHalfB);
    this.destroyFbo(gl, this.bloomQuarterA);
    this.destroyFbo(gl, this.bloomQuarterB);

    if (this.dispTex) gl.deleteTexture(this.dispTex);
    if (this.gridVao) gl.deleteVertexArray(this.gridVao);
    if (this.wireVao) gl.deleteVertexArray(this.wireVao);
    if (this.emptyVao) gl.deleteVertexArray(this.emptyVao);
    if (this.gridUvVbo) gl.deleteBuffer(this.gridUvVbo);
    if (this.triIbo) gl.deleteBuffer(this.triIbo);
    if (this.wireIbo) gl.deleteBuffer(this.wireIbo);

    if (this.occluderProg) gl.deleteProgram(this.occluderProg);
    if (this.wireProg) gl.deleteProgram(this.wireProg);
    if (this.brightProg) gl.deleteProgram(this.brightProg);
    if (this.blurProg) gl.deleteProgram(this.blurProg);
    if (this.compositeProg) gl.deleteProgram(this.compositeProg);
  }
}
