import type { GL } from '../gl/context.ts';
import type { Look } from '../gl/develop.ts';
import { sceneProgram } from '../gl/field.ts';
import { clamp, linear, settle, unit, type Vec3 } from '../gl/math.ts';
import type { Frame, Rig, Scene, Uniforms } from './scene.ts';

const THREAD = /* glsl */ `
uniform float uOdds;
uniform vec4 uBee;

// A honeycomb is a Galton board: every cell is a fork, left or right.
const float ROWS = 9.0, W = 0.47, A = 0.2713546, TOP = 1.92, BASE = -2.42, FALL = 0.80;

void thread(float id, float s, out vec4 place, out vec4 ink) {
  vec3 h = hash3(id + 500.0);
  vec3 wax = vec3(0.55, 1.05, 1.55), honey = vec3(0.035, 0.36, 1.55), dark = vec3(1.5, 1.9, 2.1);

  if (id < 72.0) {
    // The comb itself, one row of cells after another.
    float row = floor(id / 8.0), lane = mod(id, 8.0);
    float unit_ = s * (row + 1.4), cell = min(floor(unit_), row + 1.0), f = unit_ - cell;
    float left = (cell - (row + 1.0) * 0.5) * W, y = TOP - 1.5 * A * row;
    vec2 p = f < 0.4 ? vec2(left, y - A * 0.5 - A * (1.0 - abs(f - 0.2) / 0.2))
                     : vec2(left + W * (f - 0.4) / 0.6, y - A * abs((f - 0.4) / 0.6 - 0.5));
    float deep = (lane / 7.0 - 0.5) * 0.34;
    place = vec4(p, deep, body(0.0040, 0.0));
    ink = vec4(wax * (0.20 + 0.20 * abs(deep) * 6.0), 0.1);
    return;
  }

  if (id < 96.0) {
    // The bee. Where it hovers decides the odds.
    float k = id - 72.0;
    vec3 p;
    vec3 color;
    if (k < 16.0) {
      float x = mix(-1.0, 1.0, s), a = s * TAU * 9.0 + k * TAU / 16.0;
      float r = 0.105 * sqrt(max(0.0, 1.0 - x * x)) * (0.86 + 0.14 * cos(x * 9.0));
      p = vec3(x * 0.155, cos(a) * r, sin(a) * r);
      float stripe = smoothstep(-0.1, 0.1, sin(x * 9.5 + 0.8));
      color = mix(dark, honey * 1.5, stripe) * 0.42;
    } else {
      float side = k < 20.0 ? 1.0 : -1.0, lane = mod(k, 4.0) / 4.0;
      float a = s * TAU, flap = sin(uTime * 46.0) * 0.7;
      vec2 loop = vec2(-0.045 + 0.075 * sin(a) * (1.0 - lane * 0.5), 0.13 * (1.0 - cos(a)) * (1.0 - lane * 0.35));
      p = vec3(loop.x, 0.075 + loop.y * cos(flap), side * (0.03 + loop.y * (0.55 + 0.45 * sin(flap))));
      color = wax * 0.32;
    }
    p.xy = turn(uBee.w) * p.xy;
    place = vec4(p * 1.25 + uBee.xyz, body(0.0042, 0.0));
    ink = vec4(color, 0.0);
    return;
  }

  // 928 drops of honey share out the bins exactly as the odds say.
  float u = (id - 95.5) / 928.0;
  float ratio = uOdds / (1.0 - uOdds), mass = pow(1.0 - uOdds, ROWS), below = 0.0, bin = 0.0;
  for (int k = 0; k < 9; k++) {
    if (u < below + mass) break;
    below += mass;
    mass *= (ROWS - bin) / (bin + 1.0) * ratio;
    bin += 1.0;
  }
  float rank = clamp((u - below) / mass, 0.0, 1.0), home = (bin - ROWS * 0.5) * W;
  float end = TOP - 1.5 * A * ROWS;
  vec3 p;
  if (s < FALL) {
    float t = s / FALL * (ROWS + 1.0) - 1.0, x = 0.0, y = TOP, right = bin;
    if (t < 0.0) {
      // Out of the bee's hands and into the first cell.
      vec2 from = uBee.xy + vec2(0.0, -0.12);
      p = vec3(bezier(from, from - vec2(0.0, 0.25), vec2(0.0, TOP + 0.35), vec2(0.0, TOP), t + 1.0), 0.0);
    } else {
      for (int r = 0; r < 9; r++) {
        float go = hash(id * 3.7 + float(r) * 19.3) * (ROWS - float(r)) < right ? 1.0 : 0.0;
        float f = clamp(t - float(r), 0.0, 1.0);
        x += (go * 2.0 - 1.0) * W * 0.5 * smoothstep(0.0, 0.56, f);
        y -= A * 0.5 * min(f * 2.0, 1.0) + A * max(0.0, f * 2.0 - 1.0);
        right -= go;
        if (f < 1.0) break;
      }
      p = vec3(x, y, 0.0);
    }
    p += vec3((h.x - 0.5) * 0.085, (h.y - 0.5) * 0.02, (h.z - 0.5) * 0.24) * smoothstep(-1.0, 0.0, t);
  } else {
    float t = (s - FALL) / (1.0 - FALL), drop = smoothstep(0.0, 0.22, t);
    float a = t * TAU * 2.0 + h.x * TAU, r = W * 0.385 * drop * (0.94 + 0.06 * h.y);
    float height = BASE + rank * mass * 3.0;
    p = vec3(home + cos(a) * r + (h.x - 0.5) * 0.085 * (1.0 - drop), mix(end, height, drop), sin(a) * r + (h.z - 0.5) * 0.24 * (1.0 - drop));
  }
  float drip = runner(s * 1.1 - uTime * (0.10 + 0.07 * h.y) + h.z);
  float piled = smoothstep(FALL, FALL + 0.05, s);
  float energy = strand(id) * mix(0.42 + 1.5 * drip, 0.55, piled);
  place = vec4(p, body(0.0040 + 0.0055 * drip * (1.0 - piled), 0.0));
  ink = vec4(honey * energy, 0.8 * drip);
}`;

