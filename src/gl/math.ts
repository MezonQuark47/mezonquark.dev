export type Vec3 = [number, number, number];

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Moves a value toward its goal at the same speed on every refresh rate. */
export const settle = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Vec3): Vec3 => scale(a, 1 / (length(a) || 1));

/** Small repeatable generator, so every visit starts from the same threads. */
export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** '#ff5a36' to linear light. */
export function linear(hex: string): Vec3 {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as Vec3;
}

export interface View {
  eye: Vec3;
  aim: Vec3;
  /** vertical field of view in degrees */
  fov: number;
  /** moves the picture on the page without turning the camera, in half screens */
  shift: [number, number];
}

export class Camera {
  readonly matrix = new Float32Array(16);
  right: Vec3 = [1, 0, 0];
  up: Vec3 = [0, 1, 0];
  back: Vec3 = [0, 0, 1];
  eye: Vec3 = [0, 0, 1];
  /** half the height of the picture at distance 1 */
  spread = 1;
  aspect = 1;
  shift: [number, number] = [0, 0];

  set({ eye, aim, fov, shift }: View, aspect: number) {
    this.eye = eye;
    this.back = unit(sub(eye, aim));
    this.right = unit(cross([0, 1, 0], this.back));
    this.up = cross(this.back, this.right);
    this.spread = Math.tan((fov * Math.PI) / 360);
    this.aspect = aspect;
    this.shift = shift;
    const { right: r, up: u, back: b, matrix: m } = this;
    const x = 1 / (this.spread * aspect), y = 1 / this.spread;
    const near = 0.05, far = 200, zz = -(far + near) / (far - near), zw = (-2 * far * near) / (far - near);
    const row = (axis: Vec3): [number, number, number, number] => [axis[0], axis[1], axis[2], -dot(axis, eye)];
    const R = row(r), U = row(u), B = row(b);
    for (let c = 0; c < 4; c++) {
      m[c * 4] = x * R[c]! - shift[0] * B[c]!;
      m[c * 4 + 1] = y * U[c]! - shift[1] * B[c]!;
      m[c * 4 + 2] = zz * B[c]! + (c === 3 ? zw : 0);
      m[c * 4 + 3] = -B[c]!;
    }
  }

  /** Where a point lands, in -1..1, with its distance from the eye. */
  project(p: Vec3): [number, number, number] {
    const m = this.matrix;
    const at = (r: number) => m[r]! * p[0] + m[4 + r]! * p[1] + m[8 + r]! * p[2] + m[12 + r]!;
    const w = at(3);
    return [at(0) / w, at(1) / w, w];
  }

  /** The point under a screen position (-1..1) on the plane through `through` that faces the camera. */
  unproject(x: number, y: number, through: Vec3 = [0, 0, 0]): Vec3 {
    const depth = dot(sub(this.eye, through), this.back);
    const px = (x - this.shift[0]) * this.spread * this.aspect * depth;
    const py = (y - this.shift[1]) * this.spread * depth;
    return add(add(this.eye, scale(this.back, -depth)), add(scale(this.right, px), scale(this.up, py)));
  }
}
