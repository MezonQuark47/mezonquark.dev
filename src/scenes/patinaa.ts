import type { GL } from '../gl/context.ts';
import type { Look } from '../gl/develop.ts';
import { sceneProgram } from '../gl/field.ts';
import { linear, random, settle, unit, type Vec3 } from '../gl/math.ts';
import type { Frame, Rig, Scene, Uniforms } from './scene.ts';

const RINGS = 5;

const THREAD = /* glsl */ `
uniform vec4 uRing[5];
uniform float uStrike;

void thread(float id, float s, out vec4 place, out vec4 ink) {
  // How many threads each ring gets, from the rim inward.
  float ring, k, count;
  if (id < 384.0) { ring = 0.0; k = id; count = 384.0; }
  else if (id < 640.0) { ring = 1.0; k = id - 384.0; count = 256.0; }
  else if (id < 832.0) { ring = 2.0; k = id - 640.0; count = 192.0; }
  else if (id < 960.0) { ring = 3.0; k = id - 832.0; count = 128.0; }
  else { ring = 4.0; k = id - 960.0; count = 64.0; }
  vec4 form = uRing[int(ring)];
  float lobes = form.x, spin = (mod(ring, 2.0) < 0.5 ? 1.0 : -1.0) * uTime * 0.05;
  float phase = TAU * k / count * (ring < 0.5 ? 3.0 : ring < 1.5 ? 2.0 : 1.0);
  float a = s * TAU;
  float wave = sin(lobes * a + phase) * (0.80 + 0.20 * cos(2.0 * phase));
  float r = 2.15 * (form.y + form.z * wave);
  float relief = 0.20 * form.z * cos(lobes * a + phase) * 2.0;
  // A new plate lands from the centre out.
  float land = smoothstep(0.0, 1.0, uStrike * 2.2 - form.y * 1.2);
  relief += (1.0 - land) * 0.9 * sin(phase + a);
  float at = a + spin + form.w;
  vec3 p = vec3(cos(at) * r, sin(at) * r, relief);

  // Copper turns green as the air goes round it.
  float air = 0.5 + 0.5 * sin(at - uTime * 0.35 + 0.8 * sin(2.0 * at + uTime * 0.2) + ring * 0.9);
  float front = exp(-pow((air - 0.5) / 0.12, 2.0));
  vec3 copper = vec3(1.0, 0.30, 0.085), green = vec3(0.10, 0.95, 0.62), pale = vec3(1.0, 0.86, 0.68);
  vec3 color = mix(copper, green, smoothstep(0.3, 0.7, air));
  color = mix(color, pale, 0.40 * front);
  float shine = pow(0.5 + 0.5 * sin(at * 2.0 + uTime * 0.25), 6.0);
  float energy = strand(id) * (0.20 + 0.42 * wave * wave + 0.28 * front + 0.42 * shine) * mix(0.3, 1.0, land);
  place = vec4(p, body(0.0038, 0.06 + 0.08 * hash(id)));
  ink = vec4(color * energy, 0.5 + front);
}`;

export class Patinaa implements Scene {
  readonly program;
  readonly look: Look = {
    edge: linear('#04211f'),
    heart: linear('#0f6b5c'),
    heartAt: [0.32, 0.54, 0.8],
    low: linear('#04211f'),
    horizon: [0, 0.1, 0],
    rest: linear('#1a7566'),
    face: linear('#ffd9bd'),
    catches: 1.3,
    ink: 0,
    exposure: 1.05,
    bloom: 0.08,
    haze: 0.04,
    grain: 0.03,
    floor: 0,
  };
  readonly rig: Rig = {
    focus: 8.6,
    lens: 0.09,
    light: unit([-0.5, 0.6, 0.6]),
    sheen: [0.45, 0.4, 1.4],
    grains: 5000,
    flow: 0.04,
    floorY: -4,
  };
  onStrike?: (plate: string) => void;

  private readonly rings = new Float32Array(RINGS * 4);
  private readonly goals = new Float32Array(RINGS * 4);
  private strike = 1;

  constructor(gl: GL) {
    this.program = sceneProgram(gl, THREAD);
    this.cut(0x5a17);
    this.rings.set(this.goals);
  }

  view({ time }: Pick<Frame, 'time'>) {
    return {
      eye: [2.2 + Math.sin(time * 0.15) * 0.6, -1.7 + Math.sin(time * 0.12) * 0.3, 8.0] as Vec3,
      aim: [0, 0, 0] as Vec3,
      fov: 36,
      shift: [-0.42, -0.02] as [number, number],
    };
  }

  /** Every plate follows from its seed, so the same seed always draws the same plate. */
  private cut(seed: number) {
    const rand = random(seed);
    const lobes = [[12, 14, 16, 18, 20], [6, 8, 9, 10, 12], [5, 6, 7, 8, 10], [4, 5, 6, 8], [3, 4, 5, 6]];
    const base = [0.84, 0.62, 0.44, 0.27, 0.12], swing = [0.15, 0.19, 0.17, 0.13, 0.08];
    for (let i = 0; i < RINGS; i++) {
      const pick = lobes[i]!;
      this.goals.set([pick[Math.floor(rand() * pick.length)]!, base[i]! + (rand() - 0.5) * 0.07, swing[i]! * (0.6 + 0.7 * rand()), rand() * 6.28], i * 4);
    }
    this.onStrike?.(seed.toString(16).padStart(4, '0'));
  }

  press({ hand }: Frame) {
    if (hand.at[0] > 0.1) return false;
    this.cut(Math.floor(performance.now() * 7919) % 0xffff);
    // Lobes cannot be half a lobe, so they change at once and the threads find their own way.
    for (let i = 0; i < RINGS; i++) this.rings[i * 4] = this.goals[i * 4]!;
    this.strike = 0;
    return true;
  }

  cursor({ hand }: Frame) {
    return hand.at[0] < 0.1 ? 'pointer' : undefined;
  }

  update({ time, dt }: Frame): Uniforms {
    for (let i = 0; i < this.rings.length; i++) if (i % 4) this.rings[i] = settle(this.rings[i]!, this.goals[i]!, 4, dt);
    this.strike = Math.min(1, this.strike + dt * 0.8);
    return { uTime: time, uRing: this.rings, uStrike: this.strike };
  }
}
