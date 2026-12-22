import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  Shape,
  SphereGeometry,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  cap,
  circle,
  type Hole,
  merge,
  offset,
  type Path,
  plate,
  roundRect,
  shift,
  solid,
  Strips,
  turned,
} from './geometry.ts';
import type { Materials } from './materials.ts';
import { dice, die, label } from './textures.ts';

export const BOARD_W = 15.4;
export const BOARD_H = 7.2;
const TOP = 0.07;
const PITCH = 0.085;

export const SOCKET = { x: 5.55, y: 1.0, w: 2.9, h: 2.6 };
export const CRYPTO = { x: -5.3, y: 0.5, w: 3.0, h: 4.0 };

type Spot = { x: number; y: number; turn?: number };

function many(geometry: BufferGeometry, material: Material, spots: Spot[], z: number, shadow = true) {
  const mesh = new InstancedMesh(geometry, material, spots.length);
  const m = new Matrix4();
  const q = new Quaternion();
  const axis = new Vector3(0, 0, 1);
  const one = new Vector3(1, 1, 1);
  spots.forEach((s, i) => {
    mesh.setMatrixAt(i, m.compose(new Vector3(s.x, s.y, z), q.setFromAxisAngle(axis, s.turn ?? 0), one));
  });
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  return mesh;
}

/** Keeps track of what is already on the board, so nothing crosses. */
class Ground {
  private cell = 0.035;
  private cols = Math.ceil(BOARD_W / this.cell);
  private rows = Math.ceil(BOARD_H / this.cell);
  private taken = new Uint8Array(this.cols * this.rows);

  private at(x: number, y: number) {
    const c = Math.floor((x + BOARD_W / 2) / this.cell);
    const r = Math.floor((y + BOARD_H / 2) / this.cell);
    return c < 3 || r < 3 || c >= this.cols - 3 || r >= this.rows - 3 ? -1 : r * this.cols + c;
  }

  free(x: number, y: number) {
    const i = this.at(x, y);
    return i >= 0 && this.taken[i] === 0;
  }

  rect(x: number, y: number, w: number, h: number, pad = 0.05) {
    this.each(x, y, w / 2 + pad, h / 2 + pad, (i) => (this.taken[i] = 1));
  }

  open(x: number, y: number, w: number, h: number) {
    let ok = true;
    this.each(x, y, w / 2, h / 2, (i) => {
      if (i < 0 || this.taken[i]) ok = false;
    });
    return ok;
  }

  private each(x: number, y: number, hw: number, hh: number, fn: (i: number) => void) {
    for (let b = y - hh; b <= y + hh; b += this.cell * 0.9) {
      for (let a = x - hw; a <= x + hw; a += this.cell * 0.9) fn(this.at(a, b));
    }
  }

  line(path: Path, reach = 0.05) {
    this.walk(path, (x, y) => {
      for (const dx of [-reach, 0, reach]) for (const dy of [-reach, 0, reach]) {
        const i = this.at(x + dx, y + dy);
        if (i >= 0) this.taken[i] = 1;
      }
      return true;
    });
  }

  clear(path: Path) {
    return this.walk(path, (x, y) => this.free(x, y));
  }

  private walk(path: Path, fn: (x: number, y: number) => boolean) {
    for (let i = 1; i < path.length; i++) {
      const [x0, y0] = path[i - 1]!;
      const [x1, y1] = path[i]!;
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.03);
      for (let k = 0; k <= n; k++) if (!fn(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n)) return false;
    }
    return true;
  }
}

function bus(path: Path, lanes: number, pitch = PITCH): Path[] {
  return Array.from({ length: lanes }, (_, i) => offset(path, (i - (lanes - 1) / 2) * pitch));
}

/** Leg of a flat pack: out of the body, down, and flat on its pad. */
function leg() {
  const parts = [
    [0.05, 0.1, 0.12, 0.02],
    [0.105, 0.055, 0.02, 0.11],
    [0.15, 0.012, 0.1, 0.02],
  ].map(([x, z, w, h]) => new BoxGeometry(w, 0.045, h).translate(x!, 0, z!));
  return mergeGeometries(parts)!;
}

