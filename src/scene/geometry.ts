import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** A point on a flat outline, with the direction that leads away from the material. */
export interface Node {
  x: number;
  y: number;
  nx: number;
  ny: number;
}

export type Outline = Node[];
export type Path = [number, number][];

/** One line of vertices around an outline. */
export interface Ring {
  inset: number;
  z: number;
  nr: number;
  nz: number;
}

export interface Hole {
  outline: Outline;
  bevel: number;
}

const HALF_PI = Math.PI / 2;
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Quarter turn whose curvature starts and ends at zero, so light glides around the corner. */
function easedCorner(size: number, steps: number): Outline {
  const fine = 12;
  const points: Outline = [{ x: 0, y: 0, nx: 1, ny: 0 }];
  let x = 0;
  let y = 0;
  for (let i = 1; i <= steps * fine; i++) {
    const mid = HALF_PI * smooth((i - 0.5) / (steps * fine));
    x -= Math.sin(mid);
    y += Math.cos(mid);
    if (i % fine === 0) {
      const a = HALF_PI * smooth(i / (steps * fine));
      points.push({ x, y, nx: Math.cos(a), ny: Math.sin(a) });
    }
  }
  const k = size / y;
  return points.map((p) => ({ ...p, x: p.x * k, y: p.y * k }));
}

export function roundRect(w: number, h: number, radius: number, steps = 16): Outline {
  const size = Math.min(radius * 1.35, w / 2, h / 2);
  const corner = easedCorner(size, steps);
  const starts: Path = [
    [w / 2, h / 2 - size],
    [size - w / 2, h / 2],
    [-w / 2, size - h / 2],
    [w / 2 - size, -h / 2],
  ];
  return starts.flatMap(([sx, sy], k) => {
    const cos = [1, 0, -1, 0][k]!;
    const sin = [0, 1, 0, -1][k]!;
    return corner.map((p) => ({
      x: sx + p.x * cos - p.y * sin,
      y: sy + p.x * sin + p.y * cos,
      nx: p.nx * cos - p.ny * sin,
      ny: p.nx * sin + p.ny * cos,
    }));
  });
}

export function circle(r: number, steps = 96): Outline {
  return Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * Math.PI * 2;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) };
  });
}

export const shift = (outline: Outline, x: number, y: number): Outline =>
  outline.map((p) => ({ ...p, x: p.x + x, y: p.y + y }));

/** The same outline seen from the material around it. */
export const inside = (outline: Outline): Outline =>
  outline.map((p) => ({ x: p.x, y: p.y, nx: -p.nx, ny: -p.ny })).reverse();

function build(position: number[], normal: number[], uv: number[], index: number[]) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  return g;
}

export const merge = (list: BufferGeometry[]) => mergeGeometries(list)!;

/** Pulls strips of rings around an outline. Rings run from the face, over the edge, to the back. */
export function sweep(outline: Outline, strips: Ring[][], closed = true): BufferGeometry {
  const cols = closed ? outline.length + 1 : outline.length;
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];

  const along = [0];
  for (let i = 1; i < cols; i++) {
    const a = outline[i - 1]!;
    const b = outline[i % outline.length]!;
    along.push(along[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
  }

  let across = 0;
  for (const strip of strips) {
    const base = position.length / 3;
    strip.forEach((ring, row) => {
      const last = strip[row - 1];
      if (last) across += Math.hypot(ring.inset - last.inset, ring.z - last.z);
      for (let i = 0; i < cols; i++) {
        const p = outline[i % outline.length]!;
        position.push(p.x - p.nx * ring.inset, p.y - p.ny * ring.inset, ring.z);
        normal.push(p.nx * ring.nr, p.ny * ring.nr, ring.nz);
        uv.push(along[i]!, across);
      }
    });
    for (let row = 0; row < strip.length - 1; row++) {
      for (let i = 0; i < cols - 1; i++) {
        const a = base + row * cols + i;
        const c = a + cols;
        index.push(a, c, a + 1, a + 1, c, c + 1);
      }
    }
  }
  return build(position, normal, uv, index);
}

/** Flat lid for an outline. */
export function cap(outline: Outline, z: number, up: boolean, inset = 0, holes: Hole[] = []): BufferGeometry {
  const contour = outline.map((p) => new Vector2(p.x - p.nx * inset, p.y - p.ny * inset));
  const cuts = holes.map((h) =>
    h.outline.map((p) => new Vector2(p.x + p.nx * h.bevel, p.y + p.ny * h.bevel)).reverse(),
  );
  const points = [contour, ...cuts].flat();
  const faces = ShapeUtils.triangulateShape(contour, cuts);
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  for (const p of points) {
    position.push(p.x, p.y, z);
    normal.push(0, 0, up ? 1 : -1);
    uv.push(up ? p.x : -p.x, p.y);
  }
  const index = faces.flatMap(([a, b, c]) => (up ? [a!, b!, c!] : [a!, c!, b!]));
  return build(position, normal, uv, index);
}

/** Cut edge from face to wall. The normals fan out a little, so a flat cut still carries a gradient. */
export function frontEdge(z: number, size: number, fan = 0.32): Ring[] {
  return [0, 1, 2, 3].map((i) => {
    const t = i / 3;
    const a = Math.PI / 4 + (t - 0.5) * 2 * fan;
    return { inset: size * (1 - t), z: z - size * t, nr: Math.sin(a), nz: Math.cos(a) };
  });
}

export function backEdge(z: number, size: number, fan = 0.32): Ring[] {
  return frontEdge(-z, size, fan)
    .map((r) => ({ ...r, z: -r.z, nz: -r.nz }))
    .reverse();
}

export function fillet(z: number, size: number, steps = 6): Ring[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / steps) * HALF_PI;
    return { inset: size * (1 - Math.sin(a)), z: z - size * (1 - Math.cos(a)), nr: Math.sin(a), nz: Math.cos(a) };
  });
}

