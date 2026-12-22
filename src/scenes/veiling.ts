import type { GL } from '../gl/context.ts';
import type { Look } from '../gl/develop.ts';
import { sceneProgram } from '../gl/field.ts';
import { linear, random, settle, unit, type Vec3 } from '../gl/math.ts';
import type { Frame, Rig, Scene, Uniforms } from './scene.ts';

const BIDS = 32, BITS = 6, TOP = 2 ** BITS;

const THREAD = /* glsl */ `
uniform vec4 uBid[32];
uniform vec3 uLine;

float cloth(float c, float s, out float slope) {
  float a = c * TAU * 8.0 + 0.9 * sin(c * TAU * 1.7 + uTime * 0.22) + uTime * 0.12 + 0.5 * s;
  float b = c * TAU * 19.0 - uTime * 0.17 + 1.4 * s;
  slope = cos(a) + 0.35 * cos(b);
  return sin(a) + 0.3 * sin(b);
}

void thread(float id, float s, out vec4 place, out vec4 ink) {
  float ribbon = floor(id / 32.0), w = (mod(id, 32.0) + 0.5) / 16.0 - 1.0;
  vec3 h = hash3(id + 11.0);
  vec3 cool = vec3(0.26, 0.30, 1.0), warm = vec3(1.0, 0.72, 0.42);
  if (ribbon < 26.0) {
    // The veil. Threads hang from above the page and gather in folds.
    float c = (id + 0.5) / 832.0, slope;
    float f = cloth(c, s, slope);
    // The near corner is drawn up, so the text beside it can be read.
    float hem = mix(0.95, -2.05, smoothstep(0.045, 0.17, c));
    float y = mix(3.6, hem - 0.22 * h.x - 0.10 * f, s);
    float depth = mix(0.16, 0.50, s);
    vec3 p = vec3(mix(-1.55, 7.3, c) + 0.22 * slope * depth, y, f * depth);
    float shade = 0.10 + 0.95 * pow(0.5 + 0.5 * dot(normalize(vec2(-slope, 1.0)), normalize(vec2(-0.7, 0.7))), 2.5);
    float line = exp(-abs(y - uLine.x) / 0.035) + 0.30 * exp(-abs(y - uLine.x) / 0.22);
    float under = smoothstep(uLine.x + 0.05, uLine.x - 0.05, y);
    float energy = strand(id) * 0.62 * shade * mix(1.0, 0.55, under * uLine.y);
    energy *= smoothstep(1.0, 0.95, s);
    vec3 color = mix(cool, vec3(0.44, 0.54, 1.0), pow(shade, 2.0));
    place = vec4(p, body(0.0040, 0.05 + 0.09 * shade));
    ink = vec4(color * energy + warm * line * uLine.y * (0.25 + 0.75 * shade) * (0.35 + strand(id)), 0.25 + 1.5 * line * uLine.y);
    return;
  }
  // A bid: a small knot tied by its bidder. Nobody unties it, it only learns above or below.
  float n = floor((id - 832.0) / 6.0), lane = mod(id - 832.0, 6.0);
  vec4 bid = uBid[int(n)];
  float a = s * TAU * 5.0 + lane * TAU / 6.0, open = bid.z;
  float r = (0.075 + 0.045 * open) * bid.w;
  float wob = uTime * (0.4 + 0.3 * hash(n)) + n;
  vec3 ring = vec3(cos(a) * r * (0.55 + 0.45 * cos(a * 0.4 + wob)), sin(a) * r * (0.55 + 0.45 * sin(a * 0.6 + wob)), sin(a * 0.4 + wob) * r);
  place = vec4(vec3(bid.x, bid.y, 0.62) + ring, body(0.0038, 0.16));
  ink = vec4(mix(vec3(0.40, 0.46, 1.0) * 0.40, warm * 1.25, open) * (0.5 + 0.6 * hash(id)), 0.3 + open);
}`;

export type Step =
  | { kind: 'ready'; bids: number }
  | { kind: 'ask'; bit: number; price: number; covered: boolean }
  | { kind: 'done'; price: number; winners: number; bids: number };

