import { FLOAT16, FLOAT32, FULLSCREEN, Program, Target, allReady, type GL } from './context.ts';
import type { Camera, Vec3 } from './math.ts';

// Everything on the page is drawn by one set of threads. A scene is a function
// that says where each point of each thread would like to be. The threads then
// get there by themselves: every point is a small mass on a spring, and its
// position and speed live in textures.

export const NOISE = /* glsl */ `
#define TAU 6.283185307179586
float hash(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453123); }
vec3 hash3(float n) { return vec3(hash(n), hash(n + 17.17), hash(n + 41.93)); }
float gauss(float n) { return sqrt(-2.0 * log(max(hash(n), 1e-6))) * cos(TAU * hash(n + 5.31)); }
// Half the width of a thread and how much of the page it hides, in one number.
float body(float width, float cover) { return floor(clamp(cover, 0.0, 1.0) * 255.0) + clamp(width, 0.0, 0.9); }
vec2 unbody(float b) { return vec2(fract(b), floor(b) / 255.0); }
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec2 bezier(vec2 a, vec2 b, vec2 c, vec2 d, float t) {
  float u = 1.0 - t;
  return u * u * u * a + 3.0 * u * u * t * b + 3.0 * u * t * t * c + t * t * t * d;
}
vec3 bezier(vec3 a, vec3 b, vec3 c, vec3 d, float t) {
  float u = 1.0 - t;
  return u * u * u * a + 3.0 * u * u * t * b + 3.0 * u * t * t * c + t * t * t * d;
}
// A few threads shine, most of them only fill.
float strand(float id) { return 0.16 + 1.5 * pow(hash(id + 0.5), 5.0); }
float runner(float s) { return pow(smoothstep(0.78, 1.0, fract(s)), 2.0); }
// Cheap flowing noise with zero mean. Smooth along a thread, so silk stays silk.
vec3 drift(vec3 p) {
  vec3 q = p;
  q += 0.7 * sin(q.yzx * 1.7 + vec3(0.0, 1.3, 2.1));
  q += 0.4 * sin(q.zxy * 2.9 + vec3(4.2, 0.4, 1.7));
  return vec3(sin(q.y + q.z * 0.7), sin(q.z + q.x * 0.6), sin(q.x + q.y * 0.8));
}`;

const SCENE_HEAD = /* glsl */ `
uniform vec2 uGrid;
uniform float uTime;
layout(location = 0) out vec4 oPlace;
layout(location = 1) out vec4 oInk;
${NOISE}`;

const SCENE_TAIL = /* glsl */ `
void main() {
  // Scenes are written for 1024 threads. With fewer, each one stands in for its neighbours.
  ivec2 at = ivec2(gl_FragCoord.xy);
  float every = 1024.0 / uGrid.y;
  vec4 place = vec4(0.0), ink = vec4(0.0);
  thread(float(at.y) * every, float(at.x) / (uGrid.x - 1.0), place, ink);
  oPlace = place;
  oInk = vec4(ink.rgb * every, ink.a);
}`;

/** `thread(id, s, place, ink)`: place is xyz and body(), ink is rgb energy and sparkle. */
export const sceneProgram = (gl: GL, body: string) => new Program(gl, FULLSCREEN, SCENE_HEAD + body + SCENE_TAIL);

