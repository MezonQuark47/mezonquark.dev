import { FLOAT16, FULLSCREEN, Program, Target, allReady, type GL } from './context.ts';
import type { Vec3 } from './math.ts';

// The threads only leave energy behind. This turns it into a picture, either as
// light on a dark page or as ink on a pale one, with the glow a lens would add.

const SHRINK = /* glsl */ `
uniform sampler2D uFrom;
in vec2 vUv;
out vec4 color;
void main() {
  vec2 p = 1.0 / vec2(textureSize(uFrom, 0));
  vec3 c = texture(uFrom, vUv).rgb * 4.0;
  c += texture(uFrom, vUv + p * vec2(-1.0, -1.0)).rgb;
  c += texture(uFrom, vUv + p * vec2(1.0, -1.0)).rgb;
  c += texture(uFrom, vUv + p * vec2(-1.0, 1.0)).rgb;
  c += texture(uFrom, vUv + p * vec2(1.0, 1.0)).rgb;
  color = vec4(min(c / 8.0, vec3(64.0)), 1.0);
}`;

const GROW = /* glsl */ `
uniform sampler2D uFrom;
uniform float uGain;
in vec2 vUv;
out vec4 color;
void main() {
  vec2 p = 1.0 / vec2(textureSize(uFrom, 0));
  vec3 c = texture(uFrom, vUv + p * vec2(-1.0, 0.0)).rgb + texture(uFrom, vUv + p * vec2(1.0, 0.0)).rgb
         + texture(uFrom, vUv + p * vec2(0.0, -1.0)).rgb + texture(uFrom, vUv + p * vec2(0.0, 1.0)).rgb;
  c = c * 2.0 + texture(uFrom, vUv + p * vec2(-0.5, -0.5)).rgb + texture(uFrom, vUv + p * vec2(0.5, -0.5)).rgb
         + texture(uFrom, vUv + p * vec2(-0.5, 0.5)).rgb + texture(uFrom, vUv + p * vec2(0.5, 0.5)).rgb;
  color = vec4(c / 12.0 * uGain, 1.0);
}`;

