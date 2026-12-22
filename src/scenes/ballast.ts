import type { GL } from '../gl/context.ts';
import type { Look } from '../gl/develop.ts';
import { sceneProgram } from '../gl/field.ts';
import { clamp, linear, unit, type Vec3 } from '../gl/math.ts';
import type { Frame, Rig, Scene, Uniforms } from './scene.ts';

const SEA = /* glsl */ `
float sea(vec2 p) {
  float t = uTime;
  return 0.16 * sin(p.x * 0.75 + p.y * 0.55 + t * 0.75) + 0.11 * sin(p.x * 1.35 - p.y * 0.9 - t * 0.95 + 1.0)
       + 0.06 * sin(p.x * 2.6 + p.y * 1.7 + t * 1.5 + 2.0) + 0.035 * sin(p.x * 4.3 - p.y * 3.1 + t * 2.1);
}`;

const THREAD = /* glsl */ `
uniform vec2 uTilt;
uniform float uHeave;
${SEA}
vec3 sway(vec3 p) {
  p.xy = turn(uTilt.x) * p.xy;
  p.zy = turn(uTilt.y) * p.zy;
  return p + vec3(0.0, uHeave, 0.0);
}

void thread(float id, float s, out vec4 place, out vec4 ink) {
  float ribbon = floor(id / 32.0), w = (mod(id, 32.0) + 0.5) / 16.0 - 1.0;
  vec3 h = hash3(id + 900.0), rh = hash3(ribbon + 33.0);
  vec3 gold = vec3(1.0, 0.50, 0.12), foam = vec3(0.72, 0.94, 1.0), deep = vec3(0.03, 0.50, 0.72);
  vec3 lamp = sway(vec3(0.0, 2.55, 0.0));

  if (ribbon < 22.0) {
    // The sea, one thread per line of water.
    float d = (id + h.x * 0.6) / 704.0;
    float z = mix(4.6, -15.0, pow(d, 1.25));
    float reach = 4.2 + (8.4 - z) * 0.52;
    float x = mix(-reach, reach, s);
    vec2 at = vec2(x, z);
    float y = sea(at);
    float e = 0.12, dx = (sea(at + vec2(e, 0.0)) - y) / e, dz = (sea(at + vec2(0.0, e)) - y) / e;
    vec3 n = normalize(vec3(-dx, 1.0, -dz)), p = vec3(x, y, z);
    vec3 toLamp = normalize(lamp - p), toEye = normalize(vec3(-0.6, 1.6, 8.6) - p);
    float glint = pow(max(0.0, dot(n, normalize(toLamp + toEye))), 90.0) * 3.2 / (1.0 + 0.05 * dot(lamp - p, lamp - p));
    float crest = smoothstep(0.05, 0.30, y);
    float sky = pow(max(0.0, 1.0 - n.y * 0.985), 0.7);
    float energy = strand(id) * (0.18 + 1.5 * sky + 0.6 * crest);
    // Calmer water behind the text.
    energy *= 1.0 - 0.72 * smoothstep(-0.12, -0.42, (x + 0.7) / (8.6 - z)) * smoothstep(-9.0, -3.0, z);
    vec3 color = mix(deep, foam, crest * 0.8 + 0.25 * sky);
    place = vec4(p, body(0.0036 * (1.0 + 0.4 * d), 0.10));
    ink = vec4(color * energy + gold * glint * (0.4 + strand(id)), 0.15 + glint * 1.6);
    return;
  }
  if (ribbon < 26.0) {
    // A mast, its stays and a lamp, all in one piece with the weight below.
    float part = ribbon - 22.0;
    vec3 p;
    float energy = 0.55 + 0.6 * h.x, wide = 0.0042;
    vec3 color = vec3(1.0, 0.86, 0.66);
    if (part < 1.0) {
      float a = h.y * TAU, r = 0.026 * (1.0 - 0.6 * s);
      p = vec3(cos(a) * r, mix(0.05, 2.5, s), sin(a) * r);
    } else if (part < 2.0) {
      float side = w > 0.0 ? 1.0 : -1.0, lane = abs(w);
      p = mix(vec3(side * (0.35 + 0.65 * lane), 0.14, 0.10 * sin(lane * 9.0)), vec3(0.0, 2.35, 0.0), s);
      energy *= 0.35;
    } else {
      // Hull: ribs from stem to stern.
      float lane = (part - 2.0) * 0.5 + (w * 0.5 + 0.5) * 0.5;
      float x = mix(-1.1, 1.1, s), beam = 0.42 * pow(max(0.0, 1.0 - pow(abs(x) / 1.1, 2.4)), 0.6);
      float a = mix(-1.45, 1.45, lane);
      p = vec3(x, 0.20 + 0.10 * x * x - cos(a) * 0.42 * pow(max(0.0, 1.0 - pow(abs(x) / 1.1, 3.0)), 0.5), sin(a) * beam);
      energy *= 0.75;
      color = mix(vec3(1.0, 0.42, 0.16), vec3(1.0, 0.8, 0.6), h.z * 0.6);
    }
    place = vec4(sway(p), body(wide, 0.22));
    ink = vec4(color * energy, 0.3);
    return;
  }
  if (ribbon < 27.0) {
    // The lamp.
    float a = s * TAU * 3.0, tilt = h.x * 3.14159;
    vec3 u = vec3(cos(a), sin(a) * cos(tilt), sin(a) * sin(tilt));
    place = vec4(lamp + u * (0.075 + 0.02 * h.y), body(0.005, 0.0));
    ink = vec4(gold * 1.5, 2.0);
    return;
  }
  // The ballast: a heavy ball of wound thread, deep under the water.
  float a = s * TAU * 2.0 + rh.x * TAU, b = rh.y * TAU + s * 2.4, lean = rh.z * 2.0;
  vec3 X = vec3(0.0, 1.0, 0.0), v = vec3(cos(b), 0.0, sin(b)), side = vec3(-sin(b), 0.0, cos(b));
  vec3 n = normalize(cos(a) * mix(X, side, 0.4 * lean) + sin(a) * v + side * w * 0.34);
  vec3 p = sway(vec3(0.0, -1.45, 0.0) + n * 0.46);
  float lit = pow(max(0.0, 0.5 + 0.5 * dot(n, normalize(vec3(-0.3, 0.9, 0.4)))), 2.2) * smoothstep(-0.1, 0.5, n.z);
  place = vec4(p, body(0.0044, 0.35 * smoothstep(-0.2, 0.3, n.z)));
  ink = vec4(mix(deep, gold, 0.8) * (0.5 + strand(id)) * (0.05 + 0.85 * lit), 0.2);
}`;

