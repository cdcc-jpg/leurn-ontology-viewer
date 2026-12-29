import React, { useEffect, useRef } from 'react';

export type PaperReliefMode = 'embossed' | 'flat';

export interface PaperReliefBackdropProps {
  theme: 'day' | 'night';
  relief: PaperReliefMode;
  markSrc?: string;
  className?: string;
}

interface Field2D {
  N: number;
  h: Float32Array;
  du: Float32Array;
  dv: Float32Array;
}

const GRAIN_N = 256;
const MARK_N = 384;
const MARK_PAD = 42;
const MARK_BEVEL_PX = 11.5;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function edt1d(
  f: Float32Array,
  n: number,
  d: Float32Array,
  v: Int32Array,
  z: Float32Array
): void {
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s =
      (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dx = q - v[k];
    d[q] = dx * dx + f[v[k]];
  }
}

function edt2d(grid: Float32Array, n: number): Float32Array {
  const f = new Float32Array(n);
  const d = new Float32Array(n);
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  const out = new Float32Array(n * n);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) f[y] = grid[y * n + x];
    edt1d(f, n, d, v, z);
    for (let y = 0; y < n; y++) out[y * n + x] = d[y];
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) f[x] = out[y * n + x];
    edt1d(f, n, d, v, z);
    for (let x = 0; x < n; x++) out[y * n + x] = d[x];
  }
  return out;
}

let cachedGrainField: Field2D | null = null;

function getGrainField(): Field2D {
  if (cachedGrainField) return cachedGrainField;
  let seed = 17063690;
  const makeGrid = (P: number): Float32Array => {
    const g = new Float32Array(P * P);
    for (let i = 0; i < g.length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      g[i] = (seed & 0xffff) / 65535;
    }
    return g;
  };
  const g4 = makeGrid(4);
  const g8 = makeGrid(8);
  const g16 = makeGrid(16);
  const g32 = makeGrid(32);

  const samplePeriodic = (u: number, v: number, P: number, g: Float32Array): number => {
    const gx = u * P;
    const gy = v * P;
    const x0 = Math.floor(gx) % P;
    const y0 = Math.floor(gy) % P;
    const x1 = (x0 + 1) % P;
    const y1 = (y0 + 1) % P;
    const fx = gx - Math.floor(gx);
    const fy = gy - Math.floor(gy);
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    return lerp(
      lerp(g[y0 * P + x0], g[y0 * P + x1], ux),
      lerp(g[y1 * P + x0], g[y1 * P + x1], ux),
      uy
    );
  };

  const h = new Float32Array(GRAIN_N * GRAIN_N);
  const du = new Float32Array(GRAIN_N * GRAIN_N);
  const dv = new Float32Array(GRAIN_N * GRAIN_N);
  for (let y = 0; y < GRAIN_N; y++) {
    for (let x = 0; x < GRAIN_N; x++) {
      const u = x / GRAIN_N;
      const v = y / GRAIN_N;
      h[y * GRAIN_N + x] =
        samplePeriodic(u, v, 4, g4) * 0.44 +
        samplePeriodic(u, v, 8, g8) * 0.28 +
        samplePeriodic(u, v, 16, g16) * 0.17 +
        samplePeriodic(u, v, 32, g32) * 0.11;
    }
  }
  for (let y = 0; y < GRAIN_N; y++) {
    for (let x = 0; x < GRAIN_N; x++) {
      const xL = (x - 1 + GRAIN_N) % GRAIN_N;
      const xR = (x + 1) % GRAIN_N;
      const yU = (y - 1 + GRAIN_N) % GRAIN_N;
      const yD = (y + 1) % GRAIN_N;
      du[y * GRAIN_N + x] = (h[y * GRAIN_N + xR] - h[y * GRAIN_N + xL]) * 1.8;
      dv[y * GRAIN_N + x] = (h[yU * GRAIN_N + x] - h[yD * GRAIN_N + x]) * 1.8;
    }
  }
  cachedGrainField = { N: GRAIN_N, h, du, dv };
  return cachedGrainField;
}