const PRINT = /* glsl */ `
struct Look {
  vec3 edge, heart, heartAt, low, horizon, rest, face;
  float catches, ink, exposure, bloom, haze, grain, floor;
};
uniform Look uA, uB;
uniform sampler2D uSharp, uGlow, uWide, uFar, uAmbient, uMirror, uTypeA, uTypeB;
uniform vec4 uBoxA, uBoxB;
uniform vec2 uTypeShow, uSize;
uniform float uTurn, uFloorAt, uTime, uFlash;
in vec2 vUv;
out vec4 color;

float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
vec3 encode(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

// The big names stand behind the threads and are lit by them. x: how much letter is here, y: how much light it gets.
vec2 letters(sampler2D type, vec4 box, float show, vec2 toLight) {
  vec2 at = (vUv - box.xy) / box.zw;
  if (show <= 0.0 || at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0) return vec2(0.0);
  vec2 d = 2.5 / vec2(textureSize(type, 0));
  vec2 slope = vec2(textureLod(type, at - vec2(d.x, 0.0), 2.0).r - textureLod(type, at + vec2(d.x, 0.0), 2.0).r,
                    textureLod(type, at - vec2(0.0, d.y), 2.0).r - textureLod(type, at + vec2(0.0, d.y), 2.0).r);
  return vec2(texture(type, at).r, 1.0 + 5.0 * max(0.0, dot(slope, toLight)));
}

vec3 develop(Look look, bool second) {
  float aspect = uSize.x / uSize.y;
  // Colours part a little toward the corners, and everywhere for a moment when a string snaps.
  vec2 part = (vUv - 0.5) * (0.0011 + 0.012 * uFlash) * dot(vUv - 0.5, vUv - 0.5) * 4.0;
  vec4 center = texture(uSharp, vUv);
  vec3 sharp = vec3(texture(uSharp, vUv + part).r, center.g, texture(uSharp, vUv - part).b);
  vec3 wide = texture(uWide, vUv).rgb;
  float gain = look.exposure * (1.0 + uFlash * 1.5);
  vec3 energy = (sharp + texture(uGlow, vUv).rgb * look.bloom + wide * look.haze) * gain;

  float d = length((vUv - look.heartAt.xy) * vec2(aspect, 1.0)) / look.heartAt.z;
  vec3 page = mix(look.heart, look.edge, 1.0 - exp(-d * d * 1.6));
  page = mix(page, look.low, (1.0 - smoothstep(look.horizon.x - look.horizon.y, look.horizon.x + look.horizon.y, vUv.y)) * look.horizon.z);

  if (look.floor > 0.0) {
    // Still water: the picture comes back softer and longer the further it has to travel.
    float below = max(0.0, uFloorAt - vUv.y), t = uTime * 0.5;
    vec2 wave = vec2(sin(vUv.x * 23.0 + vUv.y * 61.0 + t) + 0.6 * sin(vUv.x * 41.0 - vUv.y * 97.0 - t * 1.4), sin(vUv.y * 210.0 - t * 2.0 + 2.0 * sin(vUv.x * 9.0 + t)));
    vec2 off = wave * vec2(0.0009, 0.0006) * (0.6 + 9.0 * below);
    float jitter = hash(gl_FragCoord.xy * 0.0013 + fract(uTime * 0.37) * 5.0) - 0.5;
    vec4 back = vec4(0.0);
    for (int i = 0; i < 7; i++) {
      float k = float(i) - 3.0 + jitter;
      back += texture(uMirror, vUv + off * (1.0 + 0.35 * k) + vec2(0.0, k * (0.0008 + 0.016 * below))) * exp(-k * k * 0.16);
    }
    back *= look.floor / 4.4 * smoothstep(0.0, 0.05, uFloorAt - vUv.y) * exp(-below * 2.2);
    page = 1.0 - (1.0 - page * exp(-back.a * 4.5)) * exp(-back.rgb * look.exposure);
  }

  vec3 far = texture(uFar, vUv).rgb, weigh = vec3(0.4, 0.4, 0.2);
  vec2 e = vec2(0.03, 0.03 * aspect);
  vec2 toLight = vec2(dot(texture(uFar, vUv + vec2(e.x, 0.0)).rgb - texture(uFar, vUv - vec2(e.x, 0.0)).rgb, weigh),
                      dot(texture(uFar, vUv + vec2(0.0, e.y)).rgb - texture(uFar, vUv - vec2(0.0, e.y)).rgb, weigh));
  toLight /= length(toLight) + 0.02;
  vec2 type = second ? letters(uTypeB, uBoxB, uTypeShow.y, toLight) : letters(uTypeA, uBoxA, uTypeShow.x, toLight);
  vec2 soft = 0.5 / vec2(textureSize(uAmbient, 0));
  vec3 around = (texture(uAmbient, vUv + soft).rgb + texture(uAmbient, vUv - soft).rgb
               + texture(uAmbient, vUv + soft * vec2(1.0, -1.0)).rgb + texture(uAmbient, vUv - soft * vec2(1.0, -1.0)).rgb) * 0.25;
  page = mix(page, look.rest + look.face * look.catches * type.y * (wide * 0.35 + far + around * 1.5) * look.exposure, type.x);

  vec3 light = 1.0 - (1.0 - page * exp(-center.a * 6.0)) * exp(-energy), ink = page * exp(-energy);
  vec3 seen = encode(mix(light, ink, look.ink));
  float n = hash(gl_FragCoord.xy * 0.0017 + fract(uTime * 0.731) * 7.0) - 0.5, lum = dot(seen, vec3(0.3, 0.6, 0.1));
  return seen + n * (look.grain * (0.35 + 0.65 * sqrt(max(0.0, lum * (1.0 - lum)) * 4.0)) + 1.0 / 255.0);
}

void main() {
  if (uTurn <= 0.0) { color = vec4(develop(uA, false), 1.0); return; }
  // The next page comes up from below with an edge of its own. The same threads
  // are light on one side of it and may be ink on the other.
  float edge = uTurn + 0.075 * sin(3.14159265 * uTurn) * 4.0 * vUv.x * (1.0 - vUv.x);
  float over = clamp((edge - vUv.y) * uSize.y + 0.5, 0.0, 1.0);
  vec3 seen = over > 0.0 ? develop(uB, true) : vec3(0.0);
  if (over < 1.0) seen = mix(develop(uA, false) * (1.0 - 0.34 * exp((edge - vUv.y) * 26.0)), seen, over);
  color = vec4(seen, 1.0);
}`;

const PEEK = /* glsl */ `
uniform sampler2D uData;
uniform float uGain, uRest, uShow;
in vec2 vUv;
out vec4 color;
void main() {
  vec3 v = texture(uData, vUv.yx).xyz * uGain;
  color = vec4(mix(abs(v), 0.5 * (1.0 + abs(v)) + 0.5 * v, uRest) / (1.0 + abs(v)), uShow);
}`;

