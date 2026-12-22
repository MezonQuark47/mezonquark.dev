import { FLOAT32, texture, type GL } from '../gl/context.ts';
import { sceneProgram } from '../gl/field.ts';
import { add, clamp, length, linear, mix, random, scale, settle, smooth, sub, unit, type Vec3 } from '../gl/math.ts';
import type { Frame, Rig, Scene, Uniforms } from './scene.ts';
import type { Look } from '../gl/develop.ts';

// A meson is a quark and an antiquark held together by a string of field. Pull
// them apart and the string gets longer, not weaker: it takes about sixteen
// tonnes of force the whole way. Past roughly 1.2 femtometres it is cheaper for
// nature to break it and make new quarks out of the energy, so what you end up
// holding is another meson. Nobody has ever pulled a quark free.

const THREAD = /* glsl */ `
uniform vec4 uQuark[16];
uniform vec3 uTintA[8], uTintB[8], uSun, uEye;
uniform float uPairs, uTension, uArrive;
uniform sampler2D uString;

const float BALL = 0.32;

void thread(float id, float s, out vec4 place, out vec4 ink) {
  float ribbon = floor(id / 32.0), w = (mod(id, 32.0) + 0.5) / 16.0 - 1.0;
  float pair = mod(ribbon, uPairs), k = floor(ribbon / uPairs);
  int m = int(pair) * 2;
  vec3 h = hash3(ribbon + 7.0);

  vec4 q1 = uQuark[m], q2 = uQuark[m + 1];
  vec3 axis = q2.xyz - q1.xyz;
  float len = length(axis);
  vec3 U = axis / len;
  vec3 e1 = normalize(cross(vec3(0.02, 0.06, 1.0), U)), e2 = cross(U, e1);

  // Every third ribbon is a wide field line, the rest run in the rope.
  float wild = step(0.62, fract(k * 0.381966 + 0.15)) * step(uPairs, 1.5);
  float squeeze = pow(uTension, 0.7);
  float lat = mix(mix(0.10 + 0.22 * h.x, 0.05 + 0.08 * h.x, squeeze), mix(0.5 + 0.6 * h.z, 0.16 + 0.1 * h.z, squeeze), wild);
  float layer = mix(0.70 + 0.30 * fract(k * 0.618 + 0.21), 1.0, wild);
  float R = q1.w * layer;

  float spin = uTime * (0.07 + 0.09 * h.x) * (h.y > 0.5 ? 1.0 : -1.0);
  float base = TAU * fract(k * 0.618034 + 0.1 * h.z) + spin;
  float twist = mix(0.5 + 0.6 * h.y, 2.4 + 3.4 * h.y, squeeze) * (h.y > 0.5 ? 1.0 : -1.0);

  bool first = s < 0.5;
  float e = first ? s : 1.0 - s;
  vec3 Q = first ? q1.xyz : q2.xyz, X = first ? U : -U;
  vec3 p, n;
  float g, shade;

  if (e < BALL) {
    // Wound around the quark, like thread around a spool.
    float q = e / BALL, back = 1.0 - q;
    float turns = 2.0 + floor(h.x * 1.99);
    float a = lat + back * turns * TAU * mix(1.0, -1.0, wild);
    // The winding slows to a stop before the thread leaves, so it does not leave with a kink.
    float b = base + (first ? -0.5 : 0.5) * twist + back * back * (1.4 + 2.9 * h.y + spin * 3.0);
    vec3 v = cos(b) * e1 + sin(b) * e2, t = -sin(b) * e1 + cos(b) * e2;
    float wide = mix(0.24 + 0.16 * h.z, 0.055, smoothstep(0.62, 1.0, q));
    n = normalize(cos(a) * X + sin(a) * v + t * w * wide);
    p = Q + n * R;
    g = first ? 0.0 : 1.0;
  } else {
    float t = (e - BALL) / (0.5 - BALL) * 0.5;
    vec2 leave = vec2(cos(lat), sin(lat)) * R;
    float reach = mix(0.9 + 1.4 * wild + 1.1 * wild * h.y, 0.8, squeeze) * R * 1.35;
    // Wide lines leave across the axis and come round, the rope leaves straight out.
    vec2 peel = normalize(mix(vec2(cos(lat), sin(lat)), vec2(-0.3 * sin(lat), cos(lat)), wild * (1.0 - 0.8 * squeeze)));
    vec2 end = vec2(len - leave.x, leave.y);
    vec2 near = bezier(leave, leave + peel * reach, end + vec2(-peel.x, peel.y) * reach, end, t);
    g = near.x / len;
    float b = base + (first ? near.x / len - 0.5 : 0.5 - near.x / len) * twist;
    vec3 v = cos(b) * e1 + sin(b) * e2, side = -sin(b) * e1 + cos(b) * e2;
    float fan = smoothstep(0.0, 0.35, t);
    float wide = mix(0.055, mix(0.13, 0.42 + 0.3 * h.x, wild) * mix(1.0, 0.5, squeeze), fan) * R;
    float body = sin(3.14159265 * g);
    float r = near.y * mix(1.0, mix(0.55 + 0.7 * h.z, 1.0, wild), fan);
    p = Q + X * near.x + v * r + side * w * wide;
    n = v;
    if (!first) g = 1.0 - g;
    p += texture(uString, vec2(g, 0.5)).xyz * step(uPairs, 1.5);
    p += e1 * 0.05 * sin(uTime * 3.1 + g * 7.0 + pair * 2.0) * body * step(1.5, uPairs);
  }

  // Each ball hides its own far side and falls into shadow away from the light.
  float lit = dot(n, uSun);
  float facing = dot(n, normalize(uEye - p));
  float inBall = 1.0 - smoothstep(BALL - 0.02, BALL + 0.03, e);
  float round = smoothstep(-0.05, 0.55, facing) * (0.05 + 1.5 * pow(max(0.0, 0.45 + 0.55 * lit), 2.4)) + 0.25 * pow(1.0 - abs(facing), 6.0);
  shade = mix(0.75 + 0.35 * lit, round, inBall);

  float mixAt = smoothstep(0.12, 0.88, g + w * 0.16);
  vec3 tint = mix(uTintA[int(pair)], uTintB[int(pair)], mixAt);
  float white = exp(-pow((g - 0.5) / 0.2, 2.0));
  tint = mix(tint, vec3(1.0, 0.90, 0.80), white * (0.30 + 0.45 * uTension));

  float pulse = runner(s * 1.3 - uTime * (0.13 + 0.09 * h.x) + h.z + w * 0.04);
  float energy = strand(id) * (0.35 + 0.9 * h.y * h.y) * (1.0 + 3.0 * pulse) * shade;
  energy *= mix(mix(0.75, 0.55, wild) + 1.4 * uTension, 0.85, inBall);
  energy *= smoothstep(1.02, 0.7, abs(w)) * smoothstep(0.0, 0.04, e);
  // The wide lines only show once they are clear of the balls.
  energy *= mix(1.0, max(inBall, smoothstep(BALL + 0.01, BALL + 0.09, e)), wild * (1.0 - squeeze));

  float hides = mix(0.05 + 0.10 * hash(id + 0.5), 0.55 * smoothstep(-0.2, 0.3, facing), inBall);
  place = vec4(p, body(0.0040, hides));
  ink = vec4(tint * energy * uArrive, 0.4 + 2.0 * pulse);
}`;

