import * as THREE from 'three';
import { CAMERA_FOV } from './constants.js';

/** White paper-scrap sprite tinted per-vertex. */
let confettiTex: THREE.CanvasTexture | null = null;
function confettiTexture(): THREE.CanvasTexture {
  if (confettiTex) return confettiTex;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 64, 64);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(10, 12, 44, 40, 9);
    ctx.fill();
    // slight fold highlight so scraps read as paper, not dots
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(14, 16, 36, 6);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  confettiTex = tex;
  return tex;
}

let lastPointDpr = 0;

/** gl_PointSize = worldSize * framebufferHeight / (2 tan(fov/2)) / depth. */
function pointScale(worldSize: number, dpr?: number): number {
  const ratio = dpr ?? (lastPointDpr > 0 ? lastPointDpr : Math.min(window.devicePixelRatio || 1, 2));
  const h = window.innerHeight * ratio;
  return (worldSize * h) / (2 * Math.tan((CAMERA_FOV * Math.PI) / 360));
}

/**
 * Sprite materials whose `uScale` depends on the framebuffer height. The uniform
 * only needs recomputing on resize (`refreshPointScales`), never per frame.
 */
const pointScaleUsers = new Map<THREE.ShaderMaterial, number>();

/** Recomputes `uScale` for every registered sprite material (call on resize). */
export function refreshPointScales(dpr?: number): void {
  if (dpr !== undefined && dpr > 0) lastPointDpr = dpr;
  for (const [mat, worldSize] of pointScaleUsers) {
    const u = mat.uniforms['uScale'];
    if (u) u.value = pointScale(worldSize, dpr);
  }
}

/** Libera un material del registro global de escalas (evita fugas al destruir). */
export function unregisterSpriteMaterial(mat: THREE.ShaderMaterial): void {
  pointScaleUsers.delete(mat);
}

/**
 * Point-sprite material shared by confetti and weather fields.
 * `uGlobal` fades a whole field in/out (weather transitions, theme attenuation).
 */