const markFieldCache = new Map<string, Field2D | null>();
const markLoadPromises = new Map<string, Promise<Field2D | null>>();

function bakeMarkFromImage(img: HTMLImageElement): Field2D | null {
  try {
    const off = document.createElement('canvas');
    off.width = MARK_N;
    off.height = MARK_N;
    if (typeof off.getContext !== 'function') return null;
    const c = off.getContext('2d');
    if (!c) return null;
    c.clearRect(0, 0, MARK_N, MARK_N);
    c.drawImage(img, MARK_PAD, MARK_PAD, MARK_N - MARK_PAD * 2, MARK_N - MARK_PAD * 2);
    const px = c.getImageData(0, 0, MARK_N, MARK_N).data;

    const INF = 1e12;
    const outSeed = new Float32Array(MARK_N * MARK_N);
    const inSeed = new Float32Array(MARK_N * MARK_N);
    for (let i = 0; i < MARK_N * MARK_N; i++) {
      const solid = px[i * 4 + 3] >= 120;
      outSeed[i] = solid ? 0 : INF;
      inSeed[i] = solid ? INF : 0;
    }
    const dOut = edt2d(outSeed, MARK_N);
    const dIn = edt2d(inSeed, MARK_N);

    const hA = new Float32Array(MARK_N * MARK_N);
    const hB = new Float32Array(MARK_N * MARK_N);
    for (let i = 0; i < MARK_N * MARK_N; i++) {
      const sdf = Math.sqrt(dOut[i]) - Math.sqrt(dIn[i]);
      const t = clamp01(0.5 - sdf / MARK_BEVEL_PX);
      hA[i] = t * t * (3 - 2 * t);
    }

    for (let pass = 0; pass < 5; pass++) {
      for (let y = 0; y < MARK_N; y++) {
        const row = y * MARK_N;
        for (let x = 2; x < MARK_N - 2; x++) {
          hB[row + x] =
            (hA[row + x - 2] +
              hA[row + x - 1] * 4 +
              hA[row + x] * 6 +
              hA[row + x + 1] * 4 +
              hA[row + x + 2]) /
            16;
        }
      }
      for (let y = 2; y < MARK_N - 2; y++) {
        for (let x = 0; x < MARK_N; x++) {
          hA[y * MARK_N + x] =
            (hB[(y - 2) * MARK_N + x] +
              hB[(y - 1) * MARK_N + x] * 4 +
              hB[y * MARK_N + x] * 6 +
              hB[(y + 1) * MARK_N + x] * 4 +
              hB[(y + 2) * MARK_N + x]) /
            16;
        }
      }
    }

    const du = new Float32Array(MARK_N * MARK_N);
    const dv = new Float32Array(MARK_N * MARK_N);
    for (let y = 0; y < MARK_N; y++) {
      const yU = Math.max(0, y - 1);
      const yD = Math.min(MARK_N - 1, y + 1);
      for (let x = 0; x < MARK_N; x++) {
        const xL = Math.max(0, x - 1);
        const xR = Math.min(MARK_N - 1, x + 1);
        du[y * MARK_N + x] = (hA[y * MARK_N + xR] - hA[y * MARK_N + xL]) * 0.5;
        dv[y * MARK_N + x] = (hA[yU * MARK_N + x] - hA[yD * MARK_N + x]) * 0.5;
      }
    }
    return { N: MARK_N, h: hA, du, dv };
  } catch {
    return null;
  }
}

