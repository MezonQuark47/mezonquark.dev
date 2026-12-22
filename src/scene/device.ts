import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  Object3D,
  PlaneGeometry,
} from 'three';
import { contracts, languages, networks, products, schemes, services } from '../data/facts.ts';
import { buildBoard } from './board.ts';
import {
  cap,
  circle,
  coil,
  dish,
  type Hole,
  knurl,
  merge,
  type Outline,
  plate,
  roundRect,
  shift,
  solid,
  turned,
} from './geometry.ts';
import type { Materials } from './materials.ts';
import { SCREEN_H, SCREEN_W, type Screen } from './screen.ts';
import { label } from './textures.ts';

export const W = 16.6;
export const H = 8.2;
const R = 1.35;
const VIEW_X = -2.3;
const DIAL = { x: 5.8, y: 0.95 };
const KEYS = { y: -2.3, xs: [4.86, 6.74] };

export const PARTS = ['dial', 'keys', 'glass', 'face', 'panel', 'chip', 'crypto', 'board', 'frame', 'coil', 'back'] as const;
export type Part = (typeof PARTS)[number];

/** How far each layer travels when the device is open. */
const OPEN: Record<Part, number> = {
  dial: 9.7,
  keys: 7.9,
  glass: 7.7,
  face: 5.8,
  panel: 3.8,
  chip: 1.1,
  crypto: 1.9,
  board: 0,
  frame: -2.5,
  coil: -4.5,
  back: -6.4,
};

/** Outer layers leave first and arrive last. */
const DELAY: Record<Part, number> = {
  dial: 0,
  keys: 0.06,
  glass: 0.1,
  face: 0.18,
  panel: 0.26,
  chip: 0.36,
  crypto: 0.36,
  board: 0.3,
  frame: 0.22,
  coil: 0.14,
  back: 0.05,
};

const ease = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);

function star(r: number): Outline {
  return Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2;
    const k = r * (0.86 + 0.14 * Math.cos(a * 6));
    return { x: Math.cos(a) * k, y: Math.sin(a) * k, nx: Math.cos(a), ny: Math.sin(a) };
  });
}

export class Device {
  readonly root = new Group();
  readonly parts = {} as Record<Part, Group>;
  readonly anchors = {} as Record<Part, Object3D>;
  /** turns with the page */
  readonly knob = new Group();
  readonly button: Group;
  private rest: Record<Part, number>;

  constructor(
    private m: Materials,
    screen: Screen,
  ) {
    for (const p of PARTS) {
      this.parts[p] = new Group();
      this.anchors[p] = new Object3D();
      this.parts[p].add(this.anchors[p]);
      this.root.add(this.parts[p]);
    }
    this.button = this.dial();
    this.keys();
    this.glass();
    this.face();
    this.panel(screen);
    this.inside();
    this.frame();
    this.coil();
    this.back();

    this.rest = Object.fromEntries(PARTS.map((p) => [p, this.parts[p].position.z])) as Record<Part, number>;
    this.anchors.dial.position.set(DIAL.x + 2, DIAL.y, 1.3);
    this.anchors.glass.position.set(VIEW_X + 5.5, 1.4, 0.8);
    this.anchors.board.position.set(7.6, -1.4, 0.05);
    this.anchors.chip.position.set(1.2, 0.3, 0.16);
    this.anchors.crypto.position.set(1.45, 0.9, 0.16);
    this.anchors.coil.position.set(6.1, -1.2, 0.05);
    this.anchors.back.position.set(8.2, -1.6, -0.65);
  }

  /** open 0 is assembled, 1 is taken apart; extra moves single layers further along the axis */
  pose(open: number, extra: Partial<Record<Part, number>>) {
    for (const p of PARTS) {
      const d = DELAY[p];
      const t = ease(Math.min(1, Math.max(0, (open - d) / (1 - 0.36))));
      const more = extra[p] ?? 0;
      this.parts[p].position.z = this.rest[p] + OPEN[p] * t + more;
      this.parts[p].visible = more < 11.9;
    }
  }