export interface Look {
  /** page colour at the corners and behind the subject, in linear light */
  edge: Vec3;
  heart: Vec3;
  /** centre of the brighter part, 0..1 from the bottom left, and how far it reaches */
  heartAt: Vec3;
  /** colour below the horizon, and where that is: height, softness, amount */
  low: Vec3;
  horizon: Vec3;
  /** the big name: its colour in the dark, its colour in the light, and how much light it catches */
  rest: Vec3;
  face: Vec3;
  catches: number;
  /** 0 draws with light, 1 draws with ink */
  ink: number;
  exposure: number;
  bloom: number;
  haze: number;
  grain: number;
  /** how much of the scene the floor gives back */
  floor: number;
}

export interface Caption {
  texture: WebGLTexture;
  box: Float32Array;
  show: number;
}

const named = (name: string, look: Look) => Object.fromEntries(Object.entries(look).map(([key, value]) => [`${name}.${key}`, value as number | Vec3]));

export class Develop {
  sharp!: Target;
  mirror!: Target;
  private levels: Target[] = [];
  private readonly gl: GL;
  private readonly shrink: Program;
  private readonly grow: Program;
  private readonly print: Program;
  private readonly inside: Program;

  constructor(gl: GL) {
    this.gl = gl;
    this.shrink = new Program(gl, FULLSCREEN, SHRINK);
    this.grow = new Program(gl, FULLSCREEN, GROW);
    this.print = new Program(gl, FULLSCREEN, PRINT);
    this.inside = new Program(gl, FULLSCREEN, PEEK);
  }

  get ready() {
    return allReady(this.shrink, this.grow, this.print);
  }

  resize(width: number, height: number) {
    if (this.sharp?.width === width && this.sharp.height === height) return;
    for (const t of [this.sharp, this.mirror, ...this.levels]) t?.dispose();
    const make = (k: number) => new Target(this.gl, Math.max(2, Math.ceil(width / k)), Math.max(2, Math.ceil(height / k)), [FLOAT16], true);
    this.sharp = make(1);
    this.mirror = make(2);
    // Halved until three or four rows are left, so a glow covers the same part of the page on every screen.
    const count = Math.max(6, Math.round(Math.log2(height / 3.5)));
    this.levels = Array.from({ length: count }, (_, i) => make(2 ** (i + 1)));
  }

  private pass(program: Program, to: Target, values: Parameters<Program['use']>[0]) {
    to.bind();
    program.use(values);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }

  /** Spreads the light of `from` over ever smaller copies and gathers it again. The last two stay apart: only the names see that far. */
  private spread(from: WebGLTexture) {
    const { gl, levels } = this;
    gl.disable(gl.BLEND);
    let last = from;
    for (const level of levels) {
      this.pass(this.shrink, level, { uFrom: last });
      last = level.texture;
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    const n = levels.length;
    for (let i = n - 1; i > 0; i--) {
      if (i !== n - 2) this.pass(this.grow, levels[i - 1]!, { uFrom: levels[i]!.texture, uGain: i > n - 5 ? 1.25 : 0.85 });
    }
    gl.disable(gl.BLEND);
  }

  /** Prints one look, or two while the page turns from one to the other. */
  show([a, b]: [Look, Look], width: number, height: number, frame: { time: number; turn: number; flash: number; floorAt: number; captions: [Caption, Caption] }) {
    const { gl, levels } = this;
    const [first, second] = frame.captions;
    this.spread(this.sharp.texture);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    this.print.use({
      ...named('uA', a),
      ...named('uB', b),
      uSharp: this.sharp.texture,
      uGlow: levels[0]!.texture,
      uWide: levels.at(-5)!.texture,
      uFar: levels.at(-4)!.texture,
      uAmbient: levels.at(-2)!.texture,
      uMirror: this.mirror.texture,
      uTypeA: first.texture,
      uBoxA: first.box,
      uTypeB: second.texture,
      uBoxB: second.box,
      uTypeShow: [first.show, second.show],
      uSize: [width, height],
      uTurn: frame.turn,
      uFloorAt: frame.floorAt,
      uTime: frame.time,
      uFlash: frame.flash,
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Lays one of the textures the threads live in on top of the picture, in canvas pixels. */
  peek(data: WebGLTexture, [left, bottom, width, height]: number[], gain: number, rest: 0 | 1, show: number) {
    const { gl } = this;
    if (!this.inside.ready) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(left!, bottom!, width!, height!);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.inside.use({ uData: data, uGain: gain, uRest: rest, uShow: show });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
  }
}