/** The six contacts around the middle plate of a chip card. */
function contacts() {
  const [w, h, gap] = [2.36, 2.06, 0.055];
  const [cw, ch, cr] = [0.86, 1.14, 0.26];
  const row = 0.66;
  const ex = cw / 2 + gap;
  const ey = ch / 2 + gap;
  const list: { shape: Shape; x: number; y: number }[] = [];
  for (const side of [-1, 1]) {
    for (const v of [1, 0, -1]) {
      const s = new Shape();
      if (v === 0) {
        const [a, b, y] = [w / 2, ex, row / 2 - gap / 2];
        s.moveTo(side * a, -y).lineTo(side * b, -y).lineTo(side * b, y).lineTo(side * a, y);
      } else {
        const r = 0.24;
        const y0 = row / 2 + gap / 2;
        const pts: Path = [];
        const arc = (cx: number, cy: number, rad: number, from: number, to: number) => {
          for (let i = 0; i <= 10; i++) {
            const t = from + ((to - from) * i) / 10;
            pts.push([cx + Math.cos(t) * rad, cy + Math.sin(t) * rad]);
          }
        };
        pts.push([w / 2, y0], [ex, y0]);
        arc(ex - cr - gap, ey - cr - gap, cr + gap, 0, Math.PI / 2);
        pts.push([gap / 2, ey], [gap / 2, h / 2]);
        arc(w / 2 - r, h / 2 - r, r, Math.PI / 2, 0);
        pts.forEach(([x, y], i) => (i ? s.lineTo(side * x, v * y) : s.moveTo(side * x, v * y)));
      }
      list.push({ shape: s, x: side * (w / 2 - 0.36), y: v * (v ? 0.68 : 0) });
    }
  }
  const mid = new Shape();
  roundRect(cw, ch, cr, 8).forEach((p, i) => (i ? mid.lineTo(p.x, p.y) : mid.moveTo(p.x, p.y)));
  return { pads: list, mid };
}

const pressed = (shape: Shape) =>
  toCreasedNormals(
    new ExtrudeGeometry(shape, {
      depth: 0.03,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.014,
      bevelOffset: -0.014,
      bevelSegments: 2,
      curveSegments: 8,
    }),
    0.24,
  );

export interface Boards {
  board: Group;
  chip: Group;
  crypto: Group;
  dies: Mesh[];
}

