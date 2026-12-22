import gsap from 'gsap';
import { products } from './data/facts.ts';
import { start, type State } from './scene/world.ts';

const count = products.length;

/** Length of every scene, in screens of scrolling. */
export const plan = {
  hero: 1.15,
  stack: 1.6,
  interface: 1.5,
  backend: 1.5,
  chip: 1.4,
  crypto: 1.4,
  coil: 1.5,
  work: 1.4,
  products: count,
  proof: 1.7,
  hire: 2.1,
};
export type Scene = keyof typeof plan;

const names = Object.keys(plan) as Scene[];

/** Where every scene begins. */
export const at = names.reduce(
  (all, name, i) => {
    const before = names[i - 1];
    all[name] = before ? all[before] + plan[before] : 0;
    return all;
  },
  {} as Record<Scene, number>,
);

export const total = at.hire + plan.hire;

/** Camera of the first screen and of every product: the light wall is hung for this view. */
export const front = { yaw: 0, pitch: 3, dist: 37, tx: 0, ty: 0.5, tz: 0, shift: 0, fov: 27 };

const stand: Partial<State> = { x: 4.7, y: -1.45, z: 0, rx: -5, ry: -24, rz: 0.6, env: 1.22, key: 1.35 };
/** further back, so the headline keeps its last letters */
const greet: Partial<State> = { x: 8.5, y: -2.1, z: -6, rx: -5, ry: -25, rz: 0.6, env: 1.3, key: 1.45 };

