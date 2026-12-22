import { FLOAT32, texture, type GL } from '../gl/context.ts';
import type { Look } from '../gl/develop.ts';
import { sceneProgram } from '../gl/field.ts';
import { clamp, linear, mix, random, settle, unit, type Vec3 } from '../gl/math.ts';
import type { Frame, Rig, Scene, Uniforms } from './scene.ts';

// A bubble chamber never shows a particle, only the line of bubbles it leaves.
// Here every commit is a particle. It comes out of its repository, curls one
// way if it added more than it took away and the other way if not, and the
// bigger it is, the harder it is to bend.

export type Commit = [repo: number, id: string, date: string, says: string, plus: number, minus: number];

const THREAD = /* glsl */ `
uniform sampler2D uCommits;
uniform float uCount, uShown, uPicked;

vec2 spin(vec2 a, float r, float by, float bend) {
  // Integral of exp((-by + i bend) f): a circle that tightens as the particle slows down.
  vec2 e = r * vec2(cos(bend), sin(bend)) - vec2(1.0, 0.0);
  vec2 q = vec2(-by, sign(bend));
  vec2 z = vec2(e.x * q.x + e.y * q.y, e.y * q.x - e.x * q.y) / dot(q, q);
  return vec2(a.x * z.x - a.y * z.y, a.x * z.y + a.y * z.x);
}

void thread(float id, float s, out vec4 place, out vec4 ink) {
  float n = floor(id / 3.0), lane = mod(id, 3.0) - 1.0;
  vec3 h = hash3(id + 5.0);
  if (n >= uCount) {
    // The beam everything started from, passing straight through.
    float y = gauss(id) * 1.5, tilt = gauss(id + 9.0) * 0.05;
    float x = mix(-9.0, 9.0, s);
    place = vec4(x, y + tilt * x - 0.012 * x * x * (h.x - 0.5), -1.2 - 2.0 * h.z, body(0.0030, 0.0));
    ink = vec4(vec3(1.25, 1.0, 0.72) * 0.075 * smoothstep(0.0, 0.02, uShown), 0.0);
    return;
  }
  vec4 a = texelFetch(uCommits, ivec2(int(n), 0), 0), b = texelFetch(uCommits, ivec2(int(n), 1), 0);
  vec4 tint = texelFetch(uCommits, ivec2(int(n), 2), 0);
  float turns = b.y * s, fade = exp(-b.x * turns);
  float radius = a.w * (1.0 + lane * 0.006);
  vec2 way = vec2(cos(a.z), sin(a.z)) * radius;
  vec2 p = a.xy + spin(way, fade, b.x, turns * b.w);
  float grown = smoothstep(b.z, b.z + 0.10, uShown) * 1.02;
  float drawn = smoothstep(grown, grown - 0.02, s) * step(0.001, grown);
  float picked = uPicked < 0.0 ? 0.0 : (abs(n - uPicked) < 0.5 ? 1.0 : -1.0);
  // Bubbles sit closer together as the particle loses speed.
  float bubbles = 0.62 + 0.38 * sin(s * 420.0 * (0.3 + s) + h.x * 40.0);
  float energy = (0.42 + 0.35 * abs(lane)) * bubbles * drawn;
  energy *= picked > 0.5 ? 3.2 : picked < -0.5 ? 0.42 : 1.0;
  float tip = exp(-pow((s - grown) / 0.03, 2.0)) * step(grown, 1.0);
  place = vec4(p, tint.w * s + lane * 0.004, body(picked > 0.5 ? 0.0070 : 0.0036, 0.0));
  ink = vec4(tint.rgb * energy + vec3(1.0) * tip * 0.6, 0.15);
}`;

/** What a colour takes out of white light, so it can be printed as ink. */
const asInk = (hex: string): Vec3 => linear(hex).map((v) => clamp(-Math.log(Math.max(v, 0.012)) * 0.42, 0.02, 1.9)) as Vec3;

interface Track {
  at: [number, number];
  angle: number;
  radius: number;
  slow: number;
  turns: number;
  bend: 1 | -1;
  rise: number;
}

export class Tracks implements Scene {
  readonly program;
  readonly look: Look = {
    edge: linear('#a9b9c4'),
    heart: linear('#e9efee'),
    heartAt: [0.56, 0.55, 0.95],
    low: linear('#a9b9c4'),
    horizon: [0, 0.1, 0],
    rest: linear('#f7faf8'),
    face: linear('#000000'),
    catches: 0,
    ink: 1,
    exposure: 1.0,
    bloom: 0.03,
    haze: 0.02,
    grain: 0.055,
    floor: 0,
  };
  readonly rig: Rig = {
    focus: 9.4,
    lens: 0.03,
    light: unit([0.2, 0.7, 0.7]),
    sheen: [0.9, 0.1, 0.1],
    grains: 0,
    flow: 0,
    floorY: -6,
  };
  press?: Scene['press'];
  cursor?: Scene['cursor'];
  onPick?: (commit: number | null) => void;
  /** middle of every repository's burst */
  readonly sources: Vec3[] = [];

