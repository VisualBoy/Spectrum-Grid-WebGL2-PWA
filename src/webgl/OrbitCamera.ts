import { VisualizerSettings } from '../types/visualizer';
import {
  createSpringChannel,
  fbm2D,
  mulQuat,
  normalizeQuat,
  rotateVec3ByQuat,
  setQuatAxisX,
  setQuatAxisY,
  setQuatAxisZ,
  stepDampedSpring,
} from './proceduralMotion';

const DEG2RAD = Math.PI / 180.0;
const TWO_PI = Math.PI * 2.0;

function wrapSignedPi(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= TWO_PI;
  while (a < -Math.PI) a += TWO_PI;
  return a;
}

/**
 * Zero-GC 3D perspective & damped spherical mouse/touch orbit camera for WebGL2.
 */
export class OrbitCamera {
  // Target state (mutated by input handlers)
  private targetTheta = 0.0;
  private targetPhi = 0.34;
  private targetDistance = 42.0;
  private targetPanX = 0.0;
  private targetPanY = 3.2;
  private targetPanZ = -2.0;

  // Current damped state
  private theta = 0.0;
  private phi = 0.34;
  private distance = 42.0;
  private panX = 0.0;
  private panY = 3.2;
  private panZ = -2.0;

  private fovRad = (52.0 * Math.PI) / 180.0;
  private near = 0.25;
  private far = 320.0;

  // Pre-allocated column-major 4x4 matrices
  public readonly projMatrix = new Float32Array(16);
  public readonly viewMatrix = new Float32Array(16);
  public readonly viewProjMatrix = new Float32Array(16);
  public readonly eyePosition = new Float32Array(3);

  private canvas: HTMLCanvasElement | null = null;
  private isDragging = false;
  private dragButton = 0;
  private lastX = 0;
  private lastY = 0;

  // Touch state
  private lastTouchDist = 0;
  private lastTouchCenterX = 0;
  private lastTouchCenterY = 0;

  // Procedural auto-motion oscillators & Klak SmoothFollow DampedSpring channels
  private pingPongPhase = 0;
  private brownianTime = 0;
  private wasLinearMode = false;
  private linearRotX = 0;
  private linearRotY = 0;
  private linearRotZ = 0;
  private readonly seedRotX = 137.41;
  private readonly seedRotY = -294.83;
  private readonly seedRotZ = 512.19;
  private readonly seedDist = -781.37;
  private readonly panXSpring = createSpringChannel(0);
  private readonly panYSpring = createSpringChannel(0);
  private readonly panZSpring = createSpringChannel(0);
  private readonly rotXSpring = createSpringChannel(0);
  private readonly rotYSpring = createSpringChannel(0);
  private readonly rotZSpring = createSpringChannel(0);
  private readonly distSpring = createSpringChannel(0);

  // Pre-allocated quaternion & vector scratch buffers (zero GC)
  private readonly qBaseYaw = new Float64Array(4);
  private readonly qBasePitch = new Float64Array(4);
  private readonly qBase = new Float64Array(4);
  private readonly qRotX = new Float64Array(4);
  private readonly qRotY = new Float64Array(4);
  private readonly qRotZ = new Float64Array(4);
  private readonly qBrownian = new Float64Array(4);
  private readonly qTemp = new Float64Array(4);
  private readonly qTotal = new Float64Array(4);
  private readonly vecEyeOffset = new Float64Array(3);
  private readonly vecUp = new Float64Array(3);

