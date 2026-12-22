import type { GL } from '../gl/context.ts';
import type { Look } from '../gl/develop.ts';
import { sceneProgram } from '../gl/field.ts';
import { clamp, linear, random, settle, unit, type Vec3 } from '../gl/math.ts';
import type { Frame, Rig, Scene, Uniforms } from './scene.ts';

// The same numbers as the contract: 1.073B virtual tokens against 30 virtual
// STRK, 793.1M of the billion sold along x · y = k, 1% of the quote as a fee.
const VIRTUAL_TOKENS = 1_073e6, VIRTUAL_QUOTE = 30, FOR_SALE = 793.1e6, FEE = 0.01;
const K = VIRTUAL_TOKENS * VIRTUAL_QUOTE;
const quoteAt = (sold: number) => K / (VIRTUAL_TOKENS - sold * FOR_SALE);

const THREAD = /* glsl */ `
uniform float uSold;
uniform vec4 uTrade[16];

const float SHARE = 0.739143;
float price(float q) { return (pow(1.0 - SHARE * q, -2.0) - 1.0) / 13.697; }
vec3 curve(float q, float z) { return vec3(-3.0 + 6.1 * q, -1.35 + 3.35 * price(q), z * mix(0.35, 2.5, q * q)); }

void thread(float id, float s, out vec4 place, out vec4 ink) {
  float ribbon = floor(id / 32.0), w = (mod(id, 32.0) + 0.5) / 16.0 - 1.0;
  vec3 h = hash3(ribbon + 70.0);
  vec3 black = vec3(1.0, 0.98, 0.92);

  if (ribbon < 16.0) {
    // The curve, drawn as a sheet that opens as the price climbs.
    float z = (ribbon + 0.5 + w * 0.5) / 16.0 - 0.5;
    vec3 p = curve(s, z);
    p.y += 0.06 * sin(s * 8.0 - uTime * 0.7 + z * 5.0) * s;
    float news = 0.0;
    for (int i = 0; i < 16; i++) {
      float age = uTrade[i].y - 0.75;
      if (age > 0.0) news += exp(-pow((abs(s - uTrade[i].x) - age * 0.45) / 0.035, 2.0)) * exp(-age * 2.0);
    }
    float sold = 1.0 - smoothstep(uSold - 0.012, uSold + 0.012, s);
    float front = exp(-pow((s - uSold) / 0.012, 2.0));
    float edge = pow(abs(z) * 2.0, 6.0);
    float run = runner(s * 1.5 - uTime * 0.16 + h.x) * sold;
    float room = mix(0.30, 1.0, smoothstep(0.0, 0.75, s));
    float energy = strand(id) * room * (mix(0.12, 0.05, sold) + 0.35 * run + 0.9 * news) + edge * mix(0.10, 0.55, sold) * room + front * 0.22 * room;
    // The part that is sold is marked like a line in a document.
    vec3 marker = vec3(0.001, 0.075, 1.0) * sold * 0.11 * room;
    place = vec4(p, body(0.0044 + 0.004 * front, 0.0));
    ink = vec4(black * energy + marker, 0.6);
    return;
  }

  // One ribbon per trade. It comes out of a black bar, because nobody can say from whom.
  vec4 trade = uTrade[int(ribbon) - 16];
  vec3 g = hash3(trade.w + 3.0);
  vec3 end = curve(trade.x, (g.z - 0.5) * 0.7);
  vec3 bar = vec3(mix(-3.3, 1.5, g.x * 0.55 + trade.x * 0.45), end.y + 0.95 + 1.15 * g.y, 0.5 + 1.3 * g.z);
  bar.y = min(bar.y, 2.35);
  const float BAR = 0.2;
  float rough = (hash(id + trade.w) - 0.5) * 0.07;
  vec3 p;
  float thick, inBar = 1.0 - smoothstep(BAR - 0.004, BAR + 0.004, s);
  if (s < BAR) {
    float x = s / BAR;
    p = bar + vec3(mix(-0.46 + rough, 0.46 + rough * 0.6, x), w * 0.078 + 0.012 * sin(x * 7.0 + trade.w), 0.0);
    thick = 0.0085;
  } else {
    float t = (s - BAR) / (1.0 - BAR);
    vec3 from = bar + vec3(0.46 + rough * 0.6, w * 0.078 + 0.012 * sin(7.0 + trade.w), 0.0);
    vec3 to = end + vec3(w * 0.012, 0.0, w * 0.05);
    p = bezier(from, from + vec3(0.9, w * 0.10, 0.0), to + vec3(0.15, 1.1, 0.4) + vec3(w * 0.12, 0.0, 0.0), to, t);
    thick = 0.0040;
  }
  float buying = step(0.0, trade.z);
  float at = mix(1.0 - s, s, buying), head = trade.y * 1.35;
  float shown = smoothstep(head, head - 0.12, at) * smoothstep(13.0, 9.0, trade.y);
  float tip = exp(-pow((at - head) / 0.05, 2.0));
  vec3 color = mix(vec3(0.25, 1.35, 1.15), vec3(1.55, 0.42, 0.95), buying);
  float energy = (strand(id) * 0.7 + 0.8 * tip) * mix(1.0, 0.4, s);
  place = vec4(p, body(thick, 0.0));
  ink = vec4(mix(color * energy, black * 1.9, inBar) * shown, 0.3 * (1.0 - inBar));
}`;

