import {
  type Camera,
  ClampToEdgeWrapping,
  Color,
  DepthTexture,
  FloatType,
  HalfFloatType,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  type PerspectiveCamera,
  PlaneGeometry,
  type Scene,
  ShaderMaterial,
  SRGBColorSpace,
  type Texture,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';

const quad = new Mesh(new PlaneGeometry(2, 2));
quad.frustumCulled = false;
const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

const vertexShader = `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

function pass(fragmentShader: string, uniforms: ShaderMaterial['uniforms']) {
  return new ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
}

function target(w: number, h: number, samples = 0) {
  const t = new WebGLRenderTarget(w, h, {
    type: HalfFloatType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    wrapS: ClampToEdgeWrapping,
    wrapT: ClampToEdgeWrapping,
    depthBuffer: samples > 0,
    samples,
  });
  t.texture.generateMipmaps = false;
  return t;
}

export function run(renderer: WebGLRenderer, material: ShaderMaterial, to: WebGLRenderTarget | null) {
  quad.material = material;
  renderer.setRenderTarget(to);
  renderer.render(quad, flat as Camera);
}

const down = `
  varying vec2 vUv;
  uniform sampler2D tMap;
  uniform vec2 uTexel;
  uniform float uKnee;
  vec3 at(float x, float y) { return texture2D(tMap, vUv + vec2(x, y) * uTexel).rgb; }
  void main() {
    vec3 a = at(-2.0, 2.0), b = at(0.0, 2.0), c = at(2.0, 2.0);
    vec3 d = at(-2.0, 0.0), e = at(0.0, 0.0), f = at(2.0, 0.0);
    vec3 g = at(-2.0, -2.0), h = at(0.0, -2.0), i = at(2.0, -2.0);
    vec3 j = at(-1.0, 1.0), k = at(1.0, 1.0), l = at(-1.0, -1.0), m = at(1.0, -1.0);
    vec3 s = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
    if (uKnee > 0.0) {
      float v = max(s.r, max(s.g, s.b));
      s *= smoothstep(uKnee * 0.35, uKnee * 1.6, v);
      s = min(s, vec3(12.0));
    }
    gl_FragColor = vec4(max(s, 0.0), 1.0);
  }`;

const up = `
  varying vec2 vUv;
  uniform sampler2D tMap, tBase;
  uniform vec2 uTexel;
  uniform float uSpread;
  vec3 at(float x, float y) { return texture2D(tMap, vUv + vec2(x, y) * uTexel).rgb; }
  void main() {
    vec3 s = at(0.0, 0.0) * 4.0;
    s += (at(-1.0, 0.0) + at(1.0, 0.0) + at(0.0, -1.0) + at(0.0, 1.0)) * 2.0;
    s += at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
    gl_FragColor = vec4(mix(texture2D(tBase, vUv).rgb, s / 16.0, uSpread), 1.0);
  }`;

/** Halves a picture again and again; used for the glow and for the wet floor. */
export class Pyramid {
  readonly levels: WebGLRenderTarget[] = [];
  private downPass = pass(down, { tMap: { value: null }, uTexel: { value: new Vector2() }, uKnee: { value: 0 } });
  private upPass = pass(up, {
    tMap: { value: null },
    tBase: { value: null },
    uTexel: { value: new Vector2() },
    uSpread: { value: 0.62 },
  });
  private climb: WebGLRenderTarget[] = [];

  constructor(
    private count: number,
    private rising: boolean,
  ) {}

  size(w: number, h: number) {
    for (const t of [...this.levels, ...this.climb]) t.dispose();
    this.levels.length = this.climb.length = 0;
    for (let i = 1; i <= this.count; i++) {
      const [a, b] = [Math.max(2, w >> i), Math.max(2, h >> i)];
      this.levels.push(target(a, b));
      if (this.rising && i < this.count) this.climb.push(target(a, b));
    }
  }

  build(renderer: WebGLRenderer, source: Texture, w: number, h: number, knee: number): Texture {
    let from = source;
    let [fw, fh] = [w, h];
    this.levels.forEach((t, i) => {
      const u = this.downPass.uniforms;
      u.tMap!.value = from;
      (u.uTexel!.value as Vector2).set(1 / fw, 1 / fh);
      u.uKnee!.value = i === 0 ? knee : 0;
      run(renderer, this.downPass, t);
      from = t.texture;
      [fw, fh] = [t.width, t.height];
    });
    if (!this.rising) return from;
    for (let i = this.count - 2; i >= 0; i--) {
      const u = this.upPass.uniforms;
      u.tMap!.value = from;
      u.tBase!.value = this.levels[i]!.texture;
      const below = this.levels[i + 1]!;
      (u.uTexel!.value as Vector2).set(1 / below.width, 1 / below.height);
      run(renderer, this.upPass, this.climb[i]!);
      from = this.climb[i]!.texture;
    }
    return from;
  }
}

export interface Look {
  focus: number;
  /** size of the blur, 0 switches it off */
  aperture: number;
  bloom: number;
  exposure: number;
  vignette: number;
  /** how much the left side fades into the page colour, to carry text */
  veil: number;
  time: number;
}

export class Post {
  readonly scene = target(2, 2, 4);
  private sharp = target(2, 2);
  private glow = new Pyramid(6, true);
  private w = 2;
  private h = 2;

  private lens = pass(
    `
    varying vec2 vUv;
    uniform sampler2D tColor, tDepth;
    uniform vec2 uTexel;
    uniform float uNear, uFar, uFocus, uAperture, uMax;
    float away(vec2 uv) {
      float d = texture2D(tDepth, uv).r;
      return uNear * uFar / (uFar - d * (uFar - uNear));
    }
    float blur(float z) { return min(abs(1.0 / uFocus - 1.0 / z) * uAperture, uMax); }
    void main() {
      float z = away(vUv);
      float size = blur(z);
      vec3 sum = texture2D(tColor, vUv).rgb;
      float total = 1.0;
      float r = 1.2;
      for (float a = 0.0; a < 260.0; a += 2.39996323) {
        if (r > uMax) break;
        vec2 uv = vUv + vec2(cos(a), sin(a)) * uTexel * r;
        vec3 c = texture2D(tColor, uv).rgb;
        float zi = away(uv);
        float si = blur(zi);
        if (zi > z) si = min(si, size * 2.0);
        float k = smoothstep(r - 0.6, r + 0.6, si);
        sum += mix(sum / total, c, k);
        total += 1.0;
        r += 1.35 / r + 0.02;
      }
      gl_FragColor = vec4(sum / total, 1.0);
    }`,
    {
      tColor: { value: this.scene.texture },
      tDepth: { value: null },
      uTexel: { value: new Vector2() },
      uNear: { value: 0.1 },
      uFar: { value: 100 },
      uFocus: { value: 20 },
      uAperture: { value: 0 },
      uMax: { value: 14 },
    },
  );

  private print = pass(
    `
    varying vec2 vUv;
    uniform sampler2D tColor, tGlow;
    uniform float uBloom, uExposure, uVignette, uTime, uAspect, uVeil;
    uniform vec3 uShade, uLight, uGround;
    float hash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    vec3 curve(vec3 x) {
      vec3 a = x * (x * 2.51 + 0.03);
      vec3 b = x * (x * 2.43 + 0.59) + 0.14;
      return clamp(a / b, 0.0, 1.0);
    }
    vec3 film(vec3 c) {
      const mat3 inM = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
      const mat3 outM = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
      vec3 v = inM * c;
      vec3 a = v * (v + 0.0245786) - 0.000090537;
      vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
      vec3 full = clamp(outM * (a / b), 0.0, 1.0);
      return mix(full, curve(c * 0.62), 0.25);
    }
    void main() {
      vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
      float edge = dot(p, p);
      vec2 slip = (vUv - 0.5) * edge * 0.0012;
      vec3 c;
      c.r = texture2D(tColor, vUv - slip).r;
      c.g = texture2D(tColor, vUv).g;
      c.b = texture2D(tColor, vUv + slip).b;
      c += texture2D(tGlow, vUv).rgb * uBloom;
      c *= uExposure * (1.0 - uVignette * smoothstep(0.12, 1.15, edge));
      c = film(c);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c += uShade * (1.0 - smoothstep(0.0, 0.35, l)) + uLight * smoothstep(0.35, 1.0, l);
      c = sRGBTransferOETF(vec4(max(c, 0.0), 1.0)).rgb;
      c = mix(c, uGround, uVeil * smoothstep(0.62, 0.2, vUv.x));
      float n = hash(gl_FragCoord.xy + fract(uTime) * 517.0) + hash(gl_FragCoord.yx + fract(uTime * 1.3) * 311.0) - 1.0;
      c += n * (0.012 + 0.012 * (1.0 - l));
      gl_FragColor = vec4(c, 1.0);
    }`,
    {
      tColor: { value: null },
      tGlow: { value: null },
      uBloom: { value: 0.2 },
      uExposure: { value: 1 },
      uVignette: { value: 0.4 },
      uTime: { value: 0 },
      uAspect: { value: 1 },
      uVeil: { value: 0 },
      uGround: { value: new Color(0, 0, 0) },
      uShade: { value: new Color(0, 0, 0) },
      uLight: { value: new Color(0, 0, 0) },
    },
  );

  constructor(private renderer: WebGLRenderer) {}

  size(w: number, h: number) {
    [this.w, this.h] = [w, h];
    this.scene.depthTexture?.dispose();
    this.scene.setSize(w, h);
    this.scene.depthTexture = new DepthTexture(w, h, FloatType);
    this.sharp.setSize(w, h);
    this.glow.size(w, h);
    (this.lens.uniforms.uTexel!.value as Vector2).set(1 / w, 1 / h);
    this.print.uniforms.uAspect!.value = w / h;
  }

  tint(shade: Color, light: Color, ground: Color) {
    ground.getRGB(this.print.uniforms.uGround!.value as Color, SRGBColorSpace);
    (this.print.uniforms.uShade!.value as Color).copy(shade);
    (this.print.uniforms.uLight!.value as Color).copy(light);
  }

  /** Builds the shaders of the whole scene side by side instead of one by one when each is first seen. */
  async warm(scene: Scene, camera: PerspectiveCamera) {
    this.renderer.setRenderTarget(this.scene);
    const done = this.renderer.compileAsync(scene, camera);
    this.renderer.setRenderTarget(null);
    await done;
  }

  render(scene: Scene, camera: PerspectiveCamera, look: Look) {
    const { renderer } = this;
    renderer.setRenderTarget(this.scene);
    renderer.render(scene, camera);
    let picture = this.scene.texture;
    if (look.aperture > 0.5) {
      const u = this.lens.uniforms;
      u.tColor!.value = this.scene.texture;
      u.tDepth!.value = this.scene.depthTexture;
      u.uNear!.value = camera.near;
      u.uFar!.value = camera.far;
      u.uFocus!.value = look.focus;
      u.uAperture!.value = (look.aperture * this.h) / 900;
      u.uMax!.value = (13 * this.h) / 900;
      run(renderer, this.lens, this.sharp);
      picture = this.sharp.texture;
    }
    const glow = this.glow.build(renderer, picture, this.w, this.h, 1);
    const u = this.print.uniforms;
    u.tColor!.value = picture;
    u.tGlow!.value = glow;
    u.uBloom!.value = look.bloom;
    u.uExposure!.value = look.exposure;
    u.uVignette!.value = look.vignette;
    u.uVeil!.value = look.veil;
    u.uTime!.value = look.time;
    run(renderer, this.print, null);
  }
}