export class Veiling implements Scene {
  readonly program;
  readonly look: Look = {
    edge: linear('#05060d'),
    heart: linear('#20265c'),
    heartAt: [0.66, 0.62, 0.85],
    low: linear('#05060d'),
    horizon: [0.12, 0.25, 0.8],
    rest: linear('#1d2250'),
    face: linear('#c4cbff'),
    catches: 1.7,
    ink: 0,
    exposure: 1.1,
    bloom: 0.08,
    haze: 0.035,
    grain: 0.032,
    floor: 0,
  };
  readonly rig: Rig = {
    focus: 8.6,
    lens: 0.07,
    light: unit([-0.6, 0.2, 0.7]),
    sheen: [0.55, 0.45, 0.6],
    grains: 4200,
    flow: 0.03,
    floorY: -4,
  };
  onStep?: (step: Step) => void;

  private readonly bids = new Float32Array(BIDS * 4);
  private prices: number[] = [];
  private sizes: number[] = [];
  private supply = 0;
  private line = 3.4;
  private lineShown = 0;
  private goal = 3.4;
  private clock = 0;
  private bit = -1;
  private low = 0;
  private running = false;
  private done = false;
  private readonly rand = random(29);

  constructor(gl: GL) {
    this.program = sceneProgram(gl, THREAD);
    this.deal();
  }

  view({ time }: Pick<Frame, 'time'>) {
    return {
      eye: [1.4 + Math.sin(time * 0.1) * 0.5, -0.1, 8.8] as Vec3,
      aim: [1.35, 0.35, 0] as Vec3,
      fov: 36,
      shift: [0.04, 0.02] as [number, number],
    };
  }

  private heightOf = (price: number) => -1.25 + (price / TOP) * 3.2;

  private deal() {
    const { rand } = this;
    this.prices = Array.from({ length: BIDS }, () => Math.floor(TOP * (0.08 + 0.84 * (rand() + rand()) * 0.5)));
    this.sizes = Array.from({ length: BIDS }, () => 1 + Math.floor(rand() * 9));
    this.supply = Math.round(this.sizes.reduce((a, b) => a + b, 0) * 0.42);
    this.prices.forEach((price, i) => {
      const x = -0.5 + 6.2 * ((i * 0.618034 + 0.13) % 1);
      this.bids.set([x, this.heightOf(price), 0, 0.75 + this.sizes[i]! / 14], i * 4);
    });
    this.running = this.done = false;
    this.onStep?.({ kind: 'ready', bids: BIDS });
  }

  /** The same search the real circuit makes: fix the price one bit at a time, highest first. */
  run() {
    if (this.running) return;
    if (this.done) this.deal();
    this.running = true;
    this.done = false;
    this.bit = BITS;
    this.low = 0;
    this.clock = 0.55;
  }

  private ask() {
    this.bit--;
    if (this.bit < 0) {
      this.running = false;
      this.done = true;
      this.goal = this.heightOf(this.low);
      const winners = this.prices.filter((p) => p >= this.low).length;
      this.onStep?.({ kind: 'done', price: this.low, winners, bids: BIDS });
      return;
    }
    const price = this.low + 2 ** this.bit;
    const demand = this.sizes.reduce((sum, size, i) => sum + (this.prices[i]! >= price ? size : 0), 0);
    const covered = demand >= this.supply;
    if (covered) this.low = price;
    this.goal = this.heightOf(price);
    this.onStep?.({ kind: 'ask', bit: BITS - this.bit, price, covered });
  }

  press({ hand }: Frame) {
    if (hand.at[0] < -0.25) return false;
    this.run();
    return true;
  }

  cursor({ hand }: Frame) {
    return hand.at[0] > -0.25 && !this.running ? 'pointer' : undefined;
  }

  update({ time, dt, near }: Frame): Uniforms {
    this.clock += dt;
    if (this.running && this.clock > 0.85) {
      this.clock = 0;
      this.ask();
    }
    if (!this.running && !this.done && near > 0.85 && this.clock > 3) this.run();
    this.line = settle(this.line, this.goal, 9, dt);
    this.lineShown = settle(this.lineShown, this.running || this.done ? 1 : 0, 4, dt);
    for (let i = 0; i < BIDS; i++) {
      const wins = this.done && this.prices[i]! >= this.low ? 1 : 0;
      this.bids[i * 4 + 2] = settle(this.bids[i * 4 + 2]!, wins, 3.5, dt);
    }
    return { uTime: time, uBid: this.bids, uLine: [this.line, this.lineShown, 0] };
  }
}