export const wall = (front: number, back: number): Ring[] => [
  { inset: 0, z: front, nr: 1, nz: 0 },
  { inset: 0, z: back, nr: 1, nz: 0 },
];

export interface Plate {
  face: BufferGeometry;
  back: BufferGeometry;
  edge: BufferGeometry;
  wall: BufferGeometry;
}

/** A machined plate: flat faces, cut edges, straight walls and holes with cut edges of their own. */
export function plate(
  outline: Outline,
  front: number,
  back: number,
  { bevel = 0.06, backBevel = bevel, holes = [] }: { bevel?: number; backBevel?: number; holes?: Hole[] } = {},
): Plate {
  const edges = [sweep(outline, [frontEdge(front, bevel), backEdge(back, backBevel)])];
  const walls = [sweep(outline, [wall(front - bevel, back + backBevel)])];
  for (const h of holes) {
    const around = inside(h.outline);
    edges.push(sweep(around, [frontEdge(front, h.bevel), backEdge(back, h.bevel)]));
    walls.push(sweep(around, [wall(front - h.bevel, back + h.bevel)]));
  }
  return {
    face: cap(outline, front, true, bevel, holes),
    back: cap(outline, back, false, backBevel, holes),
    edge: merge(edges),
    wall: merge(walls),
  };
}

/** All surfaces of a small solid in one geometry. */
export function solid(outline: Outline, front: number, back: number, round = 0.04): BufferGeometry {
  return merge([
    cap(outline, front, true, round),
    sweep(outline, [fillet(front, round, 3), wall(front - round, back)]),
    cap(outline, back, false),
  ]);
}

/** Turned part: a list of [radius, z] from the centre of the top to the bottom. */
export function turned(profile: Path, steps = 128): BufferGeometry {
  const rim = Math.max(...profile.map(([r]) => r));
  const strips: Ring[][] = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [r0, z0] = profile[i]!;
    const [r1, z1] = profile[i + 1]!;
    const len = Math.hypot(r1 - r0, z1 - z0) || 1;
    const nr = -(z1 - z0) / len;
    const nz = (r1 - r0) / len;
    strips.push([
      { inset: rim - r0, z: z0, nr, nz },
      { inset: rim - r1, z: z1, nr, nz },
    ]);
  }
  return sweep(circle(rim, steps), strips);
}