const MOVE = /* glsl */ `
uniform sampler2D uPlace, uSpeed, uPlaceA, uInkA, uPlaceB, uInkB;
uniform mat4 uCamera;
uniform vec3 uRight, uUp, uKickAt;
uniform vec4 uWind;
uniform vec2 uPointer;
uniform float uBlend, uDt, uTime, uAspect, uKick, uStiff, uReset;
layout(location = 0) out vec4 oPlace;
layout(location = 1) out vec4 oSpeed;
layout(location = 2) out vec4 oInk;
${NOISE}

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  float id = float(at.y) * 1024.0 / float(textureSize(uPlace, 0).y);
  float h = hash(floor(id / 32.0) + 3.0) * 0.75 + hash(id) * 0.25;

  vec4 goal = texelFetch(uPlaceA, at, 0), ink = texelFetch(uInkA, at, 0);
  if (uBlend > 0.0) {
    vec4 next = texelFetch(uPlaceB, at, 0), nextInk = texelFetch(uInkB, at, 0);
    float e = smoothstep(h * 0.45, h * 0.45 + 0.55, uBlend);
    float loose = sin(e * 3.14159265);
    vec2 build = mix(unbody(goal.w), unbody(next.w), e);
    goal = vec4(mix(goal.xyz, next.xyz, e), body(build.x, build.y));
    goal.xyz += loose * 0.55 * drift(goal.xyz * 0.55 + vec3(0.0, uTime * 0.2, h * 4.0));
    ink = mix(ink, nextInk, e);
  }

  vec4 place = texelFetch(uPlace, at, 0);
  vec3 speed = texelFetch(uSpeed, at, 0).xyz;
  if (uReset > 0.5) { oPlace = goal; oSpeed = vec4(0.0); oInk = ink; return; }

  float stiff = uStiff * (0.7 + 0.6 * h);
  vec3 pull = (goal.xyz - place.xyz) * stiff;

  // A hand through the threads: they are carried along, then swing back.
  vec4 clip = uCamera * vec4(place.xyz, 1.0);
  if (clip.w > 0.1) {
    vec2 off = (clip.xy / clip.w - uPointer) * vec2(uAspect, 1.0);
    float near = exp(-dot(off, off) / (uWind.w * uWind.w));
    pull += near * (uRight * uWind.x + uUp * uWind.y) * clip.w;
    pull += near * uWind.z * (uRight * off.x + uUp * off.y) * clip.w;
  }

  vec3 away = place.xyz - uKickAt;
  float far = length(away) + 0.05;
  speed += uKick * (away / far * exp(-far * 0.7) + 0.5 * drift(place.xyz * 3.0 + h * 9.0) * exp(-far * 0.5)) * (0.4 + 0.9 * h);

  float damp = 2.0 * sqrt(stiff) * 0.62;
  speed = (speed + pull * uDt) / (1.0 + damp * uDt);
  oPlace = vec4(place.xyz + speed * uDt, goal.w);
  oSpeed = vec4(speed, 0.0);
  oInk = ink;
}`;

const THREAD_VERTEX = /* glsl */ `
uniform sampler2D uPlace, uInk;
uniform mat4 uCamera;
uniform vec3 uEye, uLight, uSheen;
uniform vec2 uSize;
uniform float uPixel, uLens, uFocus, uMirror, uFloor, uThin;
out float vSide;
flat out float vHalf;
out vec4 vInk;
${NOISE}

vec3 point(int i, int row) {
  vec3 p = texelFetch(uPlace, ivec2(i, row), 0).xyz;
  if (uMirror > 0.5) p.y = 2.0 * uFloor - p.y;
  return p;
}

void main() {
  int points = textureSize(uPlace, 0).x;
  int row = gl_VertexID / (2 * points), k = gl_VertexID - row * 2 * points, i = k >> 1;
  float side = (k & 1) == 0 ? -1.0 : 1.0;

  vec3 here = point(i, row), before = point(max(i - 1, 0), row), after = point(min(i + 1, points - 1), row);
  vec2 build = unbody(texelFetch(uPlace, ivec2(i, row), 0).w);
  float width = build.x;
  vec4 ink = texelFetch(uInk, ivec2(i, row), 0);
  vec4 c = uCamera * vec4(here, 1.0);
  vec4 a = uCamera * vec4(before, 1.0), b = uCamera * vec4(after, 1.0);
  bool hidden = c.w < 0.12 || a.w < 0.12 || b.w < 0.12 || (uMirror > 0.5 && here.y > uFloor);

  vec2 along = (b.xy / b.w - a.xy / a.w) * uSize;
  float run = length(along);
  along = run > 1e-4 ? along / run : vec2(1.0, 0.0);

  // Out of focus a thread gets wider and fainter, as it would on film.
  float thick = width * uPixel / c.w;
  float blur = uLens * abs(1.0 / c.w - 1.0 / uFocus);
  float wide = sqrt(thick * thick + blur * blur);
  float half_ = max(wide, uThin);
  float faint = thick / half_;

  // Silk is brightest where it runs across the light.
  vec3 t = normalize(after - before + 1e-6);
  vec3 toEye = normalize(uEye - here);
  vec3 h = normalize(toEye + uLight);
  float th = dot(t, h), tl = dot(t, uLight);
  float sheen = uSheen.x + uSheen.y * sqrt(max(0.0, 1.0 - tl * tl)) + uSheen.z * pow(max(0.0, 1.0 - th * th), 24.0);

  vInk = vec4(ink.rgb * sheen, build.y) * faint;
  vHalf = half_;
  float reach = half_ * 1.6 + 0.6;
  vSide = side * reach;
  vec2 offset = vec2(-along.y, along.x) * side * reach * 2.0 / uSize;
  gl_Position = hidden ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(c.xy + offset * c.w, 0.0, c.w);
}`;