export function buildBoard(m: Materials, languages: string[], schemes: string[], services: string[]): Boards {
  const board = new Group();
  const ground = new Ground();
  const strips = new Strips();
  const vias: Spot[] = [];
  const roll = dice(41);
  const add = (g: BufferGeometry, mat: Material, parent = board) => {
    const mesh = new Mesh(g, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const mounts: Spot[] = [
    { x: -7.15, y: 3.05 },
    { x: 7.15, y: 3.05 },
    { x: -7.15, y: -3.05 },
    { x: 7.15, y: -3.05 },
  ];
  const holes: Hole[] = mounts.map((p) => ({ outline: shift(circle(0.17, 40), p.x, p.y), bevel: 0.01 }));
  const base = plate(roundRect(BOARD_W, BOARD_H, 0.9), TOP, -TOP, { bevel: 0.014, holes });
  add(base.face, m.board);
  add(base.back, m.board);
  add(merge([base.edge, base.wall]), m.board);
  board.add(many(turned([[0.17, 0.012], [0.3, 0.012], [0.31, 0]], 48), m.gold, mounts, TOP, false));
  for (const p of mounts) ground.rect(p.x, p.y, 0.62, 0.62);

  const packages: [string, number, number, number, number, 'x' | 'y'][] = [
    [services[0]!, 2.75, 1.78, 1.42, 1.95, 'x'],
    [services[1]!, 2.75, -1.0, 1.42, 1.6, 'x'],
    [services[2]!, -2.1, -2.42, 1.75, 1.05, 'y'],
    [services[3]!, 0.85, -2.62, 1.5, 0.95, 'y'],
  ];
  const legs: Spot[] = [];
  for (const [name, x, y, w, h, sides] of packages) {
    const g = add(solid(roundRect(w, h, 0.07), TOP + 0.27, TOP + 0.04, 0.035), m.epoxy);
    g.position.set(x, y, 0);
    const text = label(name, { size: 0.17, spacing: 0.04, material: m.laser });
    text.position.set(x, y, TOP + 0.272);
    const mark = new Mesh(new CylinderGeometry(0.055, 0.055, 0.004, 24).rotateX(Math.PI / 2), m.dark);
    mark.position.set(x - w / 2 + 0.17, y + h / 2 - 0.17, TOP + 0.271);
    board.add(text, mark);
    const long = sides === 'x' ? h : w;
    const count = Math.floor((long - 0.16) / 0.1);
    for (let i = 0; i < count; i++) {
      const at = (i - (count - 1) / 2) * 0.1;
      if (sides === 'x') legs.push({ x: x + w / 2, y: y + at }, { x: x - w / 2, y: y + at, turn: Math.PI });
      else legs.push({ x: x + at, y: y + h / 2, turn: Math.PI / 2 }, { x: x + at, y: y - h / 2, turn: -Math.PI / 2 });
    }
    ground.rect(x, y, w + (sides === 'x' ? 0.42 : 0.1), h + (sides === 'y' ? 0.42 : 0.1));
  }
  board.add(many(leg(), m.tin, legs, TOP));

  const main = { x: -0.9, y: 0.35, w: 2.9, h: 2.9 };
  const carrier = add(solid(roundRect(main.w, main.h, 0.08), TOP + 0.12, TOP, 0.02), m.epoxy);
  carrier.position.set(main.x, main.y, 0);
  const lid = plate(roundRect(2.34, 2.34, 0.2), TOP + 0.3, TOP + 0.12, { bevel: 0.05, backBevel: 0.01 });
  for (const g of [lid.face, lid.edge, lid.wall]) add(g, m.nickel).position.set(main.x, main.y, 0);
  const title = label('Backend', { size: 0.4, weight: 500, material: m.engraved });
  title.position.set(main.x, main.y + 0.12, TOP + 0.302);
  const under = label('TypeScript on Node.js', { size: 0.135, weight: 500, material: m.engraved });
  under.position.set(main.x, main.y - 0.3, TOP + 0.302);
  board.add(title, under);
  const pads: Spot[] = [];
  for (let i = 0; i < 26; i++) {
    const at = (i - 12.5) * 0.1;
    pads.push(
      { x: main.x + at, y: main.y + 1.32 },
      { x: main.x + at, y: main.y - 1.32 },
      { x: main.x - 1.32, y: main.y + at, turn: Math.PI / 2 },
      { x: main.x + 1.32, y: main.y + at, turn: Math.PI / 2 },
    );
  }
  board.add(many(new BoxGeometry(0.05, 0.11, 0.008), m.gold, pads, TOP + 0.122, false));
  ground.rect(main.x, main.y, main.w, main.h);

  const plug = { x: -2.2, y: 3.13, w: 4.1, h: 0.4 };
  const shroud = plate(roundRect(plug.w, plug.h, 0.07), TOP + 0.2, TOP, {
    bevel: 0.015,
    holes: [{ outline: roundRect(plug.w - 0.22, 0.14, 0.03), bevel: 0.01 }],
  });
  for (const g of Object.values(shroud)) add(g, m.rubber).position.set(plug.x, plug.y, 0);
  const pins = Array.from({ length: 38 }, (_, i) => ({ x: plug.x + (i - 18.5) * 0.1, y: plug.y }));
  board.add(many(new RoundedBoxGeometry(0.045, 0.3, 0.12, 1, 0.01), m.gold, pins, TOP + 0.05, false));
  board.add(
    many(
      new BoxGeometry(0.045, 0.14, 0.016),
      m.tin,
      pins.map((p) => ({ x: p.x, y: p.y - 0.26 })),
      TOP + 0.01,
      false,
    ),
  );
  ground.rect(plug.x, plug.y, plug.w, plug.h + 0.3);

  ground.rect(SOCKET.x, SOCKET.y, SOCKET.w, SOCKET.h);
  const nest = plate(roundRect(SOCKET.w, SOCKET.h, 0.16), TOP + 0.16, TOP, {
    bevel: 0.02,
    holes: [{ outline: roundRect(SOCKET.w - 0.26, SOCKET.h - 0.26, 0.1), bevel: 0.02 }],
  });
  for (const g of Object.values(nest)) add(g, m.rubber).position.set(SOCKET.x, SOCKET.y, 0);
  const grid: Spot[] = [];
  for (let i = 0; i < 14; i++) for (let j = 0; j < 12; j++) grid.push({ x: (i - 6.5) * 0.175, y: (j - 5.5) * 0.175 });
  board.add(
    many(
      new CylinderGeometry(0.05, 0.05, 0.012, 16).rotateX(Math.PI / 2),
      m.gold,
      grid.map((p) => ({ x: p.x + SOCKET.x, y: p.y + SOCKET.y })),
      TOP + 0.006,
      false,
    ),
  );

  ground.rect(CRYPTO.x, CRYPTO.y, CRYPTO.w, CRYPTO.h);
  const bed: Spot[] = [];
  for (let i = 0; i < 26; i++) {
    const at = (i - 12.5) * 0.1;
    bed.push({ x: CRYPTO.x + at, y: CRYPTO.y + 1.86 }, { x: CRYPTO.x + at, y: CRYPTO.y - 1.86 });
  }
  for (let i = 0; i < 34; i++) {
    const at = (i - 16.5) * 0.1;
    bed.push(
      { x: CRYPTO.x - 1.36, y: CRYPTO.y + at, turn: Math.PI / 2 },
      { x: CRYPTO.x + 1.36, y: CRYPTO.y + at, turn: Math.PI / 2 },
    );
  }
  board.add(many(new BoxGeometry(0.055, 0.15, 0.012), m.gold, bed, TOP + 0.006, false));

  const routes: [Path, number][] = [
    [[[0.55, 1.2], [0.85, 1.2], [1.4, 1.75], [1.86, 1.75]], 12],
    [[[0.55, -0.45], [0.9, -0.45], [1.42, -0.97], [1.86, -0.97]], 11],
    [[[-2.35, 0.9], [-2.75, 0.9], [-3.15, 0.5], [-3.8, 0.5]], 18],
    [[[0.55, 0.37], [3.45, 0.37], [3.72, 0.64], [4.1, 0.64]], 6],
    [[[-0.95, 1.8], [-0.95, 2.05], [-1.5, 2.6], [-1.5, 2.8]], 18],
    [[[-0.1, -1.1], [-0.1, -1.3], [0.62, -2.02], [0.62, -2.1]], 8],
    [[[-1.75, -1.1], [-1.75, -1.35], [-2.1, -1.7], [-2.1, -1.85]], 12],
    [[[1.6, -2.62], [3.2, -2.62], [3.62, -3.04], [4.6, -3.04]], 7],
    [[[3.5, -1.0], [4.35, -1.0], [4.95, -0.4], [4.95, -0.3]], 9],
    [[[3.5, 1.95], [3.75, 1.95], [3.9, 1.8], [4.1, 1.8]], 9],
    [[[-5.6, -1.5], [-5.6, -1.9], [-5.1, -2.4], [-3.0, -2.4]], 7],
    [[[-5.6, 2.5], [-5.6, 2.8], [-5.25, 3.15], [-4.3, 3.15]], 5],
  ];
  let seed = 0;
  for (const [path, lanes] of routes) {
    for (const lane of bus(path, lanes)) {
      strips.add(lane, 0.042, TOP, 0.012, seed++);
      ground.line(lane);
    }
  }

  const fingers = Array.from({ length: 15 }, (_, i) => ({ x: 4.72 + i * 0.145, y: -3.12 }));
  board.add(many(new RoundedBoxGeometry(0.1, 0.62, 0.02, 1, 0.008), m.gold, fingers, TOP + 0.004, false));
  ground.rect(5.74, -3.12, 2.2, 0.7);

  const cans: [number, number, number, string][] = [
    [1.45, 3.05, 0, '32.768'],
    [5.6, -1.75, 0, '24.000'],
  ];
  for (const [x, y, turn, text] of cans) {
    const g = add(solid(roundRect(1.05, 0.42, 0.155), TOP + 0.26, TOP, 0.05), m.nickel);
    g.position.set(x, y, 0);
    g.rotation.z = turn;
    const mark = label(text, { size: 0.13, mono: true, material: m.engraved });
    mark.position.set(x, y, TOP + 0.262);
    board.add(mark);
    ground.rect(x, y, 1.15, 0.52);
  }
  const chokes: Spot[] = [
    { x: 4.4, y: -2.0 },
    { x: 4.4, y: -2.55 },
    { x: 6.9, y: -1.75 },
    { x: -3.25, y: -1.45 },
  ];
  board.add(many(new RoundedBoxGeometry(0.46, 0.46, 0.26, 3, 0.05), m.ferrite, chokes, TOP + 0.13));
  for (const p of chokes) ground.rect(p.x, p.y, 0.5, 0.5);

  const caps: Spot[] = [];
  const bits: Spot[] = [];
  const place = (x: number, y: number, dx: number, dy: number, count: number, list: Spot[]) => {
    const upright = dx !== 0;
    for (let i = 0; i < count; i++) {
      const p = { x: x + dx * i, y: y + dy * i, turn: upright ? Math.PI / 2 : 0 };
      if (!ground.open(p.x, p.y, upright ? 0.12 : 0.24, upright ? 0.24 : 0.12)) continue;
      list.push(p);
      ground.rect(p.x, p.y, upright ? 0.1 : 0.22, upright ? 0.22 : 0.1, 0.03);
    }
  };
  place(1.75, 3.1, 0.17, 0, 30, caps);
  place(-7.1, -1.4, 0.17, 0, 8, caps);
  place(0.98, 2.55, 0.17, 0, 5, caps);
  place(3.85, -1.5, 0, -0.17, 9, bits);
  place(-3.2, 1.9, 0, -0.17, 5, bits);
  place(-0.1, 2.35, 0.17, 0, 6, bits);
  place(5.0, -0.62, 0.17, 0, 12, caps);
  place(-7.3, 2.2, 0, -0.17, 22, bits);
  for (let i = 0; i < 150; i++) {
    const [x, y] = [(roll() - 0.5) * 14.6, (roll() - 0.5) * 6.6];
    const flat = roll() > 0.5;
    place(x, y, flat ? 0.17 : 0, flat ? 0 : 0.17, 1 + ((roll() * 4) | 0), roll() > 0.4 ? caps : bits);
  }
  const body = new RoundedBoxGeometry(0.115, 0.1, 0.09, 1, 0.008);
  const ends = mergeGeometries([
    new RoundedBoxGeometry(0.045, 0.108, 0.098, 1, 0.012).translate(-0.075, 0, 0),
    new RoundedBoxGeometry(0.045, 0.108, 0.098, 1, 0.012).translate(0.075, 0, 0),
  ])!;
  board.add(many(body, m.ceramic, caps, TOP + 0.05), many(ends, m.tin, caps, TOP + 0.05));
  const slim = new RoundedBoxGeometry(0.13, 0.1, 0.045, 1, 0.006);
  const tips = mergeGeometries([
    new BoxGeometry(0.035, 0.104, 0.05).translate(-0.082, 0, 0),
    new BoxGeometry(0.035, 0.104, 0.05).translate(0.082, 0, 0),
  ])!;
  board.add(many(slim, m.dark, bits, TOP + 0.026), many(tips, m.tin, bits, TOP + 0.026));

  const headings = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);
  for (let tries = 0; tries < 2600; tries++) {
    const lanes = 1 + ((roll() ** 1.6 * 7) | 0);
    let h = (roll() * 8) | 0;
    const path: Path = [[(roll() - 0.5) * 15, (roll() - 0.5) * 7]];
    const legsCount = 2 + ((roll() * 3) | 0);
    for (let i = 0; i < legsCount; i++) {
      const [x, y] = path[path.length - 1]!;
      const step = 0.25 + roll() * (tries < 900 ? 1.7 : 0.7);
      path.push([x + Math.cos(headings[h]!) * step, y + Math.sin(headings[h]!) * step]);
      h = (h + (roll() > 0.5 ? 1 : 7)) % 8;
    }
    const all = bus(path, lanes);
    if (!all.every((lane) => ground.clear(lane))) continue;
    for (const lane of all) {
      strips.add(lane, 0.036, TOP, 0.01, seed++);
      ground.line(lane, 0.045);
      vias.push({ x: lane[0]![0], y: lane[0]![1] });
      const end = lane[lane.length - 1]!;
      vias.push({ x: end[0], y: end[1] });
    }
  }
  for (let i = 0; i < 1500; i++) {
    const [x, y] = [(roll() - 0.5) * 15, (roll() - 0.5) * 7];
    if (!ground.open(x, y, 0.12, 0.12)) continue;
    vias.push({ x, y });
    ground.rect(x, y, 0.09, 0.09, 0.02);
  }
  const traces = add(strips.build(), m.trace);
  traces.castShadow = false;
  board.add(many(turned([[0.02, 0.014], [0.042, 0.014], [0.046, 0]], 14), m.gold, vias, TOP, false));
  board.add(many(new CylinderGeometry(0.021, 0.021, 0.004, 10).rotateX(Math.PI / 2), m.dark, vias, TOP + 0.013, false));

  const name = label('MezonQuark', { size: 0.34, material: m.silk });
  name.position.set(5.9, 2.82, TOP + 0.004);
  board.add(name);

  /* smart contract chip */
  const chip = new Group();
  const shoe = solid(roundRect(2.62, 2.32, 0.24), 0.14, 0, 0.03);
  add(shoe, m.epoxy, chip);
  const { pads: six, mid } = contacts();
  six.forEach(({ shape }, i) => {
    const pad = add(pressed(shape), m.gold, chip);
    pad.position.z = 0.135;
    pad.rotation.set([0.02, -0.014, 0.011][i % 3]!, i < 3 ? -0.022 : 0.018, 0);
  });
  add(pressed(mid), m.gold, chip).position.z = 0.135;
  six.forEach((p, i) => {
    const order = [0, 2, 4, 1, 3, 5][i]!;
    const text = label(languages[order]!, { size: 0.162, weight: 600, material: m.engraved });
    text.position.set(p.x, p.y, 0.181);
    chip.add(text);
  });
  const balls = many(new SphereGeometry(0.052, 14, 10), m.gold, grid, -0.02, false);
  chip.add(balls);

  /* three dies on one carrier */
  const crypto = new Group();
  const tray = plate(roundRect(CRYPTO.w, CRYPTO.h, 0.14), 0.16, 0, {
    bevel: 0.03,
    holes: [],
  });
  for (const g of Object.values(tray)) add(g, m.ferrite, crypto);
  const rim = merge([
    cap(roundRect(2.72, 3.72, 0.1), 0.163, true, 0, [{ outline: roundRect(2.62, 3.62, 0.08), bevel: 0 }]),
  ]);
  add(rim, m.gold, crypto);
  const dies: Mesh[] = [];
  const wires: BufferGeometry[] = [];
  const lands: Spot[] = [];
  schemes.forEach((scheme, i) => {
    const y = 1.18 - i * 1.18;
    const art = die(1024, 420, 100 + i * 17);
    const silicon = m.dies[i]!;
    silicon.map = silicon.roughnessMap = art;
    const [w, h] = [2.0, 0.8];
    const top = new Mesh(new PlaneGeometry(w, h), silicon);
    top.position.set(0, y, 0.2125);
    crypto.add(top);
    dies.push(top);
    const block = solid(roundRect(w, h, 0.02, 3), 0.212, 0.16, 0.004);
    add(block, m.nickel, crypto).position.y = y;
    const text = label(scheme, { size: 0.36, weight: 600, align: 'left', material: m.gilt });
    text.position.set(-0.86, y, 0.216);
    crypto.add(text);
    for (const side of [-1, 1]) {
      for (let k = 0; k < 24; k++) {
        const x = (k - 11.5) * 0.079;
        wires.push(wire(x, y + side * (h / 2 - 0.035), x * 1.05, y + side * (h / 2 + 0.115)));
        lands.push({ x: x * 1.05, y: y + side * (h / 2 + 0.115) });
      }
    }
  });
  add(mergeGeometries(wires)!, m.gold, crypto).castShadow = false;
  crypto.add(many(new BoxGeometry(0.045, 0.075, 0.006), m.gold, lands, 0.163, false));

  chip.position.set(SOCKET.x, SOCKET.y, TOP + 0.06);
  crypto.position.set(CRYPTO.x, CRYPTO.y, TOP + 0.01);
  return { board, chip, crypto, dies };
}

/** Hair-thin gold wire in an arc from a die to its carrier. */
function wire(x0: number, y0: number, x1: number, y1: number) {
  const steps = 8;
  const r = 0.0075;
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const z = 0.214 + (0.166 - 0.214) * t + Math.sin(Math.PI * Math.min(1, t * 1.08)) * 0.075;
    return new Vector3(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z);
  });
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < steps; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dir = b.clone().sub(a);
    const g = new CylinderGeometry(r, r, dir.length() * 1.06, 5, 1, true);
    g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    parts.push(g);
  }
  return mergeGeometries(parts)!;
}