export interface Trade {
  buy: boolean;
  tokens: number;
  quote: number;
  yours: boolean;
}

export class Hushcurve implements Scene {
  readonly program;
  readonly look: Look = {
    edge: linear('#c9c1ab'),
    heart: linear('#f4efe2'),
    heartAt: [0.56, 0.55, 0.85],
    low: linear('#c9c1ab'),
    horizon: [0, 0.1, 0],
    rest: linear('#c0b699'),
    face: linear('#000000'),
    catches: 0,
    ink: 1,
    exposure: 1.15,
    bloom: 0.02,
    haze: 0.012,
    grain: 0.045,
    floor: 0,
  };
  readonly rig: Rig = {
    focus: 9.2,
    lens: 0.05,
    light: unit([0.2, 0.9, 0.4]),
    sheen: [0.6, 0.35, 0.5],
    grains: 3500,
    flow: 0.06,
    floorY: -4,
  };
  onTrade?: (trade: Trade) => void;
  sold = 0.36;

  private shown = 0.36;
  private readonly trades = new Float32Array(16 * 4);
  private slot = 0;
  private wait = 1.2;
  private readonly rand = random(11);

  constructor(gl: GL) {
    this.program = sceneProgram(gl, THREAD);
    for (let i = 0; i < 16; i++) this.trades.set([0.04 + 0.3 * this.rand(), 2 + i * 0.7, this.rand() < 0.3 ? -1 : 1, i * 7.3], i * 4);
  }

  view({ time }: Pick<Frame, 'time'>) {
    return {
      eye: [-2.6 + Math.sin(time * 0.13) * 0.4, 1.7, 9.0] as Vec3,
      aim: [0, 0.25, 0] as Vec3,
      fov: 36,
      shift: [0.2, 0.1] as [number, number],
    };
  }

  trade(share: number, yours = false) {
    const before = this.sold;
    this.sold = clamp(before + share, 0.02, 1);
    const moved = quoteAt(this.sold) - quoteAt(before);
    const buy = share > 0;
    this.trades.set([this.sold, 0, buy ? 1 : -1, this.rand() * 900], this.slot * 4);
    this.slot = (this.slot + 1) % 16;
    this.onTrade?.({
      buy,
      tokens: Math.abs(this.sold - before) * FOR_SALE,
      quote: Math.abs(moved) * (buy ? 1 / (1 - FEE) : 1 - FEE),
      yours,
    });
    if (this.sold >= 1) this.sold = 0.04;
  }

  press({ hand }: Frame) {
    if (hand.at[0] < -0.25) return false;
    this.trade(0.035 + 0.04 * this.rand(), true);
    this.wait = 1.6;
    return true;
  }

  cursor({ hand }: Frame) {
    return hand.at[0] > -0.25 ? 'pointer' : undefined;
  }

  update({ time, dt, near }: Frame): Uniforms {
    for (let i = 0; i < 16; i++) this.trades[i * 4 + 1]! += dt;
    this.wait -= dt;
    if (this.wait < 0 && near > 0.6) {
      this.wait = 1.1 + this.rand() * 2;
      this.trade(this.rand() < 0.36 && this.sold > 0.12 ? -0.02 * (0.4 + this.rand()) : 0.03 * (0.4 + this.rand()));
    }
    this.shown = settle(this.shown, this.sold, 5, dt);
    return { uTime: time, uSold: this.shown, uTrade: this.trades };
  }
}
