import { allReady, openContext, type GL } from './gl/context.ts';
import { Develop } from './gl/develop.ts';
import { Field, type Shot } from './gl/field.ts';
import { Camera, add, clamp, mix, mix3, scale, settle, smooth, type Vec3, type View } from './gl/math.ts';
import type { Frame, Hand, Rig, Scene } from './scenes/scene.ts';
import type { Lettering } from './ui/lettering.ts';

export interface Page {
  width: number;
  height: number;
  scale: number;
}

/** Where a big name stands, in pixels. `x` is its left edge or its middle. */
export interface Stand {
  x: number;
  hang: 0 | 0.5;
  baseline: number;
  size: number;
  /** stretch the letters until the name is this wide */
  width?: number;
}

export interface World {
  scene: Scene;
  lettering?: Lettering;
  stand(page: Page): Stand;
  section: HTMLElement;
}

interface Span {
  top: number;
  hold: number;
}

const QUALITY = [
  { scale: 1, threads: 1024 },
  { scale: 0.8, threads: 1024 },
  { scale: 0.66, threads: 512 },
];

/** Keeps scroll position, pointer and scenes together and draws a frame. */
export class Director {
  readonly camera = new Camera();
  readonly hand: Hand = { at: [0, 0], speed: [0, 0], down: false, here: false };
  readonly stats = { fps: 60, level: 0 };
  worlds: World[] = [];
  time = 0;
  /** 0..n, whole numbers while a scene holds still */
  place = 0;
  onPlace?: (index: number) => void;
  /** how far the next page has come up, 0..1 */
  turn = 0;
  onFrame?: (frames: Frame[], dt: number) => void;
  /** after the picture is finished, for anything that goes on top */
  onDrawn?: () => void;

  private readonly gl: GL;
  private readonly canvas: HTMLCanvasElement;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private field: Field;
  private readonly develop: Develop;
  private page: Page = { width: 1, height: 1, scale: 1 };
  private spans: Span[] = [];
  private stands: Stand[] = [];
  private scroll = scrollY;
  private last = 0;
  private lean: [number, number] = [0, 0];
  private wind: [number, number] = [0, 0];
  private kick = 0;
  private kickAt: Vec3 = [0, 0, 0];
  private flash = 0;
  private slow = 0;
  private counted = 0;
  private index = -1;
  private holding: Scene | null = null;
  private stamp = 0;

  static open(canvas: HTMLCanvasElement) {
    const gl = openContext(canvas);
    return gl && new Director(gl, canvas);
  }

  private constructor(gl: GL, canvas: HTMLCanvasElement) {
    this.gl = gl;
    this.canvas = canvas;
    this.field = new Field(gl, QUALITY[0]!.threads, 256);
    this.develop = new Develop(gl);
  }

  get context() {
    return this.gl;
  }

  start(worlds: World[]) {
    this.worlds = worlds;
    this.measure();
    this.listen();
    this.last = performance.now();
    requestAnimationFrame(this.tick);
  }

  /** A jolt that travels out from a point, with a flash of light. */
  jolt(where: Vec3, strength: number) {
    this.kick = this.calm.matches ? 0 : strength;
    this.kickAt = where;
    this.flash = this.calm.matches ? 0 : 1;
  }

  /** Shows the inside of the threads where an element is on the page. */
  peek(which: 'place' | 'speed', box: DOMRect, show: number) {
    const { scale, height } = this.page;
    const at = [box.left, height - box.bottom, box.width, box.height].map((v) => Math.round(v * scale));
    if (which === 'place') this.develop.peek(this.field.insides.place, at, 0.7, 1, show);
    else this.develop.peek(this.field.insides.speed, at, 9, 0, show);
  }

  get threads() {
    return this.field.threads;
  }

  /** How far a stage is from the top of the window: 0 while it holds, less once it scrolls away. */
  stageTop(index: number) {
    const { top, hold } = this.spans[index]!;
    return scrollY < top ? top - scrollY : Math.min(0, top + hold - scrollY);
  }

  readonly measure = () => {
    const before = this.spans, at = before.length ? this.locate() : null;
    this.page = { width: document.documentElement.clientWidth, height: innerHeight, scale: Math.min(devicePixelRatio, 2) };
    this.spans = this.worlds.map(({ section }) => {
      const top = section.getBoundingClientRect().top + scrollY;
      return { top, hold: Math.max(1, section.offsetHeight - innerHeight) };
    });
    // Every section is as tall as the window makes it. Whoever resizes it stays where they were.
    if (at && before[at.i]!.top !== this.spans[at.i]!.top) {
      const { top, hold } = this.spans[at.i]!;
      this.scroll = top + at.local * hold + at.past * this.page.height;
      scrollTo({ top: this.scroll, behavior: 'instant' });
    }
    this.stands = this.worlds.map((world) => world.stand(this.page));
    this.stands.forEach(({ width, size }, i) => width && this.worlds[i]!.lettering?.fit(width / size + 0.09));
  };