  public attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.onContextMenu);
    canvas.addEventListener('dblclick', this.onDoubleClick);
    canvas.addEventListener('touchstart', this.onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', this.onTouchMove, { passive: false });
  }

  public detach(): void {
    if (!this.canvas) return;
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('dblclick', this.onDoubleClick);
    this.canvas.removeEventListener('touchstart', this.onTouchStart);
    this.canvas.removeEventListener('touchmove', this.onTouchMove);
    this.canvas = null;
  }

  public resetView(): void {
    this.targetTheta = 0.0;
    this.targetPhi = 0.34;
    this.targetDistance = 42.0;
    this.targetPanX = 0.0;
    this.targetPanY = 3.2;
    this.targetPanZ = -2.0;
  }

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onDoubleClick = () => {
    this.resetView();
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    this.isDragging = true;
    this.dragButton = e.shiftKey ? 2 : e.button;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.canvas?.setPointerCapture(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.isDragging || e.pointerType === 'touch') return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;

    if (this.dragButton === 0) {
      // Left mouse drag: orbit azimuth & elevation
      this.targetTheta -= dx * 0.0062;
      this.targetPhi = Math.max(-0.06, Math.min(1.48, this.targetPhi + dy * 0.0055));
    } else {
      // Right or Middle drag (or Shift + Left): pan camera target
      const panScale = this.targetDistance * 0.0014;
      const cosT = Math.cos(this.targetTheta);
      const sinT = Math.sin(this.targetTheta);
      this.targetPanX -= dx * cosT * panScale;
      this.targetPanZ += dx * sinT * panScale;
      this.targetPanY = Math.max(-18.0, Math.min(28.0, this.targetPanY + dy * panScale));
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (this.isDragging) {
      this.isDragging = false;
      try {
        this.canvas?.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const zoomFactor = Math.exp(e.deltaY * 0.0011);
    this.targetDistance = Math.max(10.0, Math.min(135.0, this.targetDistance * zoomFactor));
  };

  private onTouchStart = (e: TouchEvent) => {
    if (e.touches.length === 1) {
      this.lastX = e.touches[0].clientX;
      this.lastY = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      e.preventDefault();
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      this.lastTouchDist = Math.hypot(dx, dy);
      this.lastTouchCenterX = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
      this.lastTouchCenterY = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;
    }
  };

  private onTouchMove = (e: TouchEvent) => {
    if (e.touches.length === 1) {
      e.preventDefault();
      const dx = e.touches[0].clientX - this.lastX;
      const dy = e.touches[0].clientY - this.lastY;
      this.lastX = e.touches[0].clientX;
      this.lastY = e.touches[0].clientY;
      this.targetTheta -= dx * 0.0068;
      this.targetPhi = Math.max(-0.06, Math.min(1.48, this.targetPhi + dy * 0.006));
    } else if (e.touches.length === 2) {
      e.preventDefault();
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      const dist = Math.hypot(dx, dy);
      if (this.lastTouchDist > 1) {
        const scale = this.lastTouchDist / Math.max(1, dist);
        this.targetDistance = Math.max(10.0, Math.min(135.0, this.targetDistance * scale));
      }
      this.lastTouchDist = dist;

      const cx = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
      const cy = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;
      const panScale = this.targetDistance * 0.0014;
      const cosT = Math.cos(this.targetTheta);
      const sinT = Math.sin(this.targetTheta);
      this.targetPanX -= (cx - this.lastTouchCenterX) * cosT * panScale;
      this.targetPanZ += (cx - this.lastTouchCenterX) * sinT * panScale;
      this.targetPanY = Math.max(
        -12.0,
        Math.min(28.0, this.targetPanY + (cy - this.lastTouchCenterY) * panScale)
      );
      this.lastTouchCenterX = cx;
      this.lastTouchCenterY = cy;
    }
  };

  public update(dt: number, aspect: number, settings?: VisualizerSettings): void {
    const damp = 1.0 - Math.exp(-13.5 * Math.min(0.1, dt));
    this.theta += (this.targetTheta - this.theta) * damp;
    this.phi += (this.targetPhi - this.phi) * damp;
    this.distance += (this.targetDistance - this.distance) * damp;
    this.panX += (this.targetPanX - this.panX) * damp;
    this.panY += (this.targetPanY - this.panY) * damp;
    this.panZ += (this.targetPanZ - this.panZ) * damp;

    // 1. Ping-Pong Panning target relative to current POV (X right, Y up, Z depth)
    const pingAmt = settings ? Math.max(0, Math.min(1, settings.pingPongPan)) : 0;
    let targetPanRight = 0;
    let targetPanUp = 0;
    let targetPanFwd = 0;
    if (pingAmt > 0.001 && settings) {
      const sweepRate = (0.35 + 1.45 * pingAmt) * settings.pingPongSpeed;
      this.pingPongPhase = (this.pingPongPhase + dt * sweepRate) % (Math.PI * 2);
      const wave =
        Math.sin(this.pingPongPhase) * (pingAmt * 0.38 * this.distance * settings.pingPongRange);
      targetPanRight = wave * settings.pingPongScaleX;
      targetPanUp = wave * settings.pingPongScaleY;
      targetPanFwd = wave * settings.pingPongScaleZ;
    }
    const smoothedPanRight = stepDampedSpring(this.panXSpring, targetPanRight, 4.2, dt);
    const smoothedPanUp = stepDampedSpring(this.panYSpring, targetPanUp, 4.2, dt);
    const smoothedPanFwd = stepDampedSpring(this.panZSpring, targetPanFwd, 4.2, dt);

    // 2. Brownian 3D Rotation (X/Y/Z 0°-360°), Octaves (0 = Linear Endless, 1-3 = FBM) & Speed (-1..+1)
    const brownAmt = settings ? Math.max(0, Math.min(1, settings.brownianOrbit)) : 0;
    const octaves = settings ? Math.max(0, Math.min(3, Math.round(settings.brownianOctaves))) : 2;
    const isLinearMode = brownAmt > 0.001 && settings !== undefined && octaves === 0;

    let targetRotX = 0;
    let targetRotY = 0;
    let targetRotZ = 0;
    let targetDist = 0;

    if (brownAmt > 0.001 && settings) {
      if (isLinearMode) {
        if (!this.wasLinearMode) {
          this.linearRotX = wrapSignedPi(this.rotXSpring.value);
          this.linearRotY = wrapSignedPi(this.rotYSpring.value);
          this.linearRotZ = wrapSignedPi(this.rotZSpring.value);
          this.rotXSpring.value = this.linearRotX;
          this.rotYSpring.value = this.linearRotY;
          this.rotZSpring.value = this.linearRotZ;
        }
        const rateFactor = (0.35 + 1.15 * brownAmt) * settings.brownianRange * settings.brownianSpeed;
        this.linearRotX += dt * rateFactor * (settings.brownianScaleX * 0.5 * DEG2RAD);
        this.linearRotY += dt * rateFactor * (settings.brownianScaleY * 0.5 * DEG2RAD);
        this.linearRotZ += dt * rateFactor * (settings.brownianScaleZ * 0.5 * DEG2RAD);

        // Keep both accumulator and spring channel synchronously bounded around [-pi, pi]
        while (this.linearRotX > Math.PI && this.rotXSpring.value > Math.PI) {
          this.linearRotX -= TWO_PI;
          this.rotXSpring.value -= TWO_PI;
        }
        while (this.linearRotX < -Math.PI && this.rotXSpring.value < -Math.PI) {
          this.linearRotX += TWO_PI;
          this.rotXSpring.value += TWO_PI;
        }
        while (this.linearRotY > Math.PI && this.rotYSpring.value > Math.PI) {
          this.linearRotY -= TWO_PI;
          this.rotYSpring.value -= TWO_PI;
        }
        while (this.linearRotY < -Math.PI && this.rotYSpring.value < -Math.PI) {
          this.linearRotY += TWO_PI;
          this.rotYSpring.value += TWO_PI;
        }
        while (this.linearRotZ > Math.PI && this.rotZSpring.value > Math.PI) {
          this.linearRotZ -= TWO_PI;
          this.rotZSpring.value -= TWO_PI;
        }
        while (this.linearRotZ < -Math.PI && this.rotZSpring.value < -Math.PI) {
          this.linearRotZ += TWO_PI;
          this.rotZSpring.value += TWO_PI;
        }

        targetRotX = this.linearRotX;
        targetRotY = this.linearRotY;
        targetRotZ = this.linearRotZ;
      } else {
        if (this.wasLinearMode) {
          this.rotXSpring.value = wrapSignedPi(this.rotXSpring.value);
          this.rotYSpring.value = wrapSignedPi(this.rotYSpring.value);
          this.rotZSpring.value = wrapSignedPi(this.rotZSpring.value);
        }
        const noiseRate = (0.25 + 1.15 * brownAmt) * settings.brownianSpeed;
        this.brownianTime += dt * noiseRate;
        const nx = fbm2D(this.seedRotX, this.brownianTime, octaves);
        const ny = fbm2D(this.seedRotY, this.brownianTime, octaves);
        const nz = fbm2D(this.seedRotZ, this.brownianTime, octaves);
        const nd = fbm2D(this.seedDist, this.brownianTime, octaves);
        const rangeMult = brownAmt * settings.brownianRange;
        targetRotX = nx * (settings.brownianScaleX * 0.5 * DEG2RAD) * rangeMult;
        targetRotY = ny * (settings.brownianScaleY * 0.5 * DEG2RAD) * rangeMult;
        targetRotZ = nz * (settings.brownianScaleZ * 0.5 * DEG2RAD) * rangeMult;
        targetDist = nd * (0.1 * this.distance) * rangeMult;
      }
    } else if (this.wasLinearMode) {
      this.rotXSpring.value = wrapSignedPi(this.rotXSpring.value);
      this.rotYSpring.value = wrapSignedPi(this.rotYSpring.value);
      this.rotZSpring.value = wrapSignedPi(this.rotZSpring.value);
    }
    this.wasLinearMode = isLinearMode;

    const smoothedRotX = stepDampedSpring(this.rotXSpring, targetRotX, 3.2, dt);
    const smoothedRotY = stepDampedSpring(this.rotYSpring, targetRotY, 3.2, dt);
    const smoothedRotZ = stepDampedSpring(this.rotZSpring, targetRotZ, 3.2, dt);
    const smoothedDist = stepDampedSpring(this.distSpring, targetDist, 3.0, dt);

    // 3. Compose rotation identically to mouse left-drag orbit:
    //    World-Y azimuth (theta + rotY), then camera-right pitch (phi + rotX), then view-ray roll (rotZ)
    const finalTheta = this.theta + smoothedRotY;
    const finalPhi = this.phi + smoothedRotX;
    setQuatAxisY(this.qBaseYaw, finalTheta);
    setQuatAxisX(this.qBasePitch, -finalPhi);
    setQuatAxisZ(this.qRotZ, smoothedRotZ);
    mulQuat(this.qBase, this.qBaseYaw, this.qBasePitch);
    mulQuat(this.qTotal, this.qBase, this.qRotZ);
    normalizeQuat(this.qTotal);

    const finalDistance = Math.max(8.0, Math.min(160.0, this.distance + smoothedDist));

    // Ping-pong X (screen right), Y (up), Z (screen forward) along active camera POV heading
    const cosT = Math.cos(finalTheta);
    const sinT = Math.sin(finalTheta);
    const finalPanX = this.panX + cosT * smoothedPanRight - sinT * smoothedPanFwd;
    const finalPanY = this.panY + smoothedPanUp;
    const finalPanZ = this.panZ - sinT * smoothedPanRight - cosT * smoothedPanFwd;

    rotateVec3ByQuat(this.vecEyeOffset, this.qTotal, 0, 0, finalDistance);
    rotateVec3ByQuat(this.vecUp, this.qTotal, 0, 1, 0);

    const eyeX = finalPanX + this.vecEyeOffset[0];
    const eyeY = finalPanY + this.vecEyeOffset[1];
    const eyeZ = finalPanZ + this.vecEyeOffset[2];

    this.eyePosition[0] = eyeX;
    this.eyePosition[1] = eyeY;
    this.eyePosition[2] = eyeZ;

    this.computePerspective(aspect);
    this.computeLookAt(
      eyeX,
      eyeY,
      eyeZ,
      finalPanX,
      finalPanY,
      finalPanZ,
      this.vecUp[0],
      this.vecUp[1],
      this.vecUp[2]
    );
    this.multiplyMat4(this.viewProjMatrix, this.projMatrix, this.viewMatrix);
  }

  private computePerspective(aspect: number): void {
    const f = 1.0 / Math.tan(this.fovRad * 0.5);
    const nf = 1.0 / (this.near - this.far);
    const out = this.projMatrix;
    out[0] = f / Math.max(0.01, aspect);
    out[1] = 0;
    out[2] = 0;
    out[3] = 0;

    out[4] = 0;
    out[5] = f;
    out[6] = 0;
    out[7] = 0;

    out[8] = 0;
    out[9] = 0;
    out[10] = (this.far + this.near) * nf;
    out[11] = -1;

    out[12] = 0;
    out[13] = 0;
    out[14] = 2 * this.far * this.near * nf;
    out[15] = 0;
  }

  private computeLookAt(
    ex: number,
    ey: number,
    ez: number,
    tx: number,
    ty: number,
    tz: number,
    ux: number,
    uy: number,
    uz: number
  ): void {
    let zx = ex - tx;
    let zy = ey - ty;
    let zz = ez - tz;
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len;
    zy /= len;
    zz /= len;

    // X = normalize(Up cross Z)
    let xx = uy * zz - uz * zy;
    let xy = uz * zx - ux * zz;
    let xz = ux * zy - uy * zx;
    len = Math.hypot(xx, xy, xz);
    if (len < 1e-5) {
      xx = 1;
      xy = 0;
      xz = 0;
    } else {
      xx /= len;
      xy /= len;
      xz /= len;
    }

    // Y = Z cross X
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    const out = this.viewMatrix;
    out[0] = xx;
    out[1] = yx;
    out[2] = zx;
    out[3] = 0;

    out[4] = xy;
    out[5] = yy;
    out[6] = zy;
    out[7] = 0;

    out[8] = xz;
    out[9] = yz;
    out[10] = zz;
    out[11] = 0;

    out[12] = -(xx * ex + xy * ey + xz * ez);
    out[13] = -(yx * ex + yy * ey + yz * ez);
    out[14] = -(zx * ex + zy * ey + zz * ez);
    out[15] = 1;
  }

  private multiplyMat4(out: Float32Array, a: Float32Array, b: Float32Array): void {
    const a00 = a[0],
      a01 = a[1],
      a02 = a[2],
      a03 = a[3];
    const a10 = a[4],
      a11 = a[5],
      a12 = a[6],
      a13 = a[7];
    const a20 = a[8],
      a21 = a[9],
      a22 = a[10],
      a23 = a[11];
    const a30 = a[12],
      a31 = a[13],
      a32 = a[14],
      a33 = a[15];

    for (let c = 0; c < 4; c++) {
      const idx = c * 4;
      const b0 = b[idx];
      const b1 = b[idx + 1];
      const b2 = b[idx + 2];
      const b3 = b[idx + 3];
      out[idx] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      out[idx + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      out[idx + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      out[idx + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
    }
  }
}
