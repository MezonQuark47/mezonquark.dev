import './style.css';
import gsap from 'gsap';
import Lenis from 'lenis';
import { Raycaster, Vector2, Vector3 } from 'three';
import { ledger } from './chain.ts';
import { products } from './data/facts.ts';
import { at, compose, front, plan, productAt, type Scene, total } from './director.ts';
import { type Finish, finishes } from './finishes.ts';
import { Frames, type Range } from './frames.ts';
import type { Part } from './scene/device.ts';
import { start, type State, World } from './scene/world.ts';

const root = document.documentElement;
const $ = <T extends Element>(q: string) => document.querySelector<T>(q)!;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const count = products.length;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** Follows a target like something with weight. */
class Spring {
  speed = 0;
  constructor(
    public value: number,
    private rate: number,
    private damping = 1,
  ) {}
  to(target: number, dt: number) {
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.speed += (this.rate ** 2 * (target - this.value) - 2 * this.damping * this.rate * this.speed) * h;
      this.value += this.speed * h;
    }
    return this.value;
  }
  jump(target: number) {
    this.value = target;
    this.speed = 0;
  }
}

function dress(finish: Finish) {
  root.dataset.finish = finish.id;
  const set = (name: string, value: string) => root.style.setProperty(name, value);
  set('--ground', finish.ground);
  set('--ink', finish.ink);
  set('--soft', finish.soft);
  set('--line', finish.line);
  set('--accent', finish.accent);
  set('--on-accent', finish.onAccent);
  $<HTMLMetaElement>('meta[name="theme-color"]').content = finish.ground;
}

const saved = () => finishes.find((f) => f.id === localStorage.getItem('finish')) ?? finishes[0]!;