  private add(part: Object3D, g: BufferGeometry, mat: Material, x = 0, y = 0, z = 0) {
    const mesh = new Mesh(g, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    part.add(mesh);
    return mesh;
  }

  private dial() {
    const { m, knob } = this;
    const part = this.parts.dial;
    knob.position.set(DIAL.x, DIAL.y, 0.8);
    part.add(knob);
    this.add(knob, turned([[1.86, 0.1], [1.9, 0.08], [1.9, 0.02], [1.84, 0]], 160), m.edge);
    this.add(knob, knurl(1.87, 0.1, 0.84, 132, 0.052), m.grip);
    this.add(
      knob,
      turned([[1.62, 0.95], [1.76, 0.95], [1.785, 0.94], [1.865, 0.86], [1.87, 0.84]], 160),
      m.edge,
    );
    this.add(knob, dish(0.82, 1.62, 0.945, 0.05, { steps: 160 }), m.lathed);
    this.add(knob, turned([[0.8, 0.82], [0.8, 0.915], [0.82, 0.93]], 96), m.dark);
    this.add(knob, cap(circle(1.8, 96), 0.02, false), m.dark);
    const index = this.add(knob, new BoxGeometry(0.075, 0.5, 0.03), m.gold, 0, 1.34, 0.925);
    index.castShadow = false;
    const button = new Group();
    knob.add(button);
    this.add(button, dish(0, 0.7, 0.965, 0.045), m.lathed);
    this.add(button, turned([[0.7, 0.965], [0.735, 0.955], [0.755, 0.93], [0.755, 0.8]], 128), m.edge);

    const led = this.add(part, dish(1.99, 2.09, 0.812, 0, { steps: 200, rows: 2, around: 1 }), m.led, DIAL.x, DIAL.y);
    led.castShadow = led.receiveShadow = false;
    return button;
  }

  private keys() {
    const { m } = this;
    const part = this.parts.keys;
    for (const x of KEYS.xs) {
      const k = plate(roundRect(1.62, 0.7, 0.35, 12), 0.92, 0.7, { bevel: 0.05, backBevel: 0.01 });
      this.add(part, k.face, m.shell, x, KEYS.y);
      this.add(part, k.edge, m.edge, x, KEYS.y);
      this.add(part, k.wall, m.frame, x, KEYS.y);
    }
    const cross = new Group();
    const tick = new Group();
    const bar = (parent: Object3D, w: number, x: number, y: number, turn: number) => {
      const b = this.add(parent, new PlaneGeometry(w, 0.045), m.engraved, x, y);
      b.rotation.z = turn;
      b.castShadow = false;
    };
    bar(cross, 0.32, 0, 0, Math.PI / 4);
    bar(cross, 0.32, 0, 0, -Math.PI / 4);
    bar(tick, 0.15, -0.115, -0.045, -Math.PI / 4);
    bar(tick, 0.32, 0.045, 0.015, Math.PI / 4);
    cross.position.set(KEYS.xs[0]!, KEYS.y, 0.922);
    tick.position.set(KEYS.xs[1]!, KEYS.y, 0.922);
    part.add(cross, tick);
  }

  private glass() {
    const { m } = this;
    const part = this.parts.glass;
    const shape = roundRect(11.1, 7.3, 0.6);
    const g = plate(shape, 0.835, 0.71, { bevel: 0.035 });
    this.add(part, g.face, m.glass, VIEW_X).renderOrder = 3;
    this.add(part, merge([g.edge, g.wall]), m.glassEdge, VIEW_X).renderOrder = 2;
    const print = cap(roundRect(11.06, 7.26, 0.58), 0.705, true, 0, [
      { outline: roundRect(SCREEN_W + 0.04, SCREEN_H + 0.04, 0.15, 8), bevel: 0 },
    ]);
    this.add(part, print, m.bezel, VIEW_X);
    for (const child of part.children) child.castShadow = false;
  }

  private face() {
    const { m } = this;
    const part = this.parts.face;
    const holes: Hole[] = [
      { outline: shift(roundRect(11.16, 7.36, 0.63), VIEW_X, 0), bevel: 0.035 },
      { outline: shift(circle(1.2, 80), DIAL.x, DIAL.y), bevel: 0.02 },
      ...KEYS.xs.map((x) => ({ outline: shift(roundRect(1.7, 0.78, 0.39, 12), x, KEYS.y), bevel: 0.03 })),
    ];
    const p = plate(roundRect(W, H, R), 0.8, 0.5, { bevel: 0.085, backBevel: 0.02, holes });
    this.add(part, p.face, m.shell);
    this.add(part, p.back, m.frame);
    this.add(part, p.edge, m.edge);
    this.add(part, p.wall, m.shell);
    const seat = this.add(part, dish(1.95, 2.13, 0.8045, 0, { steps: 160, rows: 2 }), m.dark, DIAL.x, DIAL.y);
    seat.castShadow = false;
    for (let i = 0; i < products.length; i++) {
      const a = Math.PI / 2 - (i / products.length) * Math.PI * 2;
      const mark = this.add(
        part,
        new PlaneGeometry(0.13, 0.035),
        m.engraved,
        DIAL.x + Math.cos(a) * 2.28,
        DIAL.y + Math.sin(a) * 2.28,
        0.802,
      );
      mark.rotation.z = a;
      mark.castShadow = false;
    }
    const name = label('MezonQuark', { size: 0.44, weight: 500, spacing: -0.02, material: m.engraved });
    name.position.set(DIAL.x, -3.38, 0.802);
    part.add(name);
  }

  private panel(screen: Screen) {
    const { m } = this;
    const part = this.parts.panel;
    const housing = plate(roundRect(SCREEN_W + 0.5, SCREEN_H + 0.5, 0.25), 0.65, 0.44, { bevel: 0.03 });
    this.add(part, housing.face, m.bezel, VIEW_X);
    this.add(part, housing.back, m.frame, VIEW_X);
    this.add(part, housing.edge, m.edge, VIEW_X);
    this.add(part, housing.wall, m.frame, VIEW_X);
    screen.mesh.position.set(VIEW_X, 0, 0.655);
    part.add(screen.mesh);
  }

  private inside() {
    const { m } = this;
    const { board, chip, crypto } = buildBoard(m, languages, schemes, services);
    this.parts.board.add(board);
    this.parts.chip.add(chip);
    this.parts.crypto.add(crypto);
    this.parts.chip.position.copy(chip.position);
    this.parts.crypto.position.copy(crypto.position);
    chip.position.set(0, 0, 0);
    crypto.position.set(0, 0, 0);
  }

  private frame() {
    const { m } = this;
    const part = this.parts.frame;
    const inner = roundRect(W - 0.72, H - 0.72, R - 0.3);
    const ring = plate(roundRect(W, H, R), 0.485, -0.485, { bevel: 0.03, holes: [{ outline: inner, bevel: 0.03 }] });
    this.add(part, ring.face, m.frame);
    this.add(part, ring.back, m.frame);
    this.add(part, ring.edge, m.edge);
    this.add(part, ring.wall, m.frame);

    const pockets: Hole[] = [];
    for (const [x, y, w, h] of [
      [-5.35, 1.75, 4.3, 2.9],
      [-0.75, 1.75, 4.3, 2.9],
      [4.7, 1.75, 6.0, 2.9],
      [-3.95, -1.75, 7.1, 2.9],
      [2.05, -1.75, 4.3, 2.9],
      [6.0, -1.75, 3.0, 2.9],
    ] as const) {
      pockets.push({ outline: shift(roundRect(w, h, 0.45), x, y), bevel: 0.02 });
    }
    const web = plate(roundRect(W - 0.7, H - 0.7, R - 0.3), -0.14, -0.3, { bevel: 0.01, holes: pockets });
    this.add(part, web.face, m.frame);
    this.add(part, web.back, m.frame);
    this.add(part, merge([web.edge, web.wall]), m.edge);
    for (const x of [-7.15, 7.15]) {
      for (const y of [-3.05, 3.05]) {
        this.add(part, turned([[0.17, 0.02], [0.32, 0.02], [0.34, 0], [0.34, -0.3]], 48), m.frame, x, y);
        this.add(part, turned([[0.09, 0.0], [0.09, 0.035], [0.17, 0.035], [0.17, 0]], 48), m.gold, x, y);
      }
    }

    const band = (w: number, h: number, x: number, y: number) =>
      this.add(part, new BoxGeometry(w, h, 0.972), m.rubber, x, y);
    for (const x of [-6.1, 6.1]) for (const y of [-1, 1]) band(0.075, 0.03, x, (y * H) / 2 - y * 0.011);
    for (const x of [-1, 1]) band(0.03, 0.075, (x * W) / 2 - x * 0.011, 2.1);

    const port = new Group();
    port.position.set(VIEW_X, -H / 2, 0);
    port.rotation.x = Math.PI / 2;
    const slot = roundRect(1.02, 0.36, 0.18, 10);
    const lip = plate(slot, 0.012, -0.1, { bevel: 0.02, holes: [{ outline: roundRect(0.92, 0.27, 0.135, 10), bevel: 0.01 }] });
    for (const g of [lip.face, lip.edge]) this.add(port, g, m.edge);
    this.add(port, cap(roundRect(0.92, 0.27, 0.135, 10), 0.002, true), m.dark);
    this.add(port, new BoxGeometry(0.66, 0.075, 0.01), m.rubber, 0, 0, 0.004);
    part.add(port);
  }

  private coil() {
    const { m } = this;
    const part = this.parts.coil;
    part.position.z = -0.44;
    this.add(part, solid(roundRect(12.9, 6.7, 1.0), 0, -0.05, 0.02), m.ferrite);
    const pitch = 0.37;
    this.add(part, coil(12.35, 6.15, 1.1, { turns: 7, pitch, width: 0.31, height: 0.05 }), m.copper);
    networks.forEach((name, i) => {
      const text = label(name, { size: 0.215, weight: 600, align: 'left', material: m.engraved });
      text.position.set(0.4, -6.15 / 2 + (i + 0.67) * pitch, 0.052);
      part.add(text);
    });
    for (const y of [-0.17, 0.17]) this.add(part, solid(roundRect(0.6, 0.24, 0.05), 0.03, 0, 0.01), m.gold, 5.6, y - 0.0);
  }

  private back() {
    const { m } = this;
    const part = this.parts.back;
    const spots = [-7.15, 7.15].flatMap((x) => [-3.05, 3.05].map((y) => ({ x, y })));
    const holes = spots.map((p) => ({ outline: shift(circle(0.25, 48), p.x, p.y), bevel: 0.03 }));
    const p = plate(roundRect(W, H, R), -0.5, -0.8, { bevel: 0.02, backBevel: 0.085, holes });
    this.add(part, p.face, m.frame);
    this.add(part, p.back, m.shell);
    this.add(part, p.edge, m.edge);
    this.add(part, p.wall, m.shell);
    for (const s of spots) {
      const head = plate(circle(0.22, 48), -0.6, -0.77, {
        bevel: 0.01,
        backBevel: 0.03,
        holes: [{ outline: star(0.12), bevel: 0.006 }],
      });
      for (const g of Object.values(head)) this.add(part, g, m.nickel, s.x, s.y);
      this.add(part, cap(circle(0.13, 24), -0.7, false), m.dark, s.x, s.y);
    }
    const text = new Group();
    text.rotation.y = Math.PI;
    text.position.z = -0.802;
    part.add(text);
    const write = (t: string, x: number, y: number, size: number, mono = false, align: 'left' | 'right' = 'left') => {
      const l = label(t, { size, mono, align, weight: mono ? 500 : 500, material: m.engraved });
      l.position.set(x, y, 0);
      text.add(l);
    };
    write('MezonQuark', -6.55, 2.95, 0.62);
    write('Web3 full-stack developer', 6.55, 2.95, 0.34, false, 'right');
    contracts.forEach((c, i) => {
      const y = 1.95 - i * 0.62;
      const rule = this.add(text, new PlaneGeometry(13.1, 0.018), m.engraved, 0, y + 0.31);
      rule.castShadow = false;
      write(c.name, -6.55, y, 0.27);
      write(c.network, -3.55, y, 0.21);
      write(c.address, 6.55, y, c.address.length > 50 ? 0.17 : 0.19, true, 'right');
    });
  }

  /** small cylinder that only marks where the pointer can grab the dial */
  handle() {
    const g = new Mesh(new CylinderGeometry(2.1, 2.1, 1.1, 24).rotateX(Math.PI / 2));
    g.position.set(DIAL.x, DIAL.y, 1.3);
    g.visible = false;
    this.parts.dial.add(g);
    return g;
  }
}