/** The whole camera journey as one timeline; its time is the scroll position in screens. */
export function compose() {
  const s: State = { ...start, ...front, ...greet, turn: -14, aperture: 10, focus: -1 };
  const tl = gsap.timeline({ paused: true });
  const move = (when: number, length: number, to: Partial<State>, ease = 'power2.inOut') =>
    tl.to(s, { ...to, duration: length, ease }, when);
  const drift = (when: number, length: number, to: Partial<State>) => move(when, length, to, 'none');

  /* the device lies down and comes apart */
  drift(0, 0.5, { ry: -17, turn: 4 });
  move(0.4, 0.8, { wall: 0, bloom: 0.17 }, 'power1.in');
  move(0.5, 1.25, { rx: -90, ry: 0, rz: 0, x: 0, y: 3, z: 0, yaw: 33, ty: 5.2, pitch: 13, dist: 50, shift: 0.13, halo: 1.5 });
  move(0.8, 1.2, { open: 1 }, 'power1.inOut');
  move(0.6, 1.15, { turn: 62, env: 1.25, key: 1.25, light: 1.1 });
  drift(1.95, 0.45, { yaw: 26, turn: 74, dist: 49 });

  /* the display turns to the reader */
  const a = at.interface;
  move(a - 0.4, 0.9, { face: 17, keys: 17, dial: 15, glass: -2.55, glassDown: 1.35 });
  move(a - 0.35, 0.95, { yaw: -17, pitch: 26, dist: 27, tx: -1.9, ty: 7.9, tz: 0, shift: 0.215, turn: 8, aperture: 110 });
  move(a - 0.2, 0.85, { viewTilt: 42 });
  move(a - 0.2, 0.6, { screen: 2 }, 'power3.inOut');
  drift(a + 0.6, 0.5, { yaw: -9, pitch: 23, dist: 25.6, turn: 24 });
  move(a + 0.6, 0.45, { screen: 4 }, 'power3.inOut');

  /* down to the board */
  const b = at.backend;
  move(b - 0.4, 0.8, { panel: 15, glass: 14, glassDown: 0, viewTilt: 20, chip: -1.1, crypto: 13 });
  move(b - 0.36, 0.95, { yaw: -34, pitch: 23, dist: 13, tx: 0.6, ty: 3.35, tz: 0.1, shift: 0.24, turn: -10, aperture: 120, flow: 4 });
  drift(b + 0.59, 0.55, { yaw: -22, pitch: 28, dist: 12.2, turn: 8 });

  /* the gold chip */
  const c = at.chip;
  move(c - 0.36, 0.9, { yaw: -23, pitch: 31, dist: 9.4, tx: 5.5, ty: 5.25, tz: -1, shift: 0.2, turn: -6, aperture: 95 });
  move(c - 0.2, 0.75, { chip: 1.3, chipTilt: 20 }, 'power3.inOut');
  drift(c + 0.55, 0.5, { yaw: -8, pitch: 34, dist: 8.8, turn: 24 });

  /* three dies */
  const d = at.crypto;
  move(d - 0.34, 0.8, { chip: -1.1, chipTilt: 0 });
  move(d - 0.34, 0.9, { yaw: 24, pitch: 40, dist: 10.8, tx: -5.3, ty: 4.75, tz: -0.4, shift: 0.205, turn: 34 });
  move(d - 0.3, 0.85, { crypto: 0.4, cryptoTilt: 17 }, 'power3.out');
  drift(d + 0.56, 0.5, { yaw: 10, pitch: 44, dist: 10.1, turn: 8 });

  /* the antenna */
  const e = at.coil;
  move(e - 0.4, 0.3, { shade: 0 }, 'none');
  move(e - 0.36, 0.8, { board: 13, chip: 13, crypto: 13, frame: 15.5, cryptoTilt: 0 });
  move(e - 0.36, 0.95, { yaw: -20, pitch: 38, dist: 17.6, tx: 0.2, ty: -1.6, tz: 1.0, shift: 0.26, turn: 26, waves: 5, flow: 0, aperture: 80, env: 1, key: 0.55 });
  drift(e + 0.6, 0.5, { yaw: -7, pitch: 42, dist: 16.6, turn: 48 });

  /* back together, on its feet, wall on */
  const f = at.work;
  const home = { dial: 0, keys: 0, glass: 0, face: 0, panel: 0, chip: 0, crypto: 0, board: 0, frame: 0, viewTilt: 0, glassDown: 0 };
  move(f - 0.4, 0.75, { ...home, waves: 0 }, 'power2.inOut');
  move(f - 0.4, 0.8, { yaw: 24, pitch: 12, dist: 52, tx: 0, ty: 5, tz: 0, shift: 0, aperture: 0, turn: 60 });
  move(f, 0.35, { shade: 1 }, 'none');
  move(f + 0.05, 0.75, { open: 0 });
  tl.set(s, { page: 1, lit: 0, wall: 1, screen: 0 }, f - 0.05);
  move(f + 0.4, 0.7, { ...front, ...stand, aperture: 10, halo: 1, light: 1, turn: -10, bloom: 0.2 });
  move(f + 0.6, 0.55, { lit: 1 }, 'power1.inOut');

  /* seven products, a slightly different angle for each */
  const g = at.products;
  const poses: Partial<State>[] = [
    { ry: -19, rx: -5, dist: 36.4, turn: 8 },
    { ry: -28, rx: -2, dist: 35.6, turn: -16 },
    { ry: -14, rx: -8, dist: 36.4, turn: 14 },
    { ry: -25, rx: 0, dist: 35.6, turn: -6 },
    { ry: -17, rx: -7, dist: 36.4, turn: 20 },
    { ry: -29, rx: -3, dist: 35.6, turn: -10 },
    { ry: -20, rx: -5, dist: 36.4, turn: 6 },
  ];
  products.forEach((_, i) => move(g + i - 0.3, 0.95, { ...poses[i % poses.length], screen: i + 1 }, 'sine.inOut'));

  /* the back plate */
  const h = at.proof;
  move(h - 0.45, 0.45, { wall: 0 }, 'power1.in');
  move(h - 0.45, 0.85, { ry: -203, rx: -3, x: 6.3, y: 0.1, ty: 0.3, dist: 38.6, turn: 40, env: 1.35, key: 1.5, screen: count + 1 });
  drift(h + 0.42, 0.8, { ry: -197, turn: 64 });

  /* the signature */
  const j = at.hire;
  tl.set(s, { lit: 0, wall: 1 }, j - 0.36);
  move(j - 0.4, 1, { ...stand, ry: -381, ty: 0.5, dist: 36.4, turn: 4 });
  move(j + 0.05, 0.6, { lit: 1 }, 'power1.inOut');
  drift(j + 0.6, 0.5, { ry: -378, turn: 14 });

  tl.progress(1).progress(0);
  return { s, tl };
}

/** Which product the page is on, or -1 outside of them. */
export function productAt(t: number) {
  const i = Math.floor(t - at.products + 0.2);
  return i < 0 || t > at.proof - 0.2 ? -1 : Math.min(count - 1, i);
}