export class Ballast implements Scene {
  readonly program;
  readonly look: Look = {
    edge: linear('#2a1630'),
    heart: linear('#e2703a'),
    heartAt: [0.70, 0.52, 0.62],
    low: linear('#04283a'),
    horizon: [0.52, 0.035, 0.97],
    rest: linear('#2a121f'),
    face: linear('#ffe7cf'),
    catches: 0.7,
    ink: 0,
    exposure: 1.0,
    bloom: 0.09,
    haze: 0.05,
    grain: 0.034,
    floor: 0,
  };
  readonly rig: Rig = {
    focus: 8.4,
    lens: 0.08,
    light: unit([0.2, 0.7, -0.5]),
    sheen: [0.8, 0.2, 0.4],
    grains: 5200,
    flow: 0.02,
    floorY: -4,
  };

  /** lean of the boat in radians, sideways and forward */
  readonly tilt: [number, number] = [0, 0];
  private readonly swing: [number, number] = [0, 0];
  private held = false;

  constructor(gl: GL) {
    this.program = sceneProgram(gl, THREAD);
  }

  view({ time }: Pick<Frame, 'time'>) {
    return {
      eye: [-0.7 + Math.sin(time * 0.1) * 0.4, 1.25, 8.6] as Vec3,
      aim: [0, 0.75, 0] as Vec3,
      fov: 37,
      shift: [0.38, 0.0] as [number, number],
    };
  }

  private near({ camera, hand }: Frame) {
    const [x, y] = camera.project([Math.sin(-this.tilt[0]) * 1.6, 1.6, 0]);
    return Math.abs((x - hand.at[0]) * camera.aspect) < 0.5 && Math.abs(y - hand.at[1]) < 0.75;
  }

  press(frame: Frame) {
    this.held = this.near(frame);
    return this.held;
  }

  release() {
    this.held = false;
  }

  cursor(frame: Frame) {
    return this.held ? 'grabbing' : this.near(frame) ? 'grab' : undefined;
  }

  update({ time, dt, hand, camera }: Frame): Uniforms {
    const wave = 0.05 * Math.sin(time * 0.75) + 0.03 * Math.sin(time * 1.3 + 1);
    if (this.held) {
      const at = camera.unproject(hand.at[0], hand.at[1]);
      const goal = clamp(-Math.atan2(at[0], Math.max(0.4, at[1] + 0.4)), -1.25, 1.25);
      this.swing[0] = (goal - this.tilt[0]) * 12;
    } else {
      this.swing[0] += (wave * 7 - Math.sin(this.tilt[0]) * 9 - this.swing[0] * 0.95) * dt;
    }
    this.swing[1] += (0.25 * Math.sin(time * 0.9) - this.tilt[1] * 8 - this.swing[1] * 1.1) * dt;
    this.tilt[0] += this.swing[0] * dt;
    this.tilt[1] += this.swing[1] * dt;
    return { uTime: time, uTilt: this.tilt, uHeave: 0.12 * Math.sin(time * 0.75 + 0.4) };
  }
}
