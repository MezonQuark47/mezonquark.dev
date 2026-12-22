import type { GL } from '../gl/context.ts';
import type { Look } from '../gl/develop.ts';
import { sceneProgram } from '../gl/field.ts';
import { linear, random, settle, unit, type Vec3 } from '../gl/math.ts';
import type { Frame, Rig, Scene, Uniforms } from './scene.ts';

const SEATS = 8;
const ROLES = ['a Shade', 'a Shade', 'the Oracle', 'the Warden', 'the Jester', 'a Villager', 'a Villager', 'a Villager'];

const THREAD = /* glsl */ `
uniform vec4 uSeat[8];
uniform vec4 uVerdict;
uniform float uTurn;

const vec3 KNOT = vec3(0.0, 1.05, 0.0);
vec3 seatAt(float i) {
  float a = TAU * (i + 0.5) / 8.0 + uTurn;
  return vec3(2.85 * cos(a), -0.72, 2.0 * sin(a));
}
vec3 tangle(float a, vec3 h) {
  vec3 p = vec3(sin(a * 2.1 + h.x * 40.0) + 0.6 * sin(a * 5.3 + h.y * 30.0), sin(a * 2.7 + h.y * 40.0) + 0.6 * sin(a * 4.1 + h.z * 30.0), sin(a * 3.3 + h.z * 40.0) + 0.6 * sin(a * 5.9 + h.x * 30.0));
  return p / (0.6 + length(p) * 0.62);
}

void thread(float id, float s, out vec4 place, out vec4 ink) {
  float ribbon = floor(id / 32.0), w = (mod(id, 32.0) + 0.5) / 16.0 - 1.0;
  float seat = mod(ribbon, 8.0), kind = floor(ribbon / 8.0);
  vec4 state = uSeat[int(seat)];
  vec3 base = seatAt(seat);
  vec3 h = hash3(id + 300.0);
  vec3 amber = vec3(1.0, 0.42, 0.075), moon = vec3(0.16, 0.36, 1.0);
  float gutter = 0.82 + 0.18 * sin(uTime * (5.0 + seat) + seat * 9.0) * sin(uTime * 3.1 + seat);

  if (kind < 1.0) {
    // The cage of the lantern, each wire running down one side and up the other.
    float a = TAU * (w * 0.5 + 0.5) + uTime * 0.1 + seat;
    float t = s * TAU;
    float y = 0.36 * cos(t), r = 0.235 * sin(t) * (1.0 - 0.22 * smoothstep(-0.2, 0.36, y));
    place = vec4(base + vec3(cos(a) * r, y + 0.36, sin(a) * r), body(0.0036, 0.10));
    float lit = mix(0.05, 0.40, state.x) * gutter;
    ink = vec4(mix(moon, amber, 0.25 + 0.75 * state.x) * strand(id) * lit * 1.4, 0.6 * state.x);
    return;
  }
  if (kind < 2.0) {
    // The flame inside it.
    float up = s, lick = sin(uTime * 7.0 + h.x * 9.0 - up * 5.0) * 0.022 * up + sin(uTime * 3.0 + seat) * 0.014 * up;
    float a = h.y * TAU, r = 0.055 * sqrt(h.x) * (1.0 - up * up) * (0.7 + sin(up * 3.14) * 0.6);
    float tall = (0.17 + 0.16 * h.z) * mix(0.15, 1.0, state.x) * gutter;
    place = vec4(base + vec3(cos(a) * r + lick, 0.18 + up * tall, sin(a) * r), body(0.0046, 0.0));
    ink = vec4(mix(vec3(1.0, 0.62, 0.22), amber, up) * 0.95 * state.x * (1.0 - up * 0.7), 1.6 * state.x);
    return;
  }

  // Every lantern sends the same kind of thread into the knot. What is inside stays inside.
  float phase = fract(h.x + kind * 0.31);
  vec3 from = base + vec3(w * 0.03, 0.74, 0.0), toward = normalize(vec3(from.x, 0.0, from.z));
  float spin = uTime * 0.35 + phase * 6.0;
  vec3 door = KNOT + 0.5 * tangle(spin, h);
  vec3 p;
  float inKnot = 0.0;
  const float ARC = 0.42;
  float out_ = uVerdict.y * step(h.y, 0.55);
  if (s < ARC) {
    float t = s / ARC;
    p = bezier(from, from + vec3(0.0, 0.75 + 0.2 * h.z, 0.0), KNOT + toward * 1.25 + vec3(0.0, 0.55 + 0.25 * h.y, 0.0), door, t);
  } else {
    float t = (s - ARC) / (1.0 - ARC);
    p = KNOT + 0.5 * tangle(spin + t * 5.5, h) * (0.92 + 0.16 * sin(uTime * 1.3 + h.z * 6.0));
    inKnot = 1.0;
    if (out_ > 0.0) {
      float q = smoothstep(0.35, 1.0, t);
      vec3 goal = seatAt(uVerdict.x) + vec3(w * 0.04, 0.8, 0.0);
      vec3 leave = KNOT + 0.5 * tangle(spin + 0.35 * 5.5, h);
      vec3 way = bezier(leave, KNOT + vec3(0.0, 1.0, 0.0), goal + vec3(0.0, 1.2, 0.0), goal, q);
      p = mix(p, way, out_ * smoothstep(0.3, 0.45, t));
    }
  }
  float vote = exp(-pow((s / ARC - state.y * 1.25) / 0.07, 2.0)) * step(0.001, state.y) * (1.0 - inKnot);
  // Light from above gives the knot its shape.
  float round_ = mix(1.0, 0.25 + 1.5 * pow(max(0.0, 0.5 + 0.5 * dot(normalize(p - KNOT), normalize(vec3(-0.5, 0.75, 0.45)))), 2.5), inKnot);
  float quiet = strand(id) * mix(0.34, 0.085, inKnot) * mix(0.25, 1.0, state.x) * round_;
  float answer = out_ * smoothstep(0.55, 0.8, s) * 0.45;
  vec3 color = mix(moon, vec3(0.75, 0.86, 1.0), 0.25 + 0.4 * inKnot);
  vec3 energy = color * quiet * (1.0 + 2.2 * uVerdict.z * inKnot) + vec3(0.9, 0.95, 1.0) * vote * 1.3 + vec3(1.0, 0.30, 0.10) * answer * (0.4 + strand(id));
  place = vec4(p, body(0.0036, mix(0.03, 0.10, inKnot)));
  ink = vec4(energy, 0.35 + vote * 3.0);
}`;