function loadMarkField(markSrc: string): Promise<Field2D | null> {
  if (markFieldCache.has(markSrc)) {
    return Promise.resolve(markFieldCache.get(markSrc) ?? null);
  }
  const existing = markLoadPromises.get(markSrc);
  if (existing) return existing;
  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    markFieldCache.set(markSrc, null);
    return Promise.resolve(null);
  }

  const p = new Promise<Field2D | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const baked = bakeMarkFromImage(img);
      markFieldCache.set(markSrc, baked);
      markLoadPromises.delete(markSrc);
      resolve(baked);
    };
    img.onerror = () => {
      markFieldCache.set(markSrc, null);
      markLoadPromises.delete(markSrc);
      resolve(null);
    };
    img.src = markSrc;
  });
  markLoadPromises.set(markSrc, p);
  return p;
}

function parseRgbTriplet(raw: string | undefined, fallback: [number, number, number]): [number, number, number] {
  if (!raw) return fallback;
  const parts = raw
    .trim()
    .split(/[\s,]+/)
    .map((s) => Number(s))
    .filter((n) => Number.isFinite(n));
  if (parts.length < 3) return fallback;
  return [parts[0], parts[1], parts[2]];
}

function readPaperPalette(theme: 'day' | 'night'): {
  shadow: [number, number, number];
  base: [number, number, number];
  lit: [number, number, number];
} {
  const isNight = theme === 'night';
  const fbShadow: [number, number, number] = isNight ? [11, 13, 17] : [215, 219, 223];
  const fbBase: [number, number, number] = isNight ? [20, 22, 26] : [230, 232, 234];
  const fbLit: [number, number, number] = isNight ? [34, 38, 46] : [245, 242, 235];

  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') {
    return { shadow: fbShadow, base: fbBase, lit: fbLit };
  }
  const docEl = document.documentElement;
  const domIsDark = Boolean(
    docEl.classList.contains('dark') || docEl.classList.contains('theme-dark')
  );
  if (domIsDark !== isNight) {
    return { shadow: fbShadow, base: fbBase, lit: fbLit };
  }
  const cs = getComputedStyle(docEl);
  return {
    shadow: parseRgbTriplet(cs.getPropertyValue('--paper-shadow-rgb'), fbShadow),
    base: parseRgbTriplet(cs.getPropertyValue('--paper-base-rgb'), fbBase),
    lit: parseRgbTriplet(cs.getPropertyValue('--paper-lit-rgb'), fbLit),
  };
}

