import {
  AdditiveBlending,
  Color,
  DoubleSide,
  type Material,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  ShaderMaterial,
  type Texture,
} from 'three';
import type { Finish } from '../finishes.ts';
import { blasted, clouds, rings } from './textures.ts';

export interface Flow {
  uTime: { value: number };
  uPower: { value: number };
  uGlow: { value: Color };
}

/** Lets short bursts of light run along strips that carry an aLane attribute. */
function flowing(material: MeshStandardMaterial, period: number, speed: number, share: number): Flow {
  const flow: Flow = { uTime: { value: 0 }, uPower: { value: 0 }, uGlow: { value: new Color(1, 0.7, 0.35) } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, flow);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aLane;\nvarying vec3 vLane;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLane = vec3(uv.x, aLane);');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLane;
        uniform float uTime, uPower;
        uniform vec3 uGlow;
        float laneHash(float n) { return fract(sin(n * 91.345) * 47453.5453); }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float seed = laneHash(floor(vLane.y + 0.5) + 1.7);
        float s = vLane.x / ${period.toFixed(2)} - uTime * ${speed.toFixed(2)} * (0.7 + seed * 0.6) + seed * 23.0;
        float head = fract(-s);
        float on = step(${(1 - share).toFixed(2)}, laneHash(floor(-s) * 3.0 + floor(seed * 57.0)));
        float burst = pow(1.0 - head, 5.0) * smoothstep(0.0, 0.025, head) * on;
        totalEmissiveRadiance += uGlow * uPower * burst;`,
      );
  };
  return flow;
}

const linear = (hex: string) => new Color(hex);

export class Materials {
  private grain = blasted(3, 1.1);
  private fine = blasted(5, 0.7, 11);
  private lathe = rings(0.9, 0.55);
  private wear = clouds(512, 5, 0.25, 1);

  shell = new MeshPhysicalMaterial({
    metalness: 1,
    roughness: 0.42,
    normalMap: this.grain,
    clearcoat: 0.12,
    clearcoatRoughness: 0.5,
  });
  frame = new MeshStandardMaterial({ metalness: 1, roughness: 0.46, normalMap: this.grain });
  edge = new MeshStandardMaterial({ metalness: 1, roughness: 0.16 });
  grip = new MeshStandardMaterial({ metalness: 1, roughness: 0.3 });
  lathed = new MeshPhysicalMaterial({
    metalness: 1,
    roughness: 0.27,
    anisotropy: 0.82,
    normalMap: this.lathe,
    side: DoubleSide,
  });
  gold = new MeshStandardMaterial({ metalness: 1, roughness: 0.24, normalMap: this.fine });
  trace = new MeshStandardMaterial({ metalness: 1, roughness: 0.3 });
  copper = new MeshPhysicalMaterial({ metalness: 1, roughness: 0.26, clearcoat: 0.6, clearcoatRoughness: 0.18 });
  board = new MeshPhysicalMaterial({
    metalness: 0,
    roughness: 0.5,
    normalMap: this.fine,
    clearcoat: 0.35,
    clearcoatRoughness: 0.32,
  });
  epoxy = new MeshStandardMaterial({ color: '#0d0e10', metalness: 0, roughness: 0.52, normalMap: this.grain });
  nickel = new MeshPhysicalMaterial({ color: '#c9c6c0', metalness: 1, roughness: 0.3, normalMap: this.fine });
  tin = new MeshStandardMaterial({ color: '#cfd0d2', metalness: 1, roughness: 0.3 });
  ceramic = new MeshStandardMaterial({ color: '#8d7c68', metalness: 0, roughness: 0.55 });
  dark = new MeshStandardMaterial({ color: '#050506', metalness: 0, roughness: 0.75 });
  rubber = new MeshStandardMaterial({ color: '#0b0c0e', metalness: 0, roughness: 0.82 });
  bezel = new MeshStandardMaterial({ color: '#020203', metalness: 0, roughness: 0.4 });
  ferrite = new MeshStandardMaterial({ color: '#0f0e0e', metalness: 0.15, roughness: 0.62, normalMap: this.grain });

  /** glass only adds what it reflects */
  glass = new MeshPhysicalMaterial({
    color: '#000000',
    metalness: 0,
    roughness: 0.05,
    roughnessMap: this.wear,
    ior: 1.55,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  glassEdge = new MeshPhysicalMaterial({
    color: '#0e1a1c',
    metalness: 0,
    roughness: 0.12,
    transparent: true,
    opacity: 0.75,
    side: DoubleSide,
  });

  /** polished silicon, one for each scheme */
  dies = [0, 1, 2].map(
    () => new MeshPhysicalMaterial({ metalness: 0.92, roughness: 0.4, clearcoat: 0.45, clearcoatRoughness: 0.1 }),
  );

  engraved = new MeshStandardMaterial({ metalness: 0.4, roughness: 0.75 });
  laser = new MeshStandardMaterial({ color: '#b9bcc0', metalness: 0.2, roughness: 0.7 });
  gilt = new MeshStandardMaterial({ metalness: 1, roughness: 0.3 });
  silk = new MeshStandardMaterial({ color: '#c9c5bb', metalness: 0, roughness: 0.8 });

  traceFlow = flowing(this.trace, 5.5, 0.34, 0.42);
  coilFlow = flowing(this.copper, 26, 0.16, 0.8);

  led = new ShaderMaterial({
    uniforms: {
      uColor: { value: new Color() },
      uFrom: { value: 0 },
      uTo: { value: 1 },
      uPower: { value: 1 },
      uIdle: { value: 0.04 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec3 uColor;
      uniform float uFrom, uTo, uPower, uIdle;
      void main() {
        float t = fract(0.25 - vUv.y + 1.0);
        float mid = (uFrom + uTo) * 0.5;
        float reach = (uTo - uFrom) * 0.5;
        float d = abs(fract(t - mid + 0.5) - 0.5);
        float lit = reach >= 0.499 ? 1.0 : smoothstep(0.012, 0.0, d - reach) * step(0.0005, reach);
        gl_FragColor = vec4(uColor * (uIdle + lit * uPower), 1.0);
      }`,
  });

  /** every material whose colour depends on the finish */
  private tinted: [MeshStandardMaterial, Exclude<keyof Finish, 'dies'>, number][] = [
    [this.shell, 'shell', 1],
    [this.frame, 'frame', 1],
    [this.edge, 'edge', 1],
    [this.grip, 'shell', 0.92],
    [this.lathed, 'shell', 1.12],
    [this.gold, 'gold', 1],
    [this.trace, 'gold', 0.95],
    [this.copper, 'gold', 0.9],
    [this.gilt, 'gold', 1],
    [this.board, 'board', 1],
  ];

  constructor() {
    this.shell.normalScale.setScalar(0.22);
    this.frame.normalScale.setScalar(0.25);
    this.lathed.normalScale.set(0.5, 0);
    this.gold.normalScale.setScalar(0.12);
    this.nickel.normalScale.setScalar(0.16);
    this.board.normalScale.setScalar(0.3);
    this.epoxy.normalScale.setScalar(0.5);
    this.ferrite.normalScale.setScalar(0.4);
    // the lamps would show up as hard white dots, the glass should only mirror the room
    this.glass.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\nreflectedLight.directSpecular *= 0.0;',
      );
    };
  }

  apply(finish: Finish) {
    for (const [m, key, k] of this.tinted) m.color.copy(linear(finish[key])).multiplyScalar(k);
    this.dies.forEach((m, i) => m.color.set(finish.dies[i]!));
    this.engraved.color.copy(linear(finish.shell)).multiplyScalar(0.05);
    const glow = linear(finish.accent);
    this.traceFlow.uGlow.value.copy(glow);
    this.coilFlow.uGlow.value.copy(glow);
    (this.led.uniforms.uColor!.value as Color).copy(glow);
  }

  tick(time: number) {
    this.traceFlow.uTime.value = time;
    this.coilFlow.uTime.value = time;
  }

  set environment(map: Texture | null) {
    for (const m of Object.values(this) as unknown[]) {
      if ((m as Material)?.isMaterial && 'envMap' in (m as object)) (m as MeshStandardMaterial).envMap = map;
    }
  }
}
