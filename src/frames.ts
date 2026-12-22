import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(SplitText);

export interface Range {
  el: HTMLElement;
  from: number;
  to: number;
}

/** Shows one block of text at a time. Lines rise in and leave in the direction of travel. */
export class Frames {
  private items: (Range & { on: boolean; lines: Element[]; rest: HTMLElement[]; wait: number })[];
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(ranges: Range[]) {
    this.items = ranges.map((r) => {
      const split = [...r.el.querySelectorAll<HTMLElement>('[data-lines]')].map(
        (el) => new SplitText(el, { type: 'lines', mask: 'lines', linesClass: 'line', autoSplit: true, aria: 'none' }),
      );
      return {
        ...r,
        on: false,
        get lines() {
          return split.flatMap((s) => s.lines);
        },
        rest: [...r.el.querySelectorAll<HTMLElement>('[data-rise]')],
        wait: 0,
      };
    });
  }

  update(t: number, speed: number) {
    for (const f of this.items) {
      const inside = t >= f.from && t < f.to;
      if (inside === f.on) {
        f.wait = 0;
        continue;
      }
      if (inside && Math.abs(speed) > 5 && ++f.wait < 40) continue;
      f.on = inside;
      f.wait = 0;
      const forward = inside ? t - f.from < f.to - t : t >= f.to;
      if (inside) this.enter(f, forward ? 1 : -1);
      else this.leave(f, forward ? -1 : 1);
    }
  }

  private enter(f: (typeof this.items)[number], side: number) {
    f.el.classList.add('on');
    gsap.killTweensOf([...f.lines, ...f.rest]);
    if (this.calm) {
      gsap.set([...f.lines, ...f.rest], { yPercent: 0, y: 0, autoAlpha: 1 });
      return;
    }
    if (f.lines.length) {
      gsap.fromTo(
        f.lines,
        { yPercent: 112 * side, autoAlpha: 1 },
        { yPercent: 0, duration: 1.05, ease: 'expo.out', stagger: 0.055 * side },
      );
    }
    if (f.rest.length) {
      gsap.fromTo(
        f.rest,
        { y: 26 * side, autoAlpha: 0 },
        { y: 0, autoAlpha: 1, duration: 0.9, ease: 'power3.out', stagger: 0.09, delay: 0.22 },
      );
    }
  }

  private leave(f: (typeof this.items)[number], side: number) {
    const done = () => {
      if (!f.on) f.el.classList.remove('on');
    };
    gsap.killTweensOf([...f.lines, ...f.rest]);
    if (this.calm) return done();
    if (f.lines.length) gsap.to(f.lines, { yPercent: 112 * side, duration: 0.42, ease: 'power2.in', stagger: 0.015 });
    if (f.rest.length) gsap.to(f.rest, { y: 16 * side, autoAlpha: 0, duration: 0.32, ease: 'power2.in', onComplete: done });
    gsap.delayedCall(0.6, done);
  }
}