const THREAD_FRAGMENT = /* glsl */ `
in float vSide;
flat in float vHalf;
in vec4 vInk;
out vec4 color;
void main() {
  float d = vSide / vHalf;
  color = vInk * exp(-d * d * 1.7);
}`;

const GRAIN_VERTEX = /* glsl */ `
uniform sampler2D uPlace, uInk;
uniform mat4 uCamera;
uniform float uTime, uPixel, uLens, uFocus, uFlow;
out vec3 vInk;
${NOISE}
void main() {
  ivec2 grid = textureSize(uPlace, 0);
  float n = float(gl_VertexID);
  int row = int(hash(n) * float(grid.y));
  float s = fract(hash(n + 0.37) + uTime * uFlow * (0.25 + hash(n + 0.71))) * float(grid.x - 1);
  int i = int(s);
  vec4 a = texelFetch(uPlace, ivec2(i, row), 0), b = texelFetch(uPlace, ivec2(min(i + 1, grid.x - 1), row), 0);
  vec4 ink = texelFetch(uInk, ivec2(i, row), 0);
  vec3 p = mix(a.xyz, b.xyz, fract(s));
  vec4 c = uCamera * vec4(p, 1.0);
  float size = 0.0075 * (0.5 + hash(n + 0.9)) * uPixel / c.w;
  float blur = uLens * abs(1.0 / c.w - 1.0 / uFocus) * 1.2;
  float wide = sqrt(size * size + blur * blur), shown = max(wide, 0.8);
  float twinkle = 0.5 + 0.5 * sin(uTime * (1.0 + 3.0 * hash(n + 0.2)) + n);
  vInk = (ink.rgb * 3.0 + dot(ink.rgb, vec3(0.6))) * ink.a * (size * size) / (shown * shown) * twinkle * twinkle;
  gl_PointSize = min(shown * 3.0, 64.0);
  gl_Position = c.w < 0.15 || unbody(a.w).x <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(c.xy, 0.0, c.w);
}`;

const GRAIN_FRAGMENT = /* glsl */ `
in vec3 vInk;
out vec4 color;
void main() {
  vec2 d = gl_PointCoord * 2.0 - 1.0;
  color = vec4(vInk * exp(-dot(d, d) * 4.0), 0.0);
}`;

export interface Shot {
  camera: Camera;
  focus: number;
  lens: number;
  light: Vec3;
  /** ambient, broad and tight highlight */
  sheen: Vec3;
  grains: number;
  flow: number;
  floor: number;
}

export interface Push {
  pointer: [number, number];
  wind: [number, number, number, number];
  kick: number;
  kickAt: Vec3;
  stiff: number;
}

export class Field {
  readonly points: number;
  readonly threads: number;
  private readonly gl: GL;
  private readonly goals: [Target, Target];
  private state: [Target, Target];
  private readonly move: Program;
  private readonly thread: Program;
  private readonly grain: Program;
  private readonly indices: WebGLBuffer;
  private readonly bare: WebGLVertexArrayObject;
  private readonly strips: WebGLVertexArrayObject;
  private fresh = true;

