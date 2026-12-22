import { FLOAT32, texture, type GL } from '../gl/context.ts';
import type { Look } from '../gl/develop.ts';
import { sceneProgram } from '../gl/field.ts';
import { linear, mix, settle, smooth, unit, type Vec3 } from '../gl/math.ts';
import { signature } from '../ui/signature.ts';
import type { Frame, Rig, Scene, Uniforms } from './scene.ts';

const POINTS = 2048;

const THREAD = /* glsl */ `
uniform sampler2D uStroke;
uniform float uWritten;

vec3 stroke(float t) {
  float x = clamp(t, 0.0, 1.0) * float(textureSize(uStroke, 0).x - 1), i = floor(x);
  int last = textureSize(uStroke, 0).x - 1;
  return mix(texelFetch(uStroke, ivec2(int(i), 0), 0).xyz, texelFetch(uStroke, ivec2(min(int(i) + 1, last), 0), 0).xyz, x - i);
}

void thread(float id, float s, out vec4 place, out vec4 ink) {
  // Eight lengths of ribbon, end to end, so every curve gets enough points.
  float part = floor(id / 128.0), k = mod(id, 128.0), w = (k + 0.5) / 64.0 - 1.0;
  vec3 h = hash3(id + 210.0);
  float t = (part + mix(-0.04, 1.04, s)) / 8.0;
  vec3 at = stroke(t), way = normalize(stroke(t + 0.0015) - stroke(t - 0.0015) + 1e-6);
  // A broad pen held at one angle: thick down, thin across. The ribbon rolls a little as it goes.
  float roll = 0.85 + 0.28 * sin(t * 31.0 + uTime * 0.5);
  vec3 nib = vec3(cos(roll) * 0.155, sin(roll) * 0.155, 0.16 * sin(t * 23.0 - uTime * 0.35));
  vec3 p = at + nib * w;
  p.z += 0.10 * sin(t * 17.0 + uTime * 0.45);
  p.y += 0.02 * sin(t * 12.0 + uTime * 0.9);

  float ends = smoothstep(-0.04, 0.0, s) * smoothstep(0.0, 0.05, s + step(part, 0.5)) * smoothstep(1.0, 0.95, s - step(6.5, part));
  float there = smoothstep(uWritten, uWritten - 0.006, t);
  float pen = exp(-pow((t - uWritten) / 0.007, 2.0)) * step(uWritten, 0.995);
  vec3 warm = vec3(1.0, 0.115, 0.022), cold = vec3(0.022, 0.42, 1.0), mid = vec3(1.0, 0.88, 0.76);
  vec3 color = mix(warm, cold, smoothstep(0.18, 0.82, t + w * 0.05));
  color = mix(color, mid, 0.55 * exp(-pow((t - 0.5) / 0.17, 2.0)));
  float gleam = runner(t * 1.0 - uTime * 0.11 + w * 0.012);
  float edge = 0.55 + 0.9 * pow(abs(w), 5.0);
  place = vec4(p, body(0.0042, 0.16));
  ink = vec4((color * strand(id) * edge * (0.75 + 1.8 * gleam) + mid * pen * 0.5) * there * ends, (0.25 + 2.0 * gleam + 4.0 * pen) * there);
  if (there < 0.01) place.w = body(0.0, 0.0);
}`;

export class Signed implements Scene {
  readonly program;
  readonly look: Look = {
    edge: linear('#020720'),
    heart: linear('#0b2ab0'),
    heartAt: [0.5, 0.58, 0.95],
    low: linear('#0b2ab0'),
    horizon: [0, 0.1, 0],
    rest: linear('#030f4e'),
    face: linear('#dfe6ff'),
    catches: 1.6,
    ink: 0,
    exposure: 1.0,
    bloom: 0.10,
    haze: 0.05,
    grain: 0.028,
    floor: 0.5,
  };
  readonly rig: Rig = {
    focus: 9.6,
    lens: 0.06,
    light: unit([0.3, 0.9, 0.5]),
    sheen: [0.45, 0.5, 1.5],
    grains: 6000,
    flow: 0.03,
    floorY: -1.7,
  };

  private written = 0;
  private closing = false;
  private readonly stroke: WebGLTexture;

  constructor(gl: GL) {
    this.program = sceneProgram(gl, THREAD);
    const data = new Float32Array(POINTS * 4);
    signature(POINTS).forEach(([x, y], i) => data.set([(x - 290) / 82, (y - 95) / 82, 0, 0], i * 4));
    this.stroke = texture(gl, POINTS, 1, FLOAT32, false, data);
  }

  view({ time, local }: Pick<Frame, 'time' | 'local'>) {
    // Waits in the corner while there is code to read, then comes forward.
    const away = 1 - smooth(0.36, 0.7, local);
    return {
      eye: [Math.sin(time * 0.12) * 0.9, 0.4 + Math.sin(time * 0.17) * 0.15, mix(9.8, 17, away)] as Vec3,
      aim: [0, 0, 0] as Vec3,
      fov: 35,
      shift: [mix(0, 0.44, away), mix(0.2, 0.53, away)] as [number, number],
    };
  }

  update({ time, dt, near, local }: Frame): Uniforms {
    // The page is signed once more at the very end, this time in full size.
    if (local < 0.4) this.closing = false;
    else if (local > 0.5 && !this.closing) {
      this.written = settle(this.written, 0, 9, dt);
      this.closing = this.written < 0.01;
    }
    if (near < 0.55) this.written = settle(this.written, 0, 3, dt);
    else if (local < 0.5 || this.closing) this.written = Math.min(1.02, this.written + dt / 3.6);
    return { uTime: time, uStroke: this.stroke, uWritten: this.written };
  }
}