  private readonly tracks: Track[];
  private readonly data: WebGLTexture;
  private shown = 0;
  private picked: number | null = null;
  private wait = 0;

  constructor(gl: GL, commits: Commit[], tints: string[]) {
    this.program = sceneProgram(gl, THREAD);
    const rand = random(1953);
    const sizes = tints.map((_, r) => commits.filter((c) => c[0] === r).length);
    const spots = lay(sizes);
    this.sources = spots.map(([x, y]) => [x, y, 0]);
    const seen = sizes.map(() => 0);

    this.tracks = commits.map(([repo, , , , plus, minus]) => {
      const k = seen[repo]!++, many = sizes[repo]!;
      const size = clamp(Math.log10(1 + plus + minus) / 4.3);
      // A big burst sprays forward, the way the beam was going.
      const spread = many > 8 ? 2.5 : 1.7;
      const angle = ((k * 0.618034 + 0.3) % 1 - 0.5) * 2 * spread + (rand() - 0.5) * 0.2;
      const radius = mix(0.075, 3.4, size ** 3.1) * (0.8 + 0.5 * rand());
      const slow = mix(0.10, 0.34, rand());
      const reach = mix(1.1, 4.6, size) * (0.7 + 0.5 * rand());
      const left = 1 - (reach * slow) / radius;
      const turns = Math.min(left > 0.04 ? -Math.log(left) / slow : 1e3, Math.PI * 2 * mix(4.5, 2.2, size));
      return { at: spots[repo]!, angle, radius, slow, turns, bend: plus >= minus ? 1 : -1, rise: (rand() - 0.5) * 1.6 };
    });

    const n = commits.length, data = new Float32Array(n * 3 * 4);
    this.tracks.forEach((t, i) => {
      data.set([...t.at, t.angle, t.radius], i * 4);
      data.set([t.slow, t.turns, (i / n) * 0.9, t.bend], (n + i) * 4);
      data.set([...asInk(tints[commits[i]![0]]!), t.rise], (2 * n + i) * 4);
    });
    this.data = texture(gl, n, 3, FLOAT32, false, data);
  }

  view({ time }: Pick<Frame, 'time'>) {
    return {
      eye: [Math.sin(time * 0.1) * 0.5, 0.2 + Math.sin(time * 0.13) * 0.2, 9.4] as Vec3,
      aim: [0, 0, 0] as Vec3,
      fov: 36,
      shift: [0, 0] as [number, number],
    };
  }

  /** Where a track is after the fraction `s` of its length. */
  point(i: number, s: number): Vec3 {
    const { at, angle, radius, slow, turns, bend, rise } = this.tracks[i]!;
    const f = turns * s, r = Math.exp(-slow * f);
    const e = [r * Math.cos(f * bend) - 1, r * Math.sin(f * bend)] as const, q = [-slow, bend] as const;
    const d = q[0] ** 2 + q[1] ** 2;
    const z = [(e[0] * q[0] + e[1] * q[1]) / d, (e[1] * q[0] - e[0] * q[1]) / d] as const;
    const a = [Math.cos(angle) * radius, Math.sin(angle) * radius] as const;
    return [at[0] + a[0] * z[0] - a[1] * z[1], at[1] + a[0] * z[1] + a[1] * z[0], rise * s];
  }

  private nearest({ camera, hand }: Frame) {
    let best: number | null = null, nearest = 0.035;
    for (let i = 0; i < this.tracks.length; i++) {
      for (let k = 1; k <= 28; k++) {
        const [x, y] = camera.project(this.point(i, k / 28));
        const d = Math.hypot((x - hand.at[0]) * camera.aspect, y - hand.at[1]);
        if (d < nearest) [best, nearest] = [i, d];
      }
    }
    return best;
  }

  update(frame: Frame): Uniforms {
    const { time, dt, near, hand } = frame;
    this.shown = near > 0.5 ? Math.min(1.1, this.shown + dt / 4.5) : settle(this.shown, 0, 1.5, dt);
    this.wait -= dt;
    if (this.wait < 0) {
      this.wait = 0.05;
      const found = near > 0.9 && hand.here && this.shown > 0.6 ? this.nearest(frame) : null;
      if (found !== this.picked) {
        this.picked = found;
        this.onPick?.(found);
      }
    }
    return { uTime: time, uCommits: this.data, uCount: this.tracks.length, uShown: this.shown, uPicked: this.picked ?? -1 };
  }
}

/** Puts the bursts from left to right in the order they happened. The first years go below the text. */
function lay(sizes: number[]): [number, number][] {
  const early = sizes.length - 7, heights = [1.15, -0.75, 0.95, -1.35, 0.55, -0.85, 1.35];
  return sizes.map((_, i) =>
    i < early
      ? [mix(-5.6, -2.1, i / (early - 1)), -2.0 + 0.34 * Math.sin(i * 2.4)]
      : [mix(-0.9, 5.2, (i - early) / 6), heights[i - early]!],
  );
}