async function begin() {
  await Promise.all(
    ['500 40px "Instrument Sans Variable"', '600 40px "Instrument Sans Variable"', '500 40px "Geist Mono Variable"'].map((f) =>
      document.fonts.load(f, 'MezonQuark 0123'),
    ),
  );
  let finish = saved();
  dress(finish);
  const world = new World($('#stage'), finish);
  products.forEach((p, i) => void world.screen.still(i + 1, `/screens/${p.id}.webp`).catch(() => {}));
  const film = (i: number) => {
    if (!calm) world.screen.film(i + 1, `/films/${products[i]!.id}.mp4`);
  };
  // starting the first decoder drops frames, so it happens behind the start screen
  film(1);

  root.classList.add('staged');
  for (const el of document.querySelectorAll<HTMLElement>('[data-scene]')) {
    el.style.setProperty('--length', String(plan[el.dataset.scene as Scene]));
  }

  const { s, tl } = compose();
  const check = ledger($('.ledger'));

  const ranges: Range[] = [];
  for (const el of document.querySelectorAll<HTMLElement>('[data-scene]')) {
    const scene = el.dataset.scene as Scene;
    const frames = [...el.querySelectorAll<HTMLElement>('.frame')];
    if (scene === 'products') {
      frames.forEach((f, i) => ranges.push({ el: f, from: at.products + i - 0.18, to: at.products + i + 0.8 }));
      continue;
    }
    const first = scene === 'hero';
    const wait = { stack: 0.35, work: 0.62, proof: 0.12, hire: 0.1 }[scene as string] ?? 0.12;
    ranges.push({
      el: frames[0]!,
      from: first ? -1 : at[scene] + wait,
      to: scene === 'hire' ? 99 : at[scene] + plan[scene] - (first ? 0.72 : scene === 'work' ? 0.2 : 0.34),
    });
  }
  const frames = new Frames(ranges);

  /* scrolling */
  history.scrollRestoration = 'manual';
  const lenis = new Lenis({ lerp: calm ? 1 : 0.11, wheelMultiplier: 0.9, autoRaf: false });
  const goal: Record<string, number> = {
    top: 0,
    stack: at.stack + 0.55,
    interface: at.interface + 0.6,
    backend: at.backend + 0.6,
    'smart-contracts': at.chip + 0.55,
    cryptography: at.crypto + 0.55,
    networks: at.coil + 0.6,
    work: at.products + 0.2,
    contracts: at.proof + 0.65,
    hire: at.hire + 0.9,
    ...Object.fromEntries(products.map((p, i) => [p.id, at.products + i + 0.2])),
  };
  const travel = (id: string, instant = false) => {
    const t = goal[id];
    if (t === undefined) return false;
    const distance = Math.abs(t - lenis.scroll / innerHeight);
    lenis.scrollTo(t * innerHeight, {
      immediate: instant || calm,
      duration: clamp(0.9 + distance * 0.16, 1, 3),
      easing: (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2),
    });
    return true;
  };
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a || !travel(a.hash.slice(1))) return;
    e.preventDefault();
    history.replaceState(null, '', a.hash === '#top' ? location.pathname : a.hash);
  });
  document.addEventListener('focusin', (e) => {
    const frame = (e.target as Element).closest<HTMLElement>('.frame');
    if (!frame || frame.classList.contains('on')) return;
    travel(frame.id || frame.closest('section')!.id);
  });

  /* wall, picture size and quality */
  const words = [['Web3 full-stack', 'developer'], [`${count} products`], ...products.map((p) => [p.name]), ['Hire me']];
  const ratios = [Math.min(devicePixelRatio, 2), 1.5, 1.25, 1, 0.8].filter((r, i, all) => i === 0 || r < all[0]!);
  let quality = 0;
  const fit = () => {
    const [w, h] = [innerWidth, innerHeight];
    world.size(w, h, ratios[quality]!);
    world.stage.write(words, w / h);
    world.aim({ ...start, ...front });
    world.stage.fit(world.camera);
    const svg = $('.leads');
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  };
  fit();
  let later = 0;
  addEventListener('resize', () => {
    clearTimeout(later);
    later = window.setTimeout(fit, 120);
  });

  /* finishes */
  const picker = $('.finish');
  for (const f of finishes) {
    const b = document.createElement('button');
    b.type = 'button';
    b.ariaLabel = f.name;
    b.style.setProperty('--swatch', f.shell);
    b.ariaPressed = String(f === finish);
    b.addEventListener('click', () => {
      finish = f;
      localStorage.setItem('finish', f.id);
      dress(f);
      world.paint(f);
      for (const o of picker.children) o.ariaPressed = String(o === b);
    });
    picker.append(b);
  }

  /* pointer */
  const mouse = { x: 0, y: 0 };
  const eye = { x: new Spring(0, 5), y: new Spring(0, 5) };
  const ray = new Raycaster();
  const handle = world.device.handle();
  const overDial = (e: PointerEvent) => {
    ray.setFromCamera(new Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), world.camera);
    handle.visible = true;
    const hit = ray.intersectObject(handle).length > 0;
    handle.visible = false;
    return hit;
  };
  let holding = false;
  let held = 0;
  let signed = false;
  addEventListener('pointermove', (e) => {
    mouse.x = (e.clientX / innerWidth) * 2 - 1;
    mouse.y = (e.clientY / innerHeight) * 2 - 1;
    const useful = productAt(t) >= 0 || t > at.hire + 0.3;
    document.body.style.cursor = useful && overDial(e) ? 'pointer' : '';
  });
  addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('a, button') || !overDial(e)) return;
    if (t > at.hire + 0.3) holding = true;
    const i = productAt(t);
    if (i >= 0) travel(products[i + 1]?.id ?? 'contracts');
  });
  for (const type of ['pointerup', 'pointercancel', 'blur'] as const) addEventListener(type, () => (holding = false));

  /* labels of the open device */
  const tags = [...document.querySelectorAll<HTMLElement>('[data-tags] li')].map((li) => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('pathLength', '1');
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('r', '3.5');
    g.append(path, dot);
    $('.leads').append(g);
    return { li, g, path, dot, anchor: world.device.anchors[li.dataset.part as Part] };
  });
  const spot = new Vector3();
  const label = (on: boolean) => {
    const [w, h] = [innerWidth, innerHeight];
    const spots = tags.map((tag) => {
      tag.anchor.getWorldPosition(spot).project(world.camera);
      return { ...tag, x: (spot.x * 0.5 + 0.5) * w, y: (0.5 - spot.y * 0.5) * h };
    });
    spots.sort((a, b) => a.y - b.y);
    let last = 0;
    spots.forEach(({ li, g, path, dot, x, y }, i) => {
      li.classList.toggle('on', on);
      g.classList.toggle('on', on);
      li.style.transitionDelay = path.style.transitionDelay = `${on ? i * 0.07 : 0}s`;
      const left = w * 0.845;
      const row = Math.max(y - h * 0.03, last + h * 0.068);
      last = row;
      path.setAttribute('d', `M${x} ${y} L${left - 58} ${row} L${left - 14} ${row}`);
      dot.setAttribute('cx', String(x));
      dot.setAttribute('cy', String(y));
      li.style.transform = `translate(${left}px, ${row}px) translateY(-50%)`;
    });
  };

  /* loop */
  const intro = { lit: 0, env: 0, rise: 1, light: 0, led: 0 };
  let t = 0;
  let last = performance.now();
  let clock = 0;
  const page = new Spring(0, 8.5);
  const screen = new Spring(0, 9.5);
  const knob = new Spring(0, 15, 0.62);

  /** Shrinks the picture on slow cards, and takes it back if that did not make it faster. */
  const times: number[] = [];
  let before = 0;
  let settled = false;
  const adapt = (ms: number) => {
    if (settled || times.push(ms) < 90) return;
    const mid = times.sort((a, b) => a - b)[45]!;
    times.length = 0;
    if (before && mid > before * 0.88) {
      quality--;
      settled = true;
    } else if (mid > 21 && quality < ratios.length - 1) {
      before = mid;
      quality++;
    } else {
      before = 0;
      return;
    }
    world.size(innerWidth, innerHeight, ratios[quality]!);
  };

  const step = (dt: number) => {
    clock += dt;
    const target = clamp(lenis.scroll / innerHeight, 0, total - 1);
    const before = t;
    t = calm || Math.abs(target - t) > 14 ? target : t + (target - t) * (1 - Math.exp(-dt * 8));
    tl.time(t);
    frames.update(t, dt > 0 ? (t - before) / dt : 0);

    const i = productAt(t);
    const live: State = { ...s };

    const list = t < at.stack ? Math.floor(clock / 2.1) % count : 0;
    world.screen.drawHome(list);

    const wanted = t > at.proof + 0.5 ? count + 2 : i >= 0 ? i + 2 : t > at.proof - 0.3 ? count + 1 : s.page;
    if (s.wall * s.lit < 0.02) page.jump(wanted);
    live.page = page.to(wanted, dt);

    const shown = i >= 0 ? i + 1 : s.screen;
    live.screen = i >= 0 || Math.abs(screen.value - shown) > 0.02 ? screen.to(shown, dt) : (screen.jump(shown), shown);

    if (t > at.stack && t < at.backend) film(3);
    for (let k = 0; k < count; k++) if (Math.abs(t - at.products - k - 0.3) < 1.5) film(k);

    const notch =
      t < at.stack ? Math.floor(clock / 2.1) : i >= 0 ? i : t < at.work ? t * 1.2 : t > at.proof - 0.3 ? count - 1 : 0;
    live.knob = knob.to(notch / count, dt);
    live.from = live.knob - 1 / 16;
    live.to = live.knob + 1 / 16;

    if (t > at.hire - 0.1) {
      held = clamp(held + (holding ? dt / 1.15 : signed ? 0 : -dt / 0.5));
      if (held >= 1 && !signed) {
        signed = true;
        $('.hold-hint').textContent = 'Signed. Now say hello.';
        gsap.fromTo('#hire .button.full', { scale: 1.12 }, { scale: 1, duration: 1.1, ease: 'elastic.out(1, 0.4)' });
      }
      world.screen.drawSign(held);
      live.from = 0;
      live.to = Math.max(held, 0.0001);
      live.led = 1 + (signed ? 1.6 + Math.sin(clock * 3) * 0.6 : held);
      live.press = holding ? 1 : 0;
    }

    /* it never stands completely still */
    const wide = clamp((s.dist - 16) / 18);
    const sway = calm ? 0 : 0.25 + wide * 0.75;
    live.y += Math.sin(clock * 0.75) * 0.13 * wide - intro.rise * 2.4;
    live.rz += Math.sin(clock * 0.52) * 0.35 * sway;
    live.ry += Math.sin(clock * 0.37) * 1.1 * sway - intro.rise * 30;
    live.yaw += eye.x.to(mouse.x, dt) * 2.6 * sway;
    live.pitch += eye.y.to(mouse.y, dt) * 1.5 * sway;
    live.turn += eye.x.value * 14;
    live.lit *= intro.lit;
    live.env *= intro.env;
    live.key *= intro.env;
    live.rim *= intro.env;
    live.light *= intro.light;
    live.led *= intro.led;

    live.veil =
      0.9 * clamp((t - at.stack) * 3) * clamp((at.work - 0.2 - t) * 4) +
      0.5 * clamp((t - at.proof) * 4) * clamp((at.hire - 0.1 - t) * 4);

    world.draw(live, clock);
    label(t > at.stack + 0.42 && t < at.interface - 0.36);
    if (t > at.proof - 2.5 && t < at.hire) void check();
  };

  const loop = (now: number) => {
    requestAnimationFrame(loop);
    if (now - last < 7) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    if (now - last < 200) adapt(now - last);
    last = now;
    lenis.raf(now);
    step(dt);
  };

  const marks = [...document.querySelectorAll<HTMLAnchorElement>('.bar nav a:not(.button)')];
  setInterval(() => {
    const here = t >= at.proof - 0.2 && t < at.hire - 0.2 ? 2 : t >= at.work && t < at.proof ? 1 : t >= at.stack - 0.2 && t < at.work ? 0 : -1;
    marks.forEach((a, i) => a.classList.toggle('here', i === here));
  }, 250);

  const id = location.hash.slice(1);
  if (id && goal[id] !== undefined) {
    travel(id, true);
    t = goal[id]!;
  }
  tl.time(at.interface);
  await world.warm(s);
  tl.time(t);
  step(0.016);
  root.classList.add('ready');
  if (calm) Object.assign(intro, { lit: 1, env: 1, rise: 0, light: 1, led: 1 });
  else {
    gsap
      .timeline({ delay: 0.25 })
      .to(intro, { lit: 1, duration: 1.7, ease: 'power2.inOut' }, 0)
      .to(intro, { env: 1, duration: 2.2, ease: 'power2.out' }, 0.45)
      .to(intro, { rise: 0, duration: 2.6, ease: 'expo.out' }, 0.45)
      .to(intro, { light: 1, duration: 0.7, ease: 'power1.in' }, 1.25)
      .to(intro, { led: 1, duration: 0.6 }, 1.6);
  }
  requestAnimationFrame(loop);

  if (import.meta.env.DEV) {
    Object.assign(window, {
      world,
      ready: true,
      /** draws the page as it looks after standing at t for a while */
      view({ at: when, wait = 3, scene }: { at?: number; wait?: number; scene?: string }) {
        Object.assign(intro, { lit: 1, env: 1, rise: 0, light: 1, led: 1 });
        const to = scene ? goal[scene]! : when!;
        lenis.scrollTo(to * innerHeight, { immediate: true, force: true });
        t = to;
        for (let k = 0; k < wait * 30; k++) step(1 / 30);
        gsap.ticker.tick();
      },
    });
  }
}

begin().catch((e) => {
  console.error(e);
  root.classList.remove('js', 'staged');
});