export function spriteMaterial(tex: THREE.CanvasTexture, worldSize: number): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uScale: { value: pointScale(worldSize) },
      uGlobal: { value: 1 }
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aAlpha;
      uniform float uScale;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uScale / max(0.5, -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uGlobal;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = tex.a * vAlpha * uGlobal;
        if (a < 0.03) discard;
        gl_FragColor = vec4(vColor, a);
      }
    `,
    transparent: true,
    depthWrite: false
  });
  pointScaleUsers.set(mat, worldSize);
  return mat;
}

/** Sets the whole-field alpha multiplier (0 hides a field without touching its vertices). */
export function setSpriteAlpha(mat: THREE.ShaderMaterial, alpha: number): void {
  const u = mat.uniforms['uGlobal'];
  if (u) u.value = alpha;
}

/** Capacidad del pool de partículas (fijada por diseño). */
const MAX_PARTICLES = 900;
/** Color reutilizable para teñir cada ráfaga (sin clones por partícula). */
const burstColor = new THREE.Color();

export class ParticleSystem {
  readonly points: THREE.Points;
  private geo = new THREE.BufferGeometry();
  private mat: THREE.ShaderMaterial;
  private drawn = false;
  private posAttr: THREE.BufferAttribute;
  private colAttr: THREE.BufferAttribute;
  private alphaAttr: THREE.BufferAttribute;
  /**
   * Estado físico en arrays planos (estructura de arrays) con anillo: apenas
   * objetos por partícula. El anillo pisa la más antigua cuando el pool está
   * lleno (antes un `shift()` O(n) por partícula).
   */
  private readonly px = new Float32Array(MAX_PARTICLES);
  private readonly py = new Float32Array(MAX_PARTICLES);
  private readonly pz = new Float32Array(MAX_PARTICLES);
  private readonly vx = new Float32Array(MAX_PARTICLES);
  private readonly vy = new Float32Array(MAX_PARTICLES);
  private readonly vz = new Float32Array(MAX_PARTICLES);
  private readonly life = new Float32Array(MAX_PARTICLES);
  private readonly maxLife = new Float32Array(MAX_PARTICLES);
  private readonly colorR = new Float32Array(MAX_PARTICLES);
  private readonly colorG = new Float32Array(MAX_PARTICLES);
  private readonly colorB = new Float32Array(MAX_PARTICLES);
  private readonly phase = new Float32Array(MAX_PARTICLES);
  /** Ranura de la partícula más antigua (la siguiente a pisar con el anillo lleno). */
  private head = 0;
  private count = 0;
  constructor() {
    const pos = new Float32Array(MAX_PARTICLES * 3);
    const col = new Float32Array(MAX_PARTICLES * 3);
    const alp = new Float32Array(MAX_PARTICLES);
    this.posAttr = new THREE.BufferAttribute(pos, 3);
    this.colAttr = new THREE.BufferAttribute(col, 3);
    this.alphaAttr = new THREE.BufferAttribute(alp, 1);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('aColor', this.colAttr);
    this.geo.setAttribute('aAlpha', this.alphaAttr);
    this.mat = spriteMaterial(confettiTexture(), 0.24);
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.geo.setDrawRange(0, 0);
  }
  /** Reserva una ranura: amplía hasta el máximo y, lleno, pisa la más antigua. */
  private allocSlot(): number {
    if (this.count < MAX_PARTICLES) {
      const slot = (this.head + this.count) % MAX_PARTICLES;
      this.count++;
      return slot;
    }
    const slot = this.head;
    this.head = (this.head + 1) % MAX_PARTICLES;
    return slot;
  }
  /** Mueve una partícula viva de una ranura a otra (compactación del anillo). */
  private moveSlot(from: number, to: number): void {
    this.px[to] = this.px[from] ?? 0;
    this.py[to] = this.py[from] ?? 0;
    this.pz[to] = this.pz[from] ?? 0;
    this.vx[to] = this.vx[from] ?? 0;
    this.vy[to] = this.vy[from] ?? 0;
    this.vz[to] = this.vz[from] ?? 0;
    this.life[to] = this.life[from] ?? 0;
    this.maxLife[to] = this.maxLife[from] ?? 0;
    this.colorR[to] = this.colorR[from] ?? 0;
    this.colorG[to] = this.colorG[from] ?? 0;
    this.colorB[to] = this.colorB[from] ?? 0;
    this.phase[to] = this.phase[from] ?? 0;
  }
  private intensityFactor = 1;
  /** Escala el número de partículas por ráfaga según la calidad de efectos. */
  setIntensity(factor: number): void {
    this.intensityFactor = Math.max(0.2, Math.min(1, factor));
  }
  /** true mientras haya chispas/recortes vivos o recién ocultados. */
  get active(): boolean {
    return this.count > 0 || this.drawn;
  }
  burst(origin: THREE.Vector3, colorHex: number, count: number, speed: number, up = 2): void {
    const scaled = count <= 1 ? count : Math.max(1, Math.round(count * this.intensityFactor));
    for (let i = 0; i < scaled; i++) {
      const slot = this.allocSlot();
      const a = Math.random() * Math.PI * 2;
      const r = (0.3 + Math.random() * 0.7) * speed;
      this.px[slot] = origin.x + (Math.random() - 0.5) * 0.6;
      this.py[slot] = origin.y + (Math.random() - 0.5) * 0.6;
      this.pz[slot] = origin.z + (Math.random() - 0.5) * 0.6;
      this.vx[slot] = Math.cos(a) * r;
      this.vy[slot] = Math.random() * up + 1;
      this.vz[slot] = Math.sin(a) * r * 0.5 + 0.8;
      this.life[slot] = 0;
      this.maxLife[slot] = 0.7 + Math.random() * 0.7;
      burstColor.setHex(colorHex).offsetHSL((Math.random() - 0.5) * 0.05, 0.02, Math.random() * 0.18);
      this.colorR[slot] = burstColor.r;
      this.colorG[slot] = burstColor.g;
      this.colorB[slot] = burstColor.b;
      this.phase[slot] = Math.random() * Math.PI * 2;
    }
  }
  update(dt: number): void {
    // Idle burst pool: skip all buffer uploads when no scrap is alive.
    if (this.count === 0) {
      if (this.drawn) { this.drawn = false; this.geo.setDrawRange(0, 0); }
      return;
    }
    this.drawn = true;
    const pos = this.posAttr.array as Float32Array;
    const col = this.colAttr.array as Float32Array;
    const alp = this.alphaAttr.array as Float32Array;
    const { px, py, pz, vx, vy, vz, life, maxLife, colorR, colorG, colorB, phase } = this;
    let w = 0;
    let i = 0;
    while (i < this.count) {
      const slot = (this.head + i) % MAX_PARTICLES;
      const nextLife = (life[slot] ?? 0) + dt;
      if (nextLife >= (maxLife[slot] ?? 0)) {
        // Muerta: la última viva ocupa su ranura y se reevalúa el hueco.
        const last = (this.head + this.count - 1) % MAX_PARTICLES;
        if (slot !== last) this.moveSlot(last, slot);
        this.count--;
        continue;
      }
      life[slot] = nextLife;
      const ph = phase[slot] ?? 0;
      // paper scraps flutter down slowly instead of ballistic neon sparks
      const damp = 1 - 1.1 * dt;
      const nvx = (vx[slot] ?? 0) * damp;
      const nvy = ((vy[slot] ?? 0) - 3.4 * dt) * damp;
      const nvz = (vz[slot] ?? 0) * damp;
      vx[slot] = nvx; vy[slot] = nvy; vz[slot] = nvz;
      const x = (px[slot] ?? 0) + nvx * dt + Math.sin(nextLife * 6 + ph) * dt * 1.2;
      const y = (py[slot] ?? 0) + nvy * dt;
      const z = (pz[slot] ?? 0) + nvz * dt + Math.cos(nextLife * 5 + ph) * dt * 0.5;
      px[slot] = x; py[slot] = y; pz[slot] = z;
      const k = 1 - nextLife / (maxLife[slot] ?? 1);
      const o = w * 3;
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
      col[o] = colorR[slot] ?? 0; col[o + 1] = colorG[slot] ?? 0; col[o + 2] = colorB[slot] ?? 0;
      alp[w] = k * k;
      w++;
      i++;
    }
    this.geo.setDrawRange(0, w);
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }
}

const AMBIENT_COLORS = [0xe04e39, 0xffc93c, 0x4d9de0, 0x58b368, 0xb477e6, 0xffffff, 0x46c6d4];

/** Slowly falling paper confetti used as scene dressing. */
export class AmbientConfetti {
  readonly points: THREE.Points;
  private geo = new THREE.BufferGeometry();
  private mat: THREE.ShaderMaterial;
  private posAttr: THREE.BufferAttribute;
  private n: number;
  private activeCount: number;
  private speed: Float32Array;
  private phase: Float32Array;
  private x0: number;
  private x1: number;
  private y0: number;
  private y1: number;
  private t = 0;
  constructor(count: number, box: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }) {
    this.n = count;
    this.activeCount = count;
    this.x0 = box.x0; this.x1 = box.x1;
    this.y0 = box.y0; this.y1 = box.y1;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const alp = new Float32Array(count);
    this.speed = new Float32Array(count);
    this.phase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = box.x0 + Math.random() * (box.x1 - box.x0);
      pos[i * 3 + 1] = box.y0 + Math.random() * (box.y1 - box.y0);
      pos[i * 3 + 2] = box.z0 + Math.random() * (box.z1 - box.z0);
      const c = new THREE.Color(AMBIENT_COLORS[i % AMBIENT_COLORS.length] ?? 0xffffff);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      alp[i] = 0.9;
      this.speed[i] = 0.5 + Math.random() * 1.1;
      this.phase[i] = Math.random() * Math.PI * 2;
    }
    this.posAttr = new THREE.BufferAttribute(pos, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(alp, 1));
    this.mat = spriteMaterial(confettiTexture(), 0.3);
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
  }
  /** Theme-driven attenuation (dark/stormy stages dim the ambient confetti). */
  setAlpha(a: number): void { setSpriteAlpha(this.mat, a); }
  /** Escala la cantidad de confeti simulado y dibujado (calidad adaptativa). */
  setDensity(factor: number): void {
    const clamped = Math.max(0.1, Math.min(1, factor));
    this.activeCount = Math.max(1, Math.round(this.n * clamped));
    this.geo.setDrawRange(0, this.activeCount);
  }
  update(dt: number): void {
    this.t += dt;
    const a = this.posAttr.array as Float32Array;
    const speed = this.speed;
    const phase = this.phase;
    for (let i = 0; i < this.activeCount; i++) {
      const ix = i * 3;
      const x = a[ix] ?? 0;
      const y = a[ix + 1] ?? 0;
      let ny = y - (speed[i] ?? 0.8) * dt;
      let nx = x + Math.sin(this.t * 1.3 + (phase[i] ?? 0)) * dt * 0.7;
      if (ny < this.y0) {
        ny = this.y1;
        nx = this.x0 + Math.random() * (this.x1 - this.x0);
      }
      a[ix] = nx;
      a[ix + 1] = ny;
    }
    this.posAttr.needsUpdate = true;
  }
}

