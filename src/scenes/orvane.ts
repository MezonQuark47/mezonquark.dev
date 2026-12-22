import type { GL } from '../gl/context.ts';
import type { Look } from '../gl/develop.ts';
import { sceneProgram } from '../gl/field.ts';
import { linear, random, settle, unit, type Vec3 } from '../gl/math.ts';
import type { Frame, Rig, Scene, Uniforms } from './scene.ts';

const THREAD = /* glsl */ `
uniform vec4 uGate;

const vec3 RED = vec3(1.0, 0.085, 0.045), BLUE = vec3(0.07, 0.27, 1.0), WARM = vec3(1.0, 0.80, 0.58);

void thread(float id, float s, out vec4 place, out vec4 ink) {
  float ribbon = floor(id / 32.0), w = (mod(id, 32.0) + 0.5) / 16.0 - 1.0;
  vec3 h = hash3(id + 61.0);
  float shut = uGate.x, slip = uGate.y;

  if (ribbon < 15.0) {
    // One loop through both pools. It crosses in the middle, and only there.
    float t = TAU * (s + 0.25), rho = sqrt(h.x), a = h.y * TAU + 2.0 * t + uTime * 0.25;
    float waist = abs(sin(t));
    float thick = mix(0.10, 0.52, pow(waist, 1.4)) * rho;
    vec3 p = vec3(3.0 * sin(t), 0.92 * sin(2.0 * t), 0.35 * cos(t));
    // With the gate shut, each side keeps to itself.
    float side = p.x < 0.0 ? -1.0 : 1.0;
    p.x = mix(p.x, side * (0.95 + abs(p.x) * 0.683), shut);
    p.y += thick * cos(a);
    p.z += thick * sin(a);
    float gap = mix(1.0, smoothstep(0.0, 0.30, waist), shut);
    float run = runner(s * 2.0 - uTime * (0.16 + 0.08 * h.z) + h.x);
    vec3 color = mix(RED, BLUE, smoothstep(-0.30, 0.30, p.x));
    float energy = strand(id) * (0.24 + 1.3 * run) * mix(1.25, 0.8, waist) * gap;
    place = vec4(p, body(0.0038, 0.03));
    ink = vec4(mix(color, WARM, 0.25 * run) * energy, 0.4 + 2.0 * run);
    return;
  }

  if (ribbon < 27.0) {
    // The two pools, each turning on its own.
    float side = ribbon < 21.0 ? -1.0 : 1.0;
    float level = 1.0 + side * slip * 5.0;
    float arm = hash(ribbon + 2.0) * TAU + w * 0.5, r = mix(0.10, 0.95 * level, pow(s, 0.8)) * (0.9 + 0.2 * h.x);
    float a = arm + side * (1.9 * log(r + 0.12) - uTime * (0.22 + 0.10 / (0.3 + r)));
    vec3 p = vec3(cos(a) * r, 0.0, sin(a) * r);
    p.y = 0.05 * sin(r * 11.0 - uTime * 2.2) * r - 0.22 * exp(-r * 5.0) + (h.y - 0.5) * 0.05;
    p.yz = turn(1.02) * p.yz;
    p.x += side * 2.02;
    vec3 color = side < 0.0 ? RED : BLUE;
    float energy = strand(id) * (0.30 + 0.9 * exp(-r * 3.4)) * smoothstep(0.0, 0.06, s) * smoothstep(1.0, 0.75, s);
    place = vec4(p, body(0.0040, 0.06));
    ink = vec4(mix(color, WARM, 0.35 * exp(-r * 6.0)) * energy, 0.5);
    return;
  }

  // The gate: straight threads between two rings. Turn one ring and the waist closes.
  float a = TAU * (id - 864.0) / 160.0, twist = mix(1.05, 3.02, shut);
  float ring = 0.60, long_ = 0.62;
  vec3 p, color = mix(WARM * 0.75, vec3(1.0, 0.36, 0.10), shut);
  float energy = 0.30 + 0.55 * shut;
  if (id < 1000.0) {
    float b = a * 160.0 / 136.0;
    p = mix(vec3(-long_, ring * cos(b), ring * sin(b)), vec3(long_, ring * cos(b + twist), ring * sin(b + twist)), s);
    energy *= 0.40 + 1.1 * pow(abs(s - 0.5) * 2.0, 3.0) + 1.3 * shut * exp(-pow((s - 0.5) / 0.09, 2.0));
  } else {
    float end = id < 1012.0 ? -1.0 : 1.0, lane = mod(id, 12.0) / 12.0;
    float b = s * TAU;
    p = vec3(end * (long_ + 0.02 * lane), (ring + 0.02 * lane) * cos(b), (ring + 0.02 * lane) * sin(b));
    energy *= 1.6;
  }
  place = vec4(p, body(0.0040, 0.06));
  ink = vec4(color * energy, 0.8);
}`;