const NODES = 64;
const BREAK_AT = 8.3;
const REST = 5.5;
const CLOSE = 0.9;

export interface Pair {
  colors: [string, string];
  /** where the small meson floats after the break, in half screens */
  home: [number, number];
  lean: number;
}

interface Quark {
  at: Vec3;
  speed: Vec3;
}

export interface MesonEvents {
  onBreak?(where: Vec3): void;
}

export class Meson implements Scene {
  readonly program;
  readonly look: Look = {
    edge: linear('#020720'),
    heart: linear('#0b2ab0'),
    heartAt: [0.5, 0.56, 0.95],
    low: linear('#0b2ab0'),
    horizon: [0, 0.1, 0],
    rest: linear('#030f4e'),
    face: linear('#dfe6ff'),
    catches: 2,
    ink: 0,
    exposure: 1.0,
    bloom: 0.10,
    haze: 0.05,
    grain: 0.028,
    floor: 0.55,
  };
  readonly rig: Rig = {
    focus: 9.7,
    lens: 0.06,
    light: unit([0.3, 0.9, 0.5]),
    sheen: [0.30, 0.55, 1.7],
    grains: 9000,
    flow: 0.05,
    floorY: -1.75,
  };

  /** one meson before the break, all of them after it */
  broken = false;
  /** 0 at rest, 1 where the string gives */
  tension = 0;
  held: 0 | 1 | null = null;
  /** seconds since the string last broke */
  since = 1e3;