export type Round = { kind: 'open' } | { kind: 'counting' } | { kind: 'verdict'; seat: number; role: string };

export class Ciphervale implements Scene {
  readonly program;
  readonly look: Look = {
    edge: linear('#04060c'),
    heart: linear('#16233c'),
    heartAt: [0.38, 0.52, 0.8],
    low: linear('#06080f'),
    horizon: [0.4, 0.3, 0.35],
    rest: linear('#243659'),
    face: linear('#e0cba6'),
    catches: 1.5,
    ink: 0,
    exposure: 1.15,
    bloom: 0.12,
    haze: 0.05,
    grain: 0.034,
    floor: 0.65,
  };
  readonly rig: Rig = {
    focus: 8.4,
    lens: 0.10,
    light: unit([0, 1, 0.3]),
    sheen: [0.55, 0.4, 0.9],
    grains: 5500,
    flow: 0.05,
    floorY: -0.8,
  };
  onRound?: (round: Round) => void;

  private readonly seats = new Float32Array(SEATS * 4);
  private readonly alive = Array.from({ length: SEATS }, () => true);
  private readonly verdict = new Float32Array(4);
  private votes: (number | null)[] = new Array(SEATS).fill(null);
  private clock = 0;
  private phase: 'open' | 'counting' | 'verdict' = 'open';
  private mine: number | null = null;
  private turn = 0;
  private readonly rand = random(5);
  private roles = this.deal();