const FEE = 0.003, IN = 100, LIMIT = 0.01;

export type Guard = { kind: 'open'; now: number; floor: number } | { kind: 'shut'; now: number; floor: number };

export class Orvane implements Scene {
  readonly program;
  readonly look: Look = {
    edge: linear('#030304'),
    heart: linear('#15141a'),
    heartAt: [0.62, 0.55, 0.8],
    low: linear('#030304'),
    horizon: [0, 0.1, 0],
    rest: linear('#222027'),
    face: linear('#e8e2da'),
    catches: 1.9,
    ink: 0,
    exposure: 1.15,
    bloom: 0.11,
    haze: 0.05,
    grain: 0.034,
    floor: 0.35,
  };
  readonly rig: Rig = {
    focus: 9.0,
    lens: 0.08,
    light: unit([0, 0.8, 0.6]),
    sheen: [0.6, 0.35, 0.9],
    grains: 6500,
    flow: 0.07,
    floorY: -1.75,
  };
  onGuard?: (guard: Guard) => void;

  /** how far the price has moved since the quote the visitor saw */
  slip = 0;
  private shownSlip = 0;
  private shut = 0;
  private stopped = false;
  private clock = 0;
  private told = 0;
  private readonly rand = random(77);

  constructor(gl: GL) {
    this.program = sceneProgram(gl, THREAD);
  }

  view({ time }: Pick<Frame, 'time'>) {
    return {
      eye: [1.9 + Math.sin(time * 0.13) * 0.7, 1.4, 8.6] as Vec3,
      aim: [0, 0, 0] as Vec3,
      fov: 38,
      shift: [0.36, 0.12] as [number, number],
    };
  }

  private get now() {
    return IN * (1 - FEE) * (1 - this.slip);
  }

  private tell() {
    const seen = IN * (1 - FEE);
    this.onGuard?.({ kind: this.stopped ? 'shut' : 'open', now: this.now, floor: seen * (1 - LIMIT) });
  }

  press({ hand }: Frame) {
    if (hand.at[0] < -0.25) return false;
    // Somebody else trades first and the price moves under the order.
    this.slip += 0.004 + 0.005 * this.rand();
    if (this.slip > LIMIT && !this.stopped) {
      this.stopped = true;
      this.clock = 0;
    }
    this.tell();
    return true;
  }

  cursor({ hand }: Frame) {
    return hand.at[0] > -0.25 ? 'pointer' : undefined;
  }

  update({ time, dt, near }: Frame): Uniforms {
    this.clock += dt;
    this.told += dt;
    if (this.stopped && this.clock > 5) {
      this.stopped = false;
      this.slip = 0;
      this.tell();
    }
    if (!this.stopped) this.slip = settle(this.slip, 0.0012 * Math.sin(time * 0.9) + 0.0006 * Math.sin(time * 2.7), 0.22, dt);
    if (this.told > 0.25 && near > 0.5) {
      this.told = 0;
      this.tell();
    }
    this.shut = settle(this.shut, this.stopped ? 1 : 0, this.stopped ? 7 : 3, dt);
    this.shownSlip = settle(this.shownSlip, this.slip, 6, dt);
    return { uTime: time, uGate: [this.shut, this.shownSlip, 0, 0] };
  }
}