  constructor(gl: GL, threads: number, points: number) {
    this.gl = gl;
    this.threads = threads;
    this.points = points;
    const goal = () => new Target(gl, points, threads, [FLOAT32, FLOAT16]);
    const body = () => new Target(gl, points, threads, [FLOAT32, FLOAT16, FLOAT16]);
    this.goals = [goal(), goal()];
    this.state = [body(), body()];
    this.move = new Program(gl, FULLSCREEN, MOVE);
    this.thread = new Program(gl, THREAD_VERTEX, THREAD_FRAGMENT);
    this.grain = new Program(gl, GRAIN_VERTEX, GRAIN_FRAGMENT);

    const index = new Uint32Array(threads * (points - 1) * 6);
    let n = 0;
    for (let row = 0; row < threads; row++) {
      for (let i = 0; i < points - 1; i++) {
        const v = (row * points + i) * 2;
        index[n++] = v;
        index[n++] = v + 1;
        index[n++] = v + 2;
        index[n++] = v + 2;
        index[n++] = v + 1;
        index[n++] = v + 3;
      }
    }
    this.bare = gl.createVertexArray();
    this.strips = gl.createVertexArray();
    gl.bindVertexArray(this.strips);
    this.indices = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    gl.bindVertexArray(this.bare);
  }

  get ready() {
    return allReady(this.move, this.thread, this.grain);
  }

  /** The textures the threads live in, for anyone who wants to look inside. */
  get insides() {
    return { place: this.state[0].textures[0]!, speed: this.state[0].textures[1]!, ink: this.state[0].textures[2]! };
  }

  aim(slot: 0 | 1, program: Program, values: Parameters<Program['use']>[0]) {
    const { gl } = this;
    this.goals[slot].bind();
    gl.disable(gl.BLEND);
    program.use({ uGrid: [this.points, this.threads], ...values });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  step(dt: number, time: number, blend: number, camera: Camera, push: Push) {
    const { gl, goals, state } = this;
    state[1].bind();
    gl.disable(gl.BLEND);
    this.move.use({
      uPlace: state[0].textures[0]!,
      uSpeed: state[0].textures[1]!,
      uPlaceA: goals[0].textures[0]!,
      uInkA: goals[0].textures[1]!,
      uPlaceB: goals[1].textures[0]!,
      uInkB: goals[1].textures[1]!,
      uCamera: camera.matrix,
      uRight: camera.right,
      uUp: camera.up,
      uAspect: camera.aspect,
      uPointer: push.pointer,
      uWind: push.wind,
      uKick: push.kick,
      uKickAt: push.kickAt,
      uStiff: push.stiff,
      uBlend: blend,
      uDt: dt,
      uTime: time,
      uReset: this.fresh ? 1 : 0,
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.state = [state[1], state[0]];
    this.fresh = false;
  }

  draw(target: Target, shot: Shot, time: number, mirror: boolean) {
    const { gl } = this;
    const { camera } = shot;
    const { place, ink } = this.insides;
    const pixel = target.height / (2 * camera.spread);
    const shared = {
      uPlace: place,
      uInk: ink,
      uCamera: camera.matrix,
      uPixel: pixel,
      uLens: shot.lens * pixel,
      uFocus: shot.focus,
    };
    target.bind(true);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(this.strips);
    this.thread.use({
      ...shared,
      uEye: camera.eye,
      uLight: shot.light,
      uSheen: shot.sheen,
      uSize: [target.width, target.height],
      uThin: mirror ? 1.1 : 0.62,
      uMirror: mirror ? 1 : 0,
      uFloor: shot.floor,
    });
    gl.drawElements(gl.TRIANGLES, this.threads * (this.points - 1) * 6, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(this.bare);
    if (!mirror && shot.grains > 0) {
      this.grain.use({ ...shared, uTime: time, uFlow: shot.flow });
      gl.drawArrays(gl.POINTS, 0, Math.round(shot.grains));
    }
    gl.disable(gl.BLEND);
  }
}