  private readonly gl: GL;
  private readonly pairs: Pair[];
  private readonly events: MesonEvents;
  private readonly mother: [Quark, Quark];
  private readonly children: Quark[];
  private readonly string = new Float32Array(NODES * 4);
  private readonly stringSpeed = new Float32Array(NODES * 3);
  private readonly stringTexture: WebGLTexture;
  private readonly tints: { a: Float32Array; b: Float32Array };
  private lastSide = 0;
  private arrived = 0;

  constructor(gl: GL, pairs: Pair[], events: MesonEvents = {}) {
    this.gl = gl;
    this.pairs = pairs;
    this.events = events;
    this.program = sceneProgram(gl, THREAD);
    // The page opens with the two of them almost on top of each other, flying apart.
    const apart = matchMedia('(prefers-reduced-motion: reduce)').matches ? REST : CLOSE;
    this.mother = [
      { at: [-apart / 2, 0, 0], speed: [0, 0, 0] },
      { at: [apart / 2, 0, 0], speed: [0, 0, 0] },
    ];
    this.children = pairs.flatMap(() => [
      { at: [0, 0, 0], speed: [0, 0, 0] } as Quark,
      { at: [0, 0, 0], speed: [0, 0, 0] } as Quark,
    ]);
    this.stringTexture = texture(gl, NODES, 1, FLOAT32, !!gl.getExtension('OES_texture_float_linear'));
    this.tints = {
      a: new Float32Array(pairs.flatMap((p) => linear(p.colors[0]))),
      b: new Float32Array(pairs.flatMap((p) => linear(p.colors[1]))),
    };
  }

  view({ time }: Pick<Frame, 'time'>) {
    return {
      eye: [Math.sin(time * 0.11) * 0.5, 0.5 + Math.sin(time * 0.17) * 0.12, 10.2] as Vec3,
      aim: [0, 0, 0] as Vec3,
      fov: 35,
      shift: [0, 0.06] as [number, number],
    };
  }

  /** Distance between the two ends, in femtometres. */
  get separation() {
    return (length(sub(this.mother[1].at, this.mother[0].at)) / BREAK_AT) * 1.2;
  }

  /** The point just under a small meson, for its label. */
  under(i: number): Vec3 {
    const [a, b] = [this.children[i * 2]!.at, this.children[i * 2 + 1]!.at];
    return [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 0.3, (a[2] + b[2]) / 2];
  }

  /** Middle of the string between the two big quarks. */
  get middle(): Vec3 {
    return scale(add(this.mother[0].at, this.mother[1].at), 0.5);
  }

  /** How far the string is from rest, at `t` of its length. */
  swing(t: number) {
    return this.string[Math.round(clamp(t) * (NODES - 1)) * 4 + 1]!;
  }

  reachable(frame: Frame): 0 | 1 | null {
    if (this.broken) return null;
    let best: 0 | 1 | null = null, nearest = 0.36;
    for (const i of [0, 1] as const) {
      const [x, y] = frame.camera.project(this.mother[i].at);
      const d = Math.hypot((x - frame.hand.at[0]) * frame.camera.aspect, y - frame.hand.at[1]);
      if (d < nearest) [best, nearest] = [i, d];
    }
    return best;
  }