function drawPaperRelief(
  canvas: HTMLCanvasElement,
  theme: 'day' | 'night',
  relief: PaperReliefMode,
  markField: Field2D | null
): void {
  if (typeof canvas.getContext !== 'function') return;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    return;
  }
  if (!ctx) return;

  const w = Math.max(1, Math.round(canvas.clientWidth || canvas.parentElement?.clientWidth || 0));
  const h = Math.max(1, Math.round(canvas.clientHeight || canvas.parentElement?.clientHeight || 0));
  if (w <= 0 || h <= 0) return;

  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  if (relief === 'flat') {
    ctx.clearRect(0, 0, w, h);
    return;
  }

  const grainField = getGrainField();
  const img = ctx.createImageData(w, h);
  const out = img.data;
  const palette = readPaperPalette(theme);
  const [sr, sg, sb] = palette.shadow;
  const [br, bg, bb] = palette.base;
  const [lr, lg, lb] = palette.lit;

  const lx = -0.56;
  const ly = -0.64;
  const lz = 0.8;
  const lNorm = Math.hypot(lx, ly, lz);
  const Lx = lx / lNorm;
  const Ly = ly / lNorm;
  const Lz = lz / lNorm;

  const markSize = Math.min(w, h) * 0.74;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const half = markSize * 0.5;
  const mX0 = cx - half;
  const mY0 = cy - half;
  const invMarkSize = 1 / Math.max(1, markSize);

  const isNight = theme === 'night';
  const slopeSign = isNight ? -1.0 : 1.0;
  const markSlopeGain = isNight ? 0.44 : 0.32;
  const grainGain = isNight ? 0.14 : 0.12;
  const grainTooth = isNight ? 3.2 : 2.6;
  const invG = grainField.N / 320;

  const mReady = Boolean(markField);
  const mN = markField ? markField.N : 1;

  for (let y = 0; y < h; y++) {
    const rowOff = y * w * 4;
    const gy = (Math.floor(y * invG) & (grainField.N - 1)) * grainField.N;
    const mv = (y - mY0) * invMarkSize;
    const inY = mReady && mv >= 0 && mv < 1;
    const my = inY ? Math.min(mN - 1, Math.floor(mv * mN)) * mN : 0;
    const dyNorm = (y / h - 0.5) * 1.1;

    for (let x = 0; x < w; x++) {
      const gx = Math.floor(x * invG) & (grainField.N - 1);
      const gIdx = gy + gx;

      let nx = -(grainField.du[gIdx] * grainGain);
      let ny = -(grainField.dv[gIdx] * grainGain);
      let mh = 0;

      if (inY && markField) {
        const mu = (x - mX0) * invMarkSize;
        if (mu >= 0 && mu < 1) {
          const mIdx = my + Math.min(mN - 1, Math.floor(mu * mN));
          nx -= markField.du[mIdx] * markSlopeGain * slopeSign * 3.0;
          ny -= markField.dv[mIdx] * markSlopeGain * slopeSign * 3.0;
          mh = markField.h[mIdx];
        }
      }

      const nLen = Math.sqrt(nx * nx + ny * ny + 1);
      const diff = (nx * Lx + ny * Ly + Lz) / nLen;

      const sMix = smoothstep(0.56, 0.77, diff);
      const lMix = smoothstep(0.77, 0.94, diff) * (0.48 + 0.34 * mh);

      const r = lerp(lerp(sr, br, sMix), lr, lMix);
      const g = lerp(lerp(sg, bg, sMix), lg, lMix);
      const b = lerp(lerp(sb, bb, sMix), lb, lMix);

      const tooth = (grainField.h[gIdx] - 0.5) * grainTooth;
      const dxNorm = (x / w - 0.5) * 1.1;
      const dist = Math.sqrt(dxNorm * dxNorm + dyNorm * dyNorm);
      const vig = lerp(0.978, 1.0, smoothstep(1.15, 0.25, dist));

      const p = rowOff + x * 4;
      out[p] = Math.max(0, Math.min(255, (r + tooth) * vig));
      out[p + 1] = Math.max(0, Math.min(255, (g + tooth) * vig));
      out[p + 2] = Math.max(0, Math.min(255, (b + tooth) * vig));
      out[p + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
}

/**
 * Static, matte blind-embossed (Limestone Paper) / blind-debossed (Charcoal Slate)
 * SDF relief backdrop. Zero idle CPU/GPU, zero animation loops.
 */
export const PaperReliefBackdrop: React.FC<PaperReliefBackdropProps> = ({
  theme,
  relief,
  markSrc = './leurn-mark.png',
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const markRef = useRef<Field2D | null>(markFieldCache.get(markSrc) ?? null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    const paint = () => {
      if (!active || !canvasRef.current) return;
      drawPaperRelief(canvasRef.current, theme, relief, markRef.current);
    };

    paint();

    if (relief === 'embossed' && !markFieldCache.has(markSrc)) {
      loadMarkField(markSrc).then((field) => {
        if (!active) return;
        markRef.current = field;
        paint();
      });
    } else {
      markRef.current = markFieldCache.get(markSrc) ?? null;
    }

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      const target = canvas.parentElement ?? canvas;
      observer = new ResizeObserver(() => {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          paint();
        }, 80);
      });
      observer.observe(target);
    }

    return () => {
      active = false;
      if (resizeTimer) clearTimeout(resizeTimer);
      observer?.disconnect();
    };
  }, [theme, relief, markSrc]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-paper-relief={relief}
      className={`pointer-events-none absolute inset-0 w-full h-full z-0 ${className}`.trim()}
    />
  );
};
