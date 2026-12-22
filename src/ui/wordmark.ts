import { mix } from '../gl/math.ts';
import type { Lettering } from './lettering.ts';

/** Ten letters on ten springs. The harder the string is pulled, the wider they get. */
export class Wordmark {
  private readonly letters: Lettering;
  private readonly speed: number[];

  constructor(letters: Lettering) {
    this.letters = letters;
    this.speed = letters.widths.map(() => 0);
  }

  jolt() {
    this.speed.forEach((_, i) => (this.speed[i]! -= 7 + 9 * Math.abs(Math.sin(i * 12.9898))));
  }

  /** `swing` gives how far the string is from rest above each letter. */
  step(dt: number, tension: number, swing: (t: number) => number) {
    const { widths } = this.letters;
    const n = widths.length;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, middle = 1 - Math.abs(t - 0.5) * 2;
      const goal = mix(0.12, 1, tension * (0.8 + 0.2 * middle)) + swing(t) * 0.55;
      this.speed[i]! += ((goal - widths[i]!) * 190 - this.speed[i]! * 11) * dt;
      widths[i] = Math.min(1.35, Math.max(-0.12, widths[i]! + this.speed[i]! * dt));
    }
  }
}
