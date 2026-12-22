import { clamp } from '../gl/math.ts';

const NODES = 48;

/** The navigation is a string too. It bends toward the pointer and rings when it is let go. */
export class StringNav {
  private readonly path: SVGPathElement;
  private readonly links: HTMLAnchorElement[];
  private readonly stops: SVGStopElement[];
  private painted = '';
  private readonly at = new Float32Array(NODES);
  private readonly speed = new Float32Array(NODES);
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private pointer: [number, number] | null = null;
  private still = 0;

  constructor(nav: HTMLElement) {
    this.path = nav.querySelector('path')!;
    this.links = [...nav.querySelectorAll('a')];
    this.stops = [...nav.querySelectorAll('stop')];
    nav.addEventListener('pointermove', (e) => {
      const box = this.path.ownerSVGElement!.getBoundingClientRect();
      this.pointer = [e.clientX - (box.left + box.width / 2), (e.clientY - box.top) / box.height];
      this.still = 0;
    });
    nav.addEventListener('pointerleave', () => (this.pointer = null));
    this.draw();
    addEventListener('resize', () => this.draw());
  }

  set current(index: number) {
    this.links.forEach((a, i) => (i === index ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    this.pluck((index + 1) / (this.links.length + 1), 260);
  }

  /** The string is one colour above the edge of a turning page and another below it. */
  paint(above: string, below: string, edge: number) {
    const key = above + below + (above === below ? '' : edge.toFixed(1));
    if (key === this.painted) return;
    this.painted = key;
    const box = this.path.ownerSVGElement!.getBoundingClientRect();
    const split = clamp((edge - box.top) / box.height).toFixed(4);
    this.stops.forEach((stop, i) => {
      stop.setAttribute('offset', i === 0 || i === 3 ? String(i / 3) : split);
      stop.setAttribute('stop-color', i < 2 ? above : below);
    });
    for (const a of this.links) {
      const { top, height } = a.getBoundingClientRect();
      a.style.color = top + height / 2 < edge ? above : below;
    }
  }

  pluck(where: number, strength: number) {
    if (this.calm.matches) return;
    for (let i = 1; i < NODES - 1; i++) this.speed[i]! += strength * Math.exp(-(((i / (NODES - 1) - where) / 0.09) ** 2));
    this.still = 0;
  }

  step(dt: number) {
    if (this.still > 1.5) return;
    const { at, speed, pointer } = this;
    const steps = 6, h = Math.min(dt, 1 / 40) / steps;
    let most = 0;
    for (let n = 0; n < steps; n++) {
      for (let i = 1; i < NODES - 1; i++) {
        let force = (at[i - 1]! + at[i + 1]! - 2 * at[i]!) * 22000 - speed[i]! * 5 - at[i]! * 30;
        if (pointer) {
          const near = Math.exp(-(((i / (NODES - 1) - pointer[1]) / 0.03) ** 2));
          force += near * (clamp(pointer[0], -14, 14) - at[i]!) * 9000 - near * speed[i]! * 60;
        }
        speed[i]! += force * h;
      }
      for (let i = 1; i < NODES - 1; i++) at[i]! += speed[i]! * h;
    }
    for (const v of at) most = Math.max(most, Math.abs(v));
    this.still = most < 0.05 && !pointer ? this.still + dt : 0;
    this.draw();
  }

  private draw() {
    const svg = this.path.ownerSVGElement!;
    const { width, height, top } = svg.getBoundingClientRect();
    const y = (i: number) => (i / (NODES - 1)) * height;
    let d = `M${width / 2} 0`;
    for (let i = 1; i < NODES; i++) d += `L${(width / 2 + this.at[i]!).toFixed(2)} ${y(i).toFixed(1)}`;
    this.path.setAttribute('d', d);
    this.path.ownerSVGElement!.querySelector('linearGradient')!.setAttribute('y2', height.toFixed(1));
    for (const a of this.links) {
      const box = a.getBoundingClientRect();
      const i = clamp(Math.round(((box.top + box.height / 2 - top) / height) * (NODES - 1)), 0, NODES - 1);
      a.style.setProperty('--pull', `${this.at[i]!.toFixed(2)}px`);
    }
  }
}
