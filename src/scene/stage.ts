import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  RedFormat,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SpotLight,
  type Texture,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { Finish } from '../finishes.ts';
import { Pyramid } from './post.ts';
import { canvas, clouds, dice, SANS } from './textures.ts';

export const FLOOR = -5.7;
const WALL_Z = -17;

/** Light tent around the device. Only ever seen as reflections in the metal. */
export function studio(renderer: WebGLRenderer, finish: Finish): Texture {
  const room = new Scene();
  const warm = new Color(finish.warm);
  const cool = new Color(finish.cool);
  const halo = new Color(finish.halo);
  room.add(
    new Mesh(
      new SphereGeometry(50, 32, 24),
      new ShaderMaterial({
        side: BackSide,
        uniforms: { low: { value: new Color(finish.skyLow) }, high: { value: halo.clone().multiplyScalar(0.5) } },
        vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader:
          'varying vec3 d; uniform vec3 low, high; void main() { float t = normalize(d).y * 0.5 + 0.5; gl_FragColor = vec4(mix(low, high, t * t), 1.0); }',
      }),
    ),
  );
  const box = (dir: [number, number, number], w: number, h: number, color: Color, power: number, soft = 0.3) => {
    const mesh = new Mesh(
      new PlaneGeometry(w, h),
      new ShaderMaterial({
        side: DoubleSide,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        uniforms: { color: { value: color.clone().multiplyScalar(power) }, soft: { value: soft } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          varying vec2 vUv; uniform vec3 color; uniform float soft;
          void main() {
            vec2 d = min(vUv, 1.0 - vUv);
            float a = smoothstep(0.0, soft, d.x) * smoothstep(0.0, soft, d.y);
            gl_FragColor = vec4(color * a, 1.0);
          }`,
      }),
    );
    mesh.position.set(...dir).normalize().multiplyScalar(12);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  box([0, 1, -0.12], 17, 12, warm, 2.6, 0.5);
  box([0, 0.42, -1], 26, 4.5, warm, 2.3, 0.4);
  box([-1, 0.25, 0.35], 2.2, 15, cool, 7, 0.4);
  box([1, 0.2, 0.05], 1.3, 13, warm, 7.5, 0.4);
  box([0.7, 0.55, 0.9], 5, 2.2, warm, 1.5, 0.45);
  box([-0.45, -0.2, 1], 9, 2.4, cool, 0.35, 0.5);
  const maker = new PMREMGenerator(renderer);
  const { texture } = maker.fromScene(room, 0.012, 0.1, 100, { size: 512 });
  maker.dispose();
  return texture;
}

/** Everything around the device: backdrop, light wall, wet floor, dust and lamps. */
export class Stage {
  readonly group = new Group();
  readonly key = new SpotLight('#ffffff', 2.6, 0, 0.42, 0.9, 0);
  readonly rim = new SpotLight('#ffffff', 2.2, 0, 0.6, 1, 0);
  private sky: ShaderMaterial;
  private wallMesh: Mesh;
  private floorMesh: Mesh;
  private dust: ShaderMaterial;
  readonly wall: ShaderMaterial;
  readonly floor: ShaderMaterial;
  private pages: { texture: Texture; w: number; h: number }[] = [];
  private mirror = new WebGLRenderTarget(2, 2, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter });
  private soft = new Pyramid(4, false);
  private eye = new PerspectiveCamera();

  constructor() {
    this.sky = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: {
        uLow: { value: new Color() },
        uHigh: { value: new Color() },
        uHalo: { value: new Color() },
        uGlow: { value: 1 },
        uCentre: { value: new Vector3(0, 0.05, -1) },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = (modelMatrix * vec4(position, 0.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 uLow, uHigh, uHalo, uCentre;
        uniform float uGlow;
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = mix(uLow, uHigh, smoothstep(-0.35, 0.55, d.y));
          float a = max(0.0, dot(d, normalize(uCentre)));
          c += uHalo * uGlow * (pow(a, 7.0) * 0.32 + pow(a, 30.0) * 0.3);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const sky = new Mesh(new SphereGeometry(160, 48, 32), this.sky);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    this.group.add(sky);

    this.wall = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        tA: { value: null },
        tB: { value: null },
        uRoll: { value: 0 },
        uPower: { value: 1 },
        uLit: { value: 0 },
        uColor: { value: new Color() },
        uSpill: { value: new Color() },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tA, tB;
        uniform float uRoll, uPower, uLit;
        uniform vec3 uColor, uSpill;
        float ink(vec2 uv, float lod) {
          if (uv.y < 0.0) return textureLod(tB, uv + vec2(0.0, 1.0), lod).r;
          return textureLod(tA, uv, lod).r;
        }
        void main() {
          float wave = clamp(uRoll * 1.5 - vUv.x * 0.5, 0.0, 1.0);
          wave = wave * wave * (3.0 - 2.0 * wave);
          vec2 uv = vec2(vUv.x, vUv.y - wave);
          float sweep = smoothstep(0.0, 0.35, uLit * 1.35 - vUv.x);
          float lod = log2(max(length(dFdx(vUv) * vec2(textureSize(tA, 0))), length(dFdy(vUv) * vec2(textureSize(tA, 0)))));
          float a = ink(uv, max(lod, 0.0));
          float s = ink(uv, 5.0) * 0.6 + ink(uv, 7.0) * 0.9;
          float body = 0.82 + 0.3 * smoothstep(0.15, 0.85, vUv.y);
          vec3 c = uColor * a * body + uSpill * s;
          gl_FragColor = vec4(c * uPower * sweep, 1.0);
        }`,
    });
    this.wallMesh = new Mesh(new PlaneGeometry(1, 1), this.wall);
    this.wallMesh.position.z = WALL_Z;
    this.wallMesh.renderOrder = -5;
    this.group.add(this.wallMesh);

    this.floor = new ShaderMaterial({
      transparent: true,
      uniforms: {
        tMirror: { value: this.mirror.texture },
        tSoft: { value: null },
        tSofter: { value: null },
        tWear: { value: clouds(512, 21, 0, 1) },
        uMatrix: { value: new Matrix4() },
        uLow: { value: new Color() },
        uEye: { value: new Vector3() },
        uPower: { value: 1 },
      },
      vertexShader: `
        uniform mat4 uMatrix;
        varying vec4 vProj;
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          vProj = uMatrix * w;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        varying vec4 vProj;
        varying vec3 vWorld;
        uniform sampler2D tMirror, tSoft, tSofter, tWear;
        uniform vec3 uLow, uEye;
        uniform float uPower;
        void main() {
          vec2 uv = vProj.xy / vProj.w;
          float wear = texture2D(tWear, vWorld.xz * 0.045).r;
          float fine = texture2D(tWear, vWorld.xz * 0.31).r;
          uv += (vec2(fine, wear) - 0.5) * 0.006;
          vec3 near = texture2D(tMirror, uv).rgb;
          vec3 mid = texture2D(tSoft, uv).rgb;
          vec3 far = texture2D(tSofter, uv).rgb;
          vec3 smear = vec3(0.0);
          for (int i = 0; i < 8; i++) smear += texture2D(tSoft, uv + vec2(0.0, (float(i) - 3.5) * 0.011)).rgb;
          smear /= 8.0;
          vec3 r = mix(mix(smear, mid, 0.35), far, smoothstep(0.35, 0.85, wear) * 0.6);
          r = mix(r, near, 0.12 * (1.0 - wear));
          vec3 v = normalize(uEye - vWorld);
          float f = 0.07 + 0.93 * pow(1.0 - max(v.y, 0.0), 4.0);
          float reach = smoothstep(78.0, 22.0, length(vWorld.xz - vec2(0.0, -4.0)));
          gl_FragColor = vec4(uLow * 0.6 + r * f * (0.75 + 0.35 * fine) * uPower, reach);
        }`,
    });
    this.floorMesh = new Mesh(new PlaneGeometry(220, 220).rotateX(-Math.PI / 2), this.floor);
    this.floorMesh.position.y = FLOOR;
    this.floorMesh.renderOrder = -4;
    this.group.add(this.floorMesh);

    const r = dice(77);
    const count = 420;
    const spots = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      spots.set([(r() - 0.5) * 60, r() * 32 + FLOOR, (r() - 0.45) * 44, r()], i * 4);
    }
    const motes = new BufferGeometry();
    motes.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    motes.setAttribute('aSpot', new BufferAttribute(spots, 4));
    this.dust = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uScale: { value: 1 }, uColor: { value: new Color() }, uPower: { value: 1 } },
      vertexShader: `
        attribute vec4 aSpot;
        uniform float uTime, uScale;
        varying float vA;
        void main() {
          vec3 p = aSpot.xyz;
          float s = aSpot.w * 40.0;
          p += vec3(sin(uTime * 0.11 + s), sin(uTime * 0.07 + s * 1.7), cos(uTime * 0.09 + s * 2.3)) * 1.4;
          vec4 v = viewMatrix * vec4(p, 1.0);
          float z = -v.z;
          float soft = abs(z - 30.0) / 30.0;
          gl_PointSize = uScale * (0.05 + aSpot.w * 0.05 + soft * 0.12) / max(z, 1.0);
          vA = (0.35 + 0.65 * sin(uTime * 0.4 + s) * sin(uTime * 0.23 + s * 3.0)) / (1.0 + soft * 6.0);
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: `
        varying float vA;
        uniform vec3 uColor;
        uniform float uPower;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(uColor * uPower * vA * smoothstep(1.0, 0.2, d) * 0.5, 1.0);
        }`,
    });
    const points = new Points(motes, this.dust);
    points.frustumCulled = false;
    points.name = 'dust';
    this.group.add(points);

    this.key.position.set(-14, 26, 20);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.camera.near = 8;
    this.key.shadow.camera.far = 70;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.03;
    this.key.shadow.radius = 5;
    this.rim.position.set(16, 12, -20);
    this.group.add(this.key, this.key.target, this.rim, this.rim.target);
  }

  apply(finish: Finish) {
    const set = (m: ShaderMaterial, name: string, hex: string, k = 1) =>
      (m.uniforms[name]!.value as Color).set(hex).multiplyScalar(k);
    set(this.sky, 'uLow', finish.skyLow);
    set(this.sky, 'uHigh', finish.skyHigh);
    set(this.sky, 'uHalo', finish.halo);
    set(this.wall, 'uColor', finish.warm, 1.35);
    set(this.wall, 'uSpill', finish.warm, 0.05);
    set(this.floor, 'uLow', finish.skyLow);
    set(this.dust, 'uColor', finish.warm);
    this.key.color.set(finish.warm).lerp(new Color('#ffffff'), 0.55);
    this.rim.color.set(finish.cool);
  }

  /** Prints the words for the light wall. Every page has the shape of the wall itself. */
  write(pages: string[][], aspect: number, { margin = 0.035, top = 0.13, first = 0.765, rest = 0.9 } = {}) {
    for (const p of this.pages) p.texture.dispose();
    this.pages = pages.map((lines, i) => {
      const w = i === 0 ? 4096 : 3072;
      const h = Math.round(w / aspect);
      const probe = canvas(4, 4, () => {}).getContext('2d')!;
      const em = 200;
      const set = (c: CanvasRenderingContext2D, px: number) => {
        c.font = `500 ${px}px ${SANS}`;
        c.letterSpacing = `${-0.052 * px}px`;
      };
      set(probe, em);
      const room = w * (i === 0 ? first : rest);
      const widest = Math.max(...(i === 0 ? lines : pages.slice(1).flat()).map((l) => probe.measureText(l).width));
      const px = Math.min((room / widest) * em, (h * 0.3 * (i === 0 ? 1 : 1.5)) / 1);
      const el = canvas(w, h, (c) => {
        set(c, px);
        c.fillStyle = '#fff';
        c.textBaseline = 'alphabetic';
        lines.forEach((l, k) => c.fillText(l, w * margin + c.measureText(l).actualBoundingBoxLeft, h * top + px * 0.72 + k * px * 0.92));
      });
      const texture = new CanvasTexture(el);
      texture.format = RedFormat;
      texture.minFilter = LinearMipmapLinearFilter;
      texture.anisotropy = 8;
      return { texture, w, h };
    });
    this.roll(0);
  }

  /** Turns the wall to a page; fractions are on the way to the next one. */
  roll(position: number) {
    const last = this.pages.length - 1;
    const p = Math.min(last, Math.max(0, position));
    const i = Math.floor(p);
    this.wall.uniforms.tA!.value = this.pages[i]!.texture;
    this.wall.uniforms.tB!.value = this.pages[Math.min(last, i + 1)]!.texture;
    this.wall.uniforms.uRoll!.value = p - i;
  }

  /** Fits the wall to what this camera sees, so words on it line up with the page. */
  fit(camera: PerspectiveCamera) {
    const ahead = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const distance = (WALL_Z - camera.position.z) / ahead.z;
    const h = 2 * distance * Math.tan((camera.fov * Math.PI) / 360);
    this.wallMesh.scale.set(h * camera.aspect, h, 1);
    this.wallMesh.position.copy(ahead.multiplyScalar(distance).add(camera.position));
  }

  size(w: number, h: number) {
    const [a, b] = [Math.max(2, w >> 1), Math.max(2, h >> 1)];
    this.mirror.setSize(a, b);
    this.soft.size(a, b);
    this.dust.uniforms.uScale!.value = h * 1.6;
  }

  tick(time: number) {
    this.dust.uniforms.uTime!.value = time;
  }

  set mist(power: number) {
    this.dust.uniforms.uPower!.value = power;
  }

  set halo(power: number) {
    this.sky.uniforms.uGlow!.value = power;
  }

  /** Draws the room upside down and hands it to the floor. */
  reflect(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    const { eye } = this;
    const flip = (v: Vector3) => v.set(v.x, 2 * FLOOR - v.y, v.z);
    const from = new Vector3().setFromMatrixPosition(camera.matrixWorld);
    const ahead = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(from);
    const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    eye.position.copy(flip(from.clone()));
    eye.up.set(-up.x, up.y, -up.z);
    eye.lookAt(flip(ahead));
    eye.near = camera.near;
    eye.far = camera.far;
    eye.updateMatrixWorld();
    eye.projectionMatrix.copy(camera.projectionMatrix);
    eye.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    const m = this.floor.uniforms.uMatrix!.value as Matrix4;
    m.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    m.multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    (this.floor.uniforms.uEye!.value as Vector3).copy(from);

    this.floorMesh.visible = false;
    const auto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    const glow = this.wall.uniforms.uPower!;
    const full = glow.value as number;
    glow.value = full * 0.24;
    renderer.setRenderTarget(this.mirror);
    renderer.render(scene, eye);
    glow.value = full;
    renderer.shadowMap.autoUpdate = auto;
    this.floorMesh.visible = true;
    this.soft.build(renderer, this.mirror.texture, this.mirror.width, this.mirror.height, 0);
    this.floor.uniforms.tSoft!.value = this.soft.levels[0]!.texture;
    this.floor.uniforms.tSofter!.value = this.soft.levels[2]!.texture;
  }
}