export class Maybee implements Scene {
  readonly program;
  readonly look: Look = {
    edge: linear('#f3a183'),
    heart: linear('#ffe3bd'),
    heartAt: [0.34, 0.6, 0.9],
    low: linear('#f3a183'),
    horizon: [0, 0.1, 0],
    rest: linear('#fff1d8'),
    face: linear('#000000'),
    catches: 0,
    ink: 1,
    exposure: 1.0,
    bloom: 0.02,
    haze: 0.02,
    grain: 0.035,
    floor: 0,
  };
  readonly rig: Rig = {
    focus: 8.7,
    lens: 0.04,
    light: unit([0.4, 0.8, 0.5]),
    sheen: [0.75, 0.25, 0.4],
    grains: 1800,
    flow: 0.09,
    floorY: -4,
  };
  /** chance that a fork goes right */
  odds = 0.5;

  private readonly bee: Vec3 = [0, 2.5, 0.2];
  private lean = 0;

  constructor(gl: GL) {
    this.program = sceneProgram(gl, THREAD);
  }

  view({ time }: Pick<Frame, 'time'>) {
    return {
      eye: [-1.5 + Math.sin(time * 0.12) * 0.4, 0.5, 8.6] as Vec3,
      aim: [0, 0, 0] as Vec3,
      fov: 39,
      shift: [-0.42, -0.04] as [number, number],
    };
  }

  update({ time, dt, near, hand, camera }: Frame): Uniforms {
    const follows = near > 0.5 && hand.here && hand.at[0] < 0.15;
    const at = follows ? camera.unproject(hand.at[0], hand.at[1])[0] : 1.3 * Math.sin(time * 0.4);
    const goal = clamp(at, -1.7, 1.7);
    const x = settle(this.bee[0], goal, 3.2, dt);
    this.lean = settle(this.lean, clamp((goal - x) * -0.5, -0.5, 0.5), 6, dt);
    this.bee[0] = x;
    this.bee[1] = 2.5 + 0.05 * Math.sin(time * 5.1) + 0.04 * Math.sin(time * 2.3);
    this.odds = clamp(0.5 + x * 0.2, 0.14, 0.86);
    return { uTime: time, uOdds: this.odds, uBee: [...this.bee, this.lean] };
  }
}
