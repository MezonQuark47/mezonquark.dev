import {
  CanvasTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three';

export const SANS = '"Instrument Sans Variable", sans-serif';
export const MONO = '"Geist Mono Variable", monospace';

/** Repeatable random numbers, so the device looks the same on every visit. */
export function dice(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function finish<T extends DataTexture | CanvasTexture>(t: T, repeat = 1): T {
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Tiling normal map from a height function given in pixels. */
function bump(w: number, h: number, height: Float32Array, strength: number) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const at = (dx: number, dy: number) => height[((y + dy + h) % h) * w + ((x + dx + w) % w)]!;
      const nx = (at(-1, 0) - at(1, 0)) * strength;
      const ny = (at(0, -1) - at(0, 1)) * strength;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * w + x) * 4;
      data[i] = (nx / l) * 127.5 + 127.5;
      data[i + 1] = (ny / l) * 127.5 + 127.5;
      data[i + 2] = (1 / l) * 127.5 + 127.5;
      data[i + 3] = 255;
    }
  }
  return new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
}

/** Skin of blasted metal: fine, even grain. */
export function blasted(repeat: number, strength: number, seed = 3) {
  const n = 256;
  const r = dice(seed);
  const raw = Float32Array.from({ length: n * n }, () => r());
  const soft = raw.map((_, i) => {
    const x = i % n;
    const y = (i / n) | 0;
    let sum = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) sum += raw[((y + dy + n) % n) * n + ((x + dx + n) % n)]!;
    }
    return sum / 9;
  });
  return finish(bump(n, n, soft, strength), repeat);
}

/** Fine rings left by a lathe, read along uv.x. */
export function rings(repeat: number, strength: number, seed = 9) {
  const w = 1024;
  const h = 4;
  const r = dice(seed);
  const line = Float32Array.from({ length: w }, () => r());
  const height = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) height[i] = (line[i % w]! + line[(i + 1) % w]! * 0.5) / 1.5;
  return finish(bump(w, h, height, strength), repeat);
}

export function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  draw(el.getContext('2d')!);
  return el;
}

/** Cloudy greys for wear on glass and floors. */
export function clouds(size: number, seed: number, low: number, high: number) {
  const r = dice(seed);
  const total = new Float32Array(size * size);
  for (const cells of [4, 9, 23, 61]) {
    const grid = Float32Array.from({ length: cells * cells }, () => r());
    const g = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)]!;
    for (let i = 0; i < total.length; i++) {
      const u = ((i % size) / size) * cells;
      const v = (((i / size) | 0) / size) * cells;
      const x = u | 0;
      const y = v | 0;
      const fx = (u - x) ** 2 * (3 - 2 * (u - x));
      const fy = (v - y) ** 2 * (3 - 2 * (v - y));
      const a = g(x, y) * (1 - fx) + g(x + 1, y) * fx;
      const b = g(x, y + 1) * (1 - fx) + g(x + 1, y + 1) * fx;
      total[i] = total[i]! + (a * (1 - fy) + b * fy) / (1 + Math.log2(cells));
    }
  }
  const max = total.reduce((m, v) => Math.max(m, v), 0);
  const data = new Uint8Array(size * size * 4);
  total.forEach((v, i) => {
    const c = (low + (high - low) * (v / max)) * 255;
    data.set([c, c, c, 255], i * 4);
  });
  return finish(new DataTexture(data, size, size, RGBAFormat, UnsignedByteType));
}

export interface LabelStyle {
  /** font size in device units */
  size?: number;
  mono?: boolean;
  weight?: number;
  spacing?: number;
  align?: 'left' | 'center' | 'right';
  leading?: number;
  material: MeshStandardMaterial;
}