  constructor(gl: GL) {
    this.program = sceneProgram(gl, THREAD);
    for (let i = 0; i < SEATS; i++) this.seats[i * 4] = 1;
  }

  view({ time }: Pick<Frame, 'time'>) {
    return {
      eye: [Math.sin(time * 0.09) * 0.5, 2.5, 8.6] as Vec3,
      aim: [0, 0.25, 0] as Vec3,
      fov: 41,
      shift: [-0.4, 0.06] as [number, number],
    };
  }

  seatAt(i: number): Vec3 {
    const a = (Math.PI * 2 * (i + 0.5)) / SEATS + this.turn;
    return [2.85 * Math.cos(a), -0.4, 2 * Math.sin(a)];
  }

  private under({ camera, hand }: Frame) {
    let best = -1, nearest = 0.17;
    for (let i = 0; i < SEATS; i++) {
      if (!this.alive[i]) continue;
      const [x, y] = camera.project(this.seatAt(i));
      const d = Math.hypot((x - hand.at[0]) * camera.aspect, y - hand.at[1]);
      if (d < nearest) [best, nearest] = [i, d];
    }
    return best;
  }

  press(frame: Frame) {
    const seat = this.under(frame);
    if (seat < 0 || this.phase !== 'open') return seat >= 0;
    this.mine = seat;
    this.count();
    return true;
  }

  cursor(frame: Frame) {
    return this.phase === 'open' && this.under(frame) >= 0 ? 'pointer' : undefined;
  }

  private deal() {
    return ROLES.map((role) => ({ role, at: this.rand() })).sort((a, b) => a.at - b.at).map(({ role }) => role);
  }

  private count() {
    this.phase = 'counting';
    this.clock = 0;
    const living = this.alive.flatMap((ok, i) => (ok ? [i] : []));
    this.votes = this.alive.map((ok) => (ok ? living[Math.floor(this.rand() * living.length)]! : null));
    this.onRound?.({ kind: 'counting' });
  }

  private resolve() {
    const tally = new Array<number>(SEATS).fill(0);
    for (const v of this.votes) if (v !== null) tally[v]!++;
    if (this.mine !== null) tally[this.mine]! += 1;
    const most = Math.max(...tally), seat = tally.indexOf(most);
    this.phase = 'verdict';
    this.clock = 0;
    this.verdict[0] = seat;
    this.onRound?.({ kind: 'verdict', seat: seat + 1, role: this.roles[seat]! });
  }

  private reset() {
    this.phase = 'open';
    this.clock = 0;
    this.mine = null;
    if (this.alive.filter(Boolean).length < 4) {
      this.alive.fill(true);
      this.roles = this.deal();
    }
    this.onRound?.({ kind: 'open' });
  }

  update({ time, dt, near }: Frame): Uniforms {
    const { seats, verdict } = this;
    if (near > 0.5) this.clock += dt;
    this.turn += dt * 0.035;
    if (this.phase === 'open' && this.clock > 9) this.count();
    if (this.phase === 'counting' && this.clock > 2.6) this.resolve();
    if (this.phase === 'verdict' && this.clock > 1.1) this.alive[verdict[0]!] = false;
    if (this.phase === 'verdict' && this.clock > 5) this.reset();
    for (let i = 0; i < SEATS; i++) {
      seats[i * 4] = settle(seats[i * 4]!, this.alive[i] ? 1 : 0, this.alive[i] ? 2 : 5, dt);
      const start = i * 0.16;
      seats[i * 4 + 1] = this.phase === 'counting' && this.alive[i] ? Math.max(0, (this.clock - start) / 1.1) : 0;
    }
    verdict[1] = settle(verdict[1]!, this.phase === 'verdict' && this.clock < 4 ? 1 : 0, 5, dt);
    verdict[2] = settle(verdict[2]!, this.phase === 'counting' && this.clock > 0.9 ? 1 : 0, 4, dt);
    return { uTime: time, uSeat: seats, uVerdict: verdict, uTurn: this.turn };
  }
}