  press(frame: Frame) {
    this.held = this.reachable(frame);
    return this.held !== null;
  }

  release() {
    this.held = null;
  }

  cursor(frame: Frame) {
    if (this.held !== null) return 'grabbing';
    return this.reachable(frame) !== null ? 'grab' : undefined;
  }

  /** Brings all the pieces back together into one meson. */
  mend() {
    this.broken = false;
    this.held = null;
    this.tension = 0;
    this.mother.forEach((q, i) => {
      q.at = [(i - 0.5) * CLOSE, 0, 0];
      q.speed = [0, 0, 0];
    });
    this.string.fill(0);
    this.stringSpeed.fill(0);
  }

  snap(where?: Vec3) {
    if (this.broken) return;
    const [a, b] = this.mother;
    const axis = sub(b.at, a.at);
    const middle = where ?? add(a.at, scale(axis, 0.5));
    const rand = random(47);
    const n = this.children.length;
    // The pieces start where the string was, in order, and fly from there.
    this.children.forEach((q, i) => {
      const t = i / (n - 1);
      q.at = add(a.at, scale(axis, t));
      const out: Vec3 = [(t - 0.5) * 5 + (rand() - 0.5) * 7, (rand() - 0.5) * 11, (rand() - 0.5) * 6];
      q.speed = add(out, scale(i % 2 ? b.speed : a.speed, 0.2));
    });
    this.broken = true;
    this.held = null;
    this.since = 0;
    this.events.onBreak?.(middle);
  }