/** Text that sits on a surface and takes the light like the surface does. */
export function label(text: string | string[], style: LabelStyle): Mesh {
  const { size = 0.3, mono = false, weight = 500, spacing = 0, align = 'center', leading = 1.25, material } = style;
  const lines = Array.isArray(text) ? text : [text];
  const px = Math.min(150, Math.max(56, Math.round(size * 330)));
  const font = `${weight} ${px}px ${mono ? MONO : SANS}`;
  const probe = canvas(8, 8, () => {}).getContext('2d')!;
  probe.font = font;
  probe.letterSpacing = `${spacing * px}px`;
  const pad = Math.ceil(px * 0.25);
  const w = Math.ceil(Math.max(...lines.map((l) => probe.measureText(l).width))) + pad * 2;
  const h = Math.ceil(px * leading * lines.length) + pad;
  const el = canvas(w, h, (c) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff';
    c.font = font;
    c.letterSpacing = `${spacing * px}px`;
    c.textAlign = align;
    c.textBaseline = 'middle';
    const x = align === 'left' ? pad : align === 'right' ? w - pad : w / 2;
    lines.forEach((l, i) => c.fillText(l, x, pad / 2 + px * leading * (i + 0.5)));
  });
  const map = new CanvasTexture(el);
  map.minFilter = LinearMipmapLinearFilter;
  map.anisotropy = 16;
  const own = material.clone();
  own.alphaMap = map;
  own.transparent = true;
  own.depthWrite = false;
  own.polygonOffset = true;
  own.polygonOffsetFactor = -2;
  own.polygonOffsetUnits = -2;
  const k = size / px;
  const geometry = new PlaneGeometry(w * k, h * k);
  if (align === 'left') geometry.translate((w / 2 - pad) * k, 0, 0);
  if (align === 'right') geometry.translate((pad - w / 2) * k, 0, 0);
  const mesh = new Mesh(geometry, own);
  mesh.userData.source = material;
  mesh.receiveShadow = true;
  return mesh;
}

/** Floor plan of a chip: blocks of memory and logic, drawn as brightness. */
export function die(w: number, h: number, seed: number) {
  const r = dice(seed);
  const el = canvas(w, h, (c) => {
    c.fillStyle = '#6b6b6b';
    c.fillRect(0, 0, w, h);
    const block = (x: number, y: number, bw: number, bh: number, depth: number) => {
      if (depth > 0 && (bw > w * 0.16 || bh > h * 0.3) && r() > 0.12) {
        const at = 0.3 + r() * 0.4;
        if (bw / w > (bh / h) * 0.8) {
          block(x, y, bw * at, bh, depth - 1);
          block(x + bw * at, y, bw * (1 - at), bh, depth - 1);
        } else {
          block(x, y, bw, bh * at, depth - 1);
          block(x, y + bh * at, bw, bh * (1 - at), depth - 1);
        }
        return;
      }
      const g = 70 + r() * 150;
      const gap = 3;
      c.save();
      c.beginPath();
      c.rect(x + gap, y + gap, bw - gap * 2, bh - gap * 2);
      c.clip();
      c.fillStyle = `rgb(${g},${g},${g})`;
      c.fillRect(x, y, bw, bh);
      const kind = r();
      c.fillStyle = `rgba(0,0,0,${0.1 + r() * 0.25})`;
      const step = 3 + ((r() * 5) | 0);
      if (kind < 0.4) for (let i = x; i < x + bw; i += step) c.fillRect(i, y, 1, bh);
      else if (kind < 0.75) for (let i = y; i < y + bh; i += step) c.fillRect(x, i, bw, 1);
      else {
        for (let i = 0; i < (bw * bh) / 60; i++) {
          c.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${r() * 0.28})`;
          c.fillRect(x + r() * bw, y + r() * bh, 1 + r() * 7, 1 + r() * 2);
        }
      }
      c.restore();
    };
    const m = Math.round(h * 0.09);
    block(m, m, w - m * 2, h - m * 2, 6);
    c.fillStyle = '#d8d8d8';
    const pads = Math.round(w / (m * 0.95));
    for (let i = 0; i < pads; i++) {
      const x = m * 0.5 + (i / pads) * (w - m * 0.6);
      c.fillRect(x, m * 0.22, m * 0.5, m * 0.5);
      c.fillRect(x, h - m * 0.72, m * 0.5, m * 0.5);
    }
  });
  const t = new CanvasTexture(el);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 16;
  return t;
}