/** Slightly dished disc with polar uv: u is the radius, v runs around it from 0 to `around`. */
export function dish(
  r0: number,
  r1: number,
  z: number,
  depth: number,
  { steps = 128, rows = 10, around = Math.PI * 2 * r1 } = {},
): BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const cols = steps + 1;
  for (let j = 0; j <= rows; j++) {
    const r = r0 + ((r1 - r0) * j) / rows;
    const k = r / r1;
    const slope = (2 * depth * k) / r1;
    const len = Math.hypot(slope, 1);
    for (let i = 0; i < cols; i++) {
      const a = (i / steps) * Math.PI * 2;
      position.push(Math.cos(a) * r, Math.sin(a) * r, z - depth * (1 - k * k));
      normal.push((-Math.cos(a) * slope) / len, (-Math.sin(a) * slope) / len, 1 / len);
      uv.push(r, (i / steps) * around);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < steps; i++) {
      const a = j * cols + i;
      const c = a + cols;
      index.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  return build(position, normal, uv, index);
}

/** Grip of the dial: straight cut teeth that run out before the ends. */
export function knurl(radius: number, z0: number, z1: number, teeth: number, depth: number, rows = 18): BufferGeometry {
  const per = 8;
  const steps = teeth * per;
  const at = (a: number, t: number) => {
    const tooth = Math.abs(Math.sin((a * teeth) / 2)) ** 0.75;
    const run = Math.min(1, t / 0.1, (1 - t) / 0.1);
    return radius - depth * (1 - tooth) * Math.sqrt(Math.max(0, run));
  };
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const cols = steps + 1;
  const da = (Math.PI * 2) / steps / 2;
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    for (let i = 0; i < cols; i++) {
      const a = (i / steps) * Math.PI * 2;
      const r = at(a, t);
      const turn = -(at(a + da, t) - at(a - da, t)) / (2 * da) / r;
      const rise = -(at(a, Math.min(1, t + 0.01)) - at(a, Math.max(0, t - 0.01))) / (0.02 * (z1 - z0));
      const len = Math.hypot(1, turn, rise);
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      position.push(cos * r, sin * r, z0 + (z1 - z0) * t);
      normal.push((cos - sin * turn) / len, (sin + cos * turn) / len, rise / len);
      uv.push(a * radius, t);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < steps; i++) {
      const a = j * cols + i;
      const c = a + cols;
      index.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
  return build(position, normal, uv, index);
}

/** Moves a path sideways and keeps its corners at the same distance. */
export function offset(path: Path, by: number): Path {
  return path.map(([x, y], i) => {
    const prev = path[i - 1] ?? path[i]!;
    const next = path[i + 1] ?? path[i]!;
    const a = unit(x - prev[0], y - prev[1]);
    const b = unit(next[0] - x, next[1] - y);
    const [ax, ay] = i === 0 ? b : a;
    const [bx, by2] = i === path.length - 1 ? a : b;
    const nx = -(ay + by2);
    const ny = ax + bx;
    const k = by / (1 + ax * bx + ay * by2);
    return [x + nx * k, y + ny * k];
  });
}

function unit(x: number, y: number): [number, number] {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}

/** Collects flat metal strips. uv.x runs along each strip, aLane holds its seed and length. */
export class Strips {
  private position: number[] = [];
  private normal: number[] = [];
  private uv: number[] = [];
  private lane: number[] = [];
  private index: number[] = [];

  add(path: Path, width: number, z: number, height: number, seed: number) {
    const left = offset(path, width / 2);
    const right = offset(path, -width / 2);
    const along = [0];
    for (let i = 1; i < path.length; i++) {
      along.push(along[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]));
    }
    const total = along[along.length - 1]!;
    const push = (x: number, y: number, h: number, nx: number, ny: number, nz: number, u: number, v: number) => {
      this.position.push(x, y, z + h);
      this.normal.push(nx, ny, nz);
      this.uv.push(u, v);
      this.lane.push(seed, total);
    };
    const base = this.position.length / 3;
    path.forEach((_, i) => {
      const l = left[i]!;
      const r = right[i]!;
      const [nx, ny] = unit(l[0] - r[0], l[1] - r[1]);
      const u = along[i]!;
      push(l[0], l[1], 0, nx, ny, 0, u, 0);
      push(l[0], l[1], height, nx * 0.7, ny * 0.7, 0.7, u, 0);
      push(l[0] - nx * width * 0.18, l[1] - ny * width * 0.18, height, 0, 0, 1, u, 0.2);
      push(r[0] + nx * width * 0.18, r[1] + ny * width * 0.18, height, 0, 0, 1, u, 0.8);
      push(r[0], r[1], height, -nx * 0.7, -ny * 0.7, 0.7, u, 1);
      push(r[0], r[1], 0, -nx, -ny, 0, u, 1);
    });
    for (let i = 0; i < path.length - 1; i++) {
      for (let k = 0; k < 5; k++) {
        const a = base + i * 6 + k;
        const c = a + 6;
        this.index.push(a, a + 1, c, a + 1, c + 1, c);
      }
    }
  }

  build(): BufferGeometry {
    const g = build(this.position, this.normal, this.uv, this.index);
    g.setAttribute('aLane', new BufferAttribute(new Float32Array(this.lane), 2));
    return g;
  }
}

/** Flat wire wound inwards from a rounded rectangle. */
export function coil(
  w: number,
  h: number,
  radius: number,
  { turns, pitch, width, height }: { turns: number; pitch: number; width: number; height: number },
): BufferGeometry {
  const line: Outline = [];
  const per = roundRect(w, h, radius, 9).length;
  let length = 0;
  for (let i = 0; i <= turns * per; i++) {
    const by = (i / per) * pitch;
    const next = roundRect(w - by * 2, h - by * 2, Math.max(0.3, radius - by * 0.6), 9)[i % per]!;
    const last = line[line.length - 1];
    if (last) length += Math.hypot(next.x - last.x, next.y - last.y);
    line.push(next);
  }
  const b = Math.min(width, height) * 0.35;
  const half = width / 2;
  const g = sweep(
    line,
    [
      [
        { inset: half, z: 0, nr: -1, nz: 0 },
        { inset: half, z: height - b, nr: -1, nz: 0 },
        { inset: half - b * 0.3, z: height - b * 0.3, nr: -0.7, nz: 0.7 },
        { inset: half - b, z: height, nr: 0, nz: 1 },
        { inset: b - half, z: height, nr: 0, nz: 1 },
        { inset: b * 0.3 - half, z: height - b * 0.3, nr: 0.7, nz: 0.7 },
        { inset: -half, z: height - b, nr: 1, nz: 0 },
        { inset: -half, z: 0, nr: 1, nz: 0 },
      ],
    ],
    false,
  );
  const lane = new Float32Array(g.getAttribute('position').count * 2);
  for (let i = 0; i < lane.length; i += 2) lane[i + 1] = length;
  g.setAttribute('aLane', new BufferAttribute(lane, 2));
  return g;
}