  private vibrate(frame: Frame) {
    const { string: y, stringSpeed: v } = this;
    const [a, b] = this.mother;
    const axis = sub(b.at, a.at), len = length(axis), U = scale(axis, 1 / len);

    // The pointer plucks the string when it crosses it.
    if (frame.hand.here && !frame.hand.down) {
      const p = frame.camera.unproject(frame.hand.at[0], frame.hand.at[1], scale(add(a.at, b.at), 0.5));
      const from = sub(p, a.at);
      const along = (from[0] * U[0] + from[1] * U[1] + from[2] * U[2]) / len;
      const off = sub(from, scale(U, along * len));
      const side = Math.sign(off[1] * U[0] - off[0] * U[1]);
      if (along > 0.12 && along < 0.88 && side !== this.lastSide && this.lastSide !== 0) {
        const vertical = frame.hand.speed[1] * frame.camera.spread * 10;
        const push = clamp(vertical, -9, 9);
        if (Math.abs(push) > 0.4) {
          const c = along * (NODES - 1);
          for (let i = 1; i < NODES - 1; i++) {
            const k = Math.exp(-(((i - c) / 7) ** 2));
            v[i * 3 + 1]! += push * k * 1.1;
            v[i * 3 + 2]! += push * k * 0.35;
          }
        }
      }
      this.lastSide = along > 0.05 && along < 0.95 ? side : 0;
    }

    const steps = 6, h = Math.min(frame.dt, 1 / 40) / steps;
    const wave = (16 + 26 * this.tension) * (NODES / len / 6);
    for (let n = 0; n < steps; n++) {
      for (let i = 1; i < NODES - 1; i++) {
        for (let c = 0; c < 3; c++) {
          const here = y[i * 4 + c]!;
          const bend = y[(i - 1) * 4 + c]! + y[(i + 1) * 4 + c]! - 2 * here;
          v[i * 3 + c] = (v[i * 3 + c]! + bend * wave * wave * h) * (1 - 1.5 * h) - here * 1.5 * h;
        }
      }
      for (let i = 1; i < NODES - 1; i++) for (let c = 0; c < 3; c++) y[i * 4 + c]! += v[i * 3 + c]! * h;
    }
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.stringTexture);
    this.gl.texSubImage2D(this.gl.TEXTURE_2D, 0, 0, 0, NODES, 1, FLOAT32.format, FLOAT32.type, y);
  }

  private bound(frame: Frame) {
    const { time, dt, local } = frame;
    const [a, b] = this.mother;
    // Scrolling pulls too, so nobody has to find the string to see it break.
    const pull = smooth(0.02, 0.62, local);
    const half = mix(REST / 2, BREAK_AT / 2 + 0.15, pull ** 1.25);
    const yaw = 0.34 + 0.16 * Math.sin(time * 0.23), tilt = 0.05 * Math.sin(time * 0.31);
    const dir: Vec3 = [Math.cos(yaw) * Math.cos(tilt), Math.sin(tilt) + 0.03, Math.sin(yaw)];
    const bob: Vec3 = [0, 0.09 * Math.sin(time * 0.7), 0];
    const homes: [Vec3, Vec3] = [add(scale(dir, -half), bob), add(scale(dir, half), scale(bob, -1))];

    this.mother.forEach((q, i) => {
      const other = this.mother[1 - i]!;
      const toward = unit(sub(other.at, q.at));
      if (this.held === i) {
        const p = frame.camera.unproject(frame.hand.at[0], frame.hand.at[1], q.at);
        q.speed = scale(sub(p, q.at), 14);
      } else {
        // The string pulls just as hard at any length.
        const string = this.held === null ? 0 : 5 * this.tension;
        const force = add(scale(sub(homes[i]!, q.at), 26), scale(toward, string));
        q.speed = scale(add(q.speed, scale(force, dt)), Math.exp(-4.2 * dt));
      }
      q.at = add(q.at, scale(q.speed, dt));
    });

    const len = length(sub(b.at, a.at));
    this.tension = settle(this.tension, clamp((len - REST) / (BREAK_AT - REST)), 14, dt);
    if (len > BREAK_AT) this.snap();
  }

  private scattered(frame: Frame) {
    const { time, dt, camera } = frame;
    const soft = smooth(0, 1.6, this.since);
    this.pairs.forEach((pair, i) => {
      const a = this.children[i * 2]!, b = this.children[i * 2 + 1]!;
      const home = camera.unproject(
        pair.home[0] + 0.012 * Math.sin(time * 0.5 + i * 2.1),
        pair.home[1] + 0.03 * Math.sin(time * 0.62 + i * 1.7),
      );
      const angle = pair.lean + 0.18 * Math.sin(time * 0.37 + i);
      const dir: Vec3 = [Math.cos(angle), Math.sin(angle), 0.35 * Math.sin(time * 0.29 + i * 1.3)];
      const half = 0.36;
      for (const [q, sign] of [[a, -1], [b, 1]] as const) {
        const force = scale(sub(add(home, scale(dir, half * sign)), q.at), 2 + 16 * soft);
        q.speed = scale(add(q.speed, scale(force, dt)), Math.exp(-(1.2 + 4 * soft) * dt));
        q.at = add(q.at, scale(q.speed, dt));
      }
    });
    this.tension = settle(this.tension, 0, 5, dt);
  }

  update(frame: Frame): Uniforms {
    this.since += frame.dt;
    this.arrived = settle(this.arrived, 1, 2.4, frame.dt);
    // The letters light up as the string gets tight.
    this.look.catches = settle(this.look.catches, this.broken ? 0.8 : 2 + 4 * this.tension, 4, frame.dt);
    if (this.broken) this.scattered(frame);
    else this.bound(frame);
    this.vibrate(frame);

    const quarks = new Float32Array(16 * 4);
    const list = this.broken ? this.children : this.mother;
    list.forEach((q, i) => quarks.set([...q.at, this.broken ? 0.2 : 0.78], i * 4));
    return {
      uTime: frame.time,
      uQuark: quarks,
      uPairs: this.broken ? this.pairs.length : 1,
      uTension: this.broken ? 0.35 : this.tension,
      uTintA: this.broken ? this.tints.a : new Float32Array([...linear('#ff4a1c'), ...new Array(21).fill(0)]),
      uTintB: this.broken ? this.tints.b : new Float32Array([...linear('#22a2ef'), ...new Array(21).fill(0)]),
      uString: this.stringTexture,
      uSun: unit([-0.45, 0.75, 0.55]),
      uEye: frame.camera.eye,
      uArrive: this.arrived,
    };
  }
}