  private listen() {
    new ResizeObserver(this.measure).observe(document.body);
    addEventListener('resize', this.measure);
    const move = (e: PointerEvent) => {
      const { hand, page } = this;
      const at: [number, number] = [(e.clientX / page.width) * 2 - 1, 1 - (e.clientY / page.height) * 2];
      const dt = clamp((e.timeStamp - this.stamp) / 1000, 0.004, 0.1);
      this.stamp = e.timeStamp;
      if (hand.here) {
        hand.speed[0] = mix(hand.speed[0], (at[0] - hand.at[0]) / dt, 0.5);
        hand.speed[1] = mix(hand.speed[1], (at[1] - hand.at[1]) / dt, 0.5);
      }
      hand.at = at;
      hand.here = true;
    };
    addEventListener('pointermove', move, { passive: true });
    addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (e.target as Element).closest('a')) return;
      move(e);
      this.hand.down = true;
      const world = this.worlds[Math.round(this.place)];
      if (world?.scene.press?.(this.frameFor(Math.round(this.place), 0))) {
        this.holding = world.scene;
        document.documentElement.classList.add('holding');
        e.preventDefault();
      }
    });
    const up = () => {
      this.hand.down = false;
      document.documentElement.classList.remove('holding');
      this.holding?.release?.(this.frameFor(Math.round(this.place), 0));
      this.holding = null;
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    document.addEventListener('pointerleave', () => (this.hand.here = false));
  }

  frameFor(index: number, dt: number): Frame {
    const span = this.spans[index]!;
    return {
      time: this.time,
      dt,
      local: clamp((this.scroll - span.top) / span.hold),
      near: 1 - clamp(Math.abs(this.place - index)),
      hand: this.hand,
      camera: this.camera,
    };
  }

  private locate() {
    const { spans, scroll, page } = this;
    let i = 0;
    while (i < spans.length - 1 && scroll >= spans[i + 1]!.top) i++;
    const span = spans[i]!;
    const past = i === spans.length - 1 ? 0 : clamp((scroll - span.top - span.hold) / page.height);
    return { i, past, local: clamp((scroll - span.top) / span.hold) };
  }

  private readonly tick = (now: number) => {
    if (this.gl.isContextLost()) return;
    requestAnimationFrame(this.tick);
    this.draw(now);
  };

  draw(now: number) {
    const real = (now - this.last) / 1000;
    this.last = now;
    const dt = clamp(real, 0.001, 1 / 24);
    const { worlds, page, hand, calm } = this;

    this.scroll = calm.matches ? scrollY : settle(this.scroll, scrollY, 14, dt);
    if (Math.abs(this.scroll - scrollY) < 0.5) this.scroll = scrollY;
    const { i, past } = this.locate();
    this.place = i + past;
    const next = Math.min(i + 1, worlds.length - 1);
    if (!allReady(this.field, this.develop, worlds[i]!.scene.program)) return;
    // The other scenes are built one at a time while this one plays.
    worlds.find((w) => !w.scene.program.ready);
    const blend = past > 0 && worlds[next]!.scene.program.ready ? past : 0;
    this.turn = blend;
    this.pace(real);
    if (!calm.matches) this.time += dt;

    const index = Math.round(this.place);
    if (index !== this.index) {
      this.index = index;
      this.onPlace?.(index);
    }

    const width = Math.round(page.width * page.scale), height = Math.round(page.height * page.scale);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const drawn = page.scale * QUALITY[this.stats.level]!.scale;
    this.develop.resize(Math.round(page.width * drawn), Math.round(page.height * drawn));

    const [A, B] = [worlds[i]!.scene, worlds[next]!.scene];
    const ease = smooth(0, 1, blend);
    this.lean = [settle(this.lean[0], hand.at[0], 2.5, dt), settle(this.lean[1], hand.at[1], 2.5, dt)];
    const frames = [this.frameFor(i, dt), this.frameFor(next, dt)] as const;
    this.look(mixView(A.view(frames[0]), blend ? B.view(frames[1]) : null, ease), width / height);

    this.field.aim(0, A.program, { ...A.update(frames[0]) });
    if (blend) this.field.aim(1, B.program, { ...B.update(frames[1]) });

    const gust = calm.matches ? 0 : 7;
    this.wind = [settle(this.wind[0], clamp(hand.speed[0], -9, 9) * gust, 18, dt), settle(this.wind[1], clamp(hand.speed[1], -9, 9) * gust, 18, dt)];
    hand.speed = [hand.speed[0] * Math.exp(-9 * dt), hand.speed[1] * Math.exp(-9 * dt)];
    const loose = Math.sin(Math.PI * blend);
    this.field.step(dt, this.time, blend, this.camera, {
      pointer: hand.at,
      wind: [this.wind[0], this.wind[1], this.holding ? 0 : 26, 0.2],
      kick: this.kick,
      kickAt: this.kickAt,
      stiff: calm.matches ? 900 : mix(95, 46, loose),
    });
    this.kick = 0;
    this.flash *= Math.exp(-5.5 * dt);

    const rig = mixRig(A.rig, B.rig, ease);
    const shot: Shot = {
      camera: this.camera,
      focus: rig.focus,
      lens: rig.lens,
      light: rig.light,
      sheen: rig.sheen,
      grains: rig.grains,
      flow: rig.flow,
      floor: rig.floorY,
    };
    this.field.draw(this.develop.sharp, shot, this.time, false);
    if (A.look.floor > 0 || (blend && B.look.floor > 0)) this.field.draw(this.develop.mirror, shot, this.time, true);

    const captions = [i, next].map((n, slot) => {
      const world = worlds[n]!;
      const { x, hang, baseline, size } = this.stands[n]!, letters = world.lettering ?? worlds[0]!.lettering!;
      const show = world.lettering && (slot === 0 || n !== i) ? 1 : 0;
      if (show) letters.place(x - (hang * letters.ems + (1 - 2 * hang) * letters.bearing) * size, baseline + this.stageTop(n), size, page);
      return { texture: letters.texture, box: letters.box, show };
    }) as [never, never];

    const horizon = 0.5 + 0.5 * this.camera.project([0, rig.floorY, 0])[1];
    this.develop.show([A.look, B.look], width, height, { time: this.time, turn: blend, flash: this.flash, floorAt: horizon + 0.1, captions });
    this.onDrawn?.();
    this.onFrame?.(blend ? [...frames] : [frames[0]], dt);

    const near = worlds[index]!.scene;
    const cursor = (this.holding ?? near).cursor?.(frames[index === i ? 0 : 1]) ?? '';
    if (document.body.style.cursor !== cursor) document.body.style.cursor = cursor;
  }

  /** Turns the camera a little toward the pointer. */
  private look(view: View, aspect: number) {
    const [x, y] = this.lean;
    this.camera.set(view, aspect);
    const { right, up } = this.camera;
    const reach = 0.045 * Math.hypot(...(view.eye.map((v, k) => v - view.aim[k]!) as Vec3));
    this.camera.set({ ...view, eye: add(view.eye, add(scale(right, x * reach), scale(up, y * reach * 0.6))) }, aspect);
  }

  /** Steps the resolution down when frames keep arriving late. */
  private pace(real: number) {
    if (real < 1e-3 || real > 0.25) return;
    this.stats.fps = mix(this.stats.fps, 1 / real, 0.05);
    this.counted++;
    if (this.counted < 50) return;
    this.slow = clamp(this.slow + (real > 1 / 42 ? 1 : -0.6), 0, 60);
    if (this.slow < 45 || this.stats.level >= QUALITY.length - 1) return;
    this.stats.level++;
    this.slow = 0;
    this.counted = 0;
    const { threads } = QUALITY[this.stats.level]!;
    if (threads !== this.field.threads) this.field = new Field(this.gl, threads, 256);
  }
}

const mixView = (a: View, b: View | null, t: number): View =>
  b && t > 0
    ? { eye: mix3(a.eye, b.eye, t), aim: mix3(a.aim, b.aim, t), fov: mix(a.fov, b.fov, t), shift: [mix(a.shift[0], b.shift[0], t), mix(a.shift[1], b.shift[1], t)] }
    : a;

const blendAll = <T extends object>(a: T, b: T, t: number): T =>
  Object.fromEntries(
    Object.entries(a).map(([key, from]) => {
      const to = (b as Record<string, unknown>)[key];
      return [key, Array.isArray(from) ? from.map((v, k) => mix(v, (to as number[])[k]!, t)) : mix(from as number, to as number, t)];
    }),
  ) as T;

const mixRig = (a: Rig, b: Rig, t: number) => (t > 0 ? blendAll(a, b, t) : a);
