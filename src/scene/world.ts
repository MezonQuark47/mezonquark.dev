import {
  Color,
  MathUtils,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { products } from '../data/facts.ts';
import type { Finish } from '../finishes.ts';
import { Device, type Part } from './device.ts';
import { Materials } from './materials.ts';
import { type Look, Post } from './post.ts';
import { Screen } from './screen.ts';
import { Stage, studio } from './stage.ts';

/** Everything the timeline can move. Angles are degrees, lengths are device units. */
export const start = {
  yaw: 0,
  pitch: 0,
  dist: 36,
  tx: 0,
  ty: 0,
  tz: 0,
  fov: 27,
  roll: 0,
  shift: 0,
  x: 0,
  y: 0,
  z: 0,
  rx: 0,
  ry: 0,
  rz: 0,
  open: 0,
  dial: 0,
  keys: 0,
  glass: 0,
  face: 0,
  panel: 0,
  chip: 0,
  crypto: 0,
  board: 0,
  frame: 0,
  coil: 0,
  back: 0,
  chipTilt: 0,
  cryptoTilt: 0,
  viewTilt: 0,
  glassDown: 0,
  shade: 1,
  knob: 0,
  press: 0,
  env: 1,
  turn: 0,
  tilt: 0,
  key: 1,
  rim: 1,
  halo: 1,
  mist: 1,
  wall: 1,
  lit: 1,
  page: 0,
  screen: 0,
  light: 1,
  led: 1,
  from: 0,
  to: 1,
  flow: 0,
  waves: 0,
  focus: 0,
  aperture: 0,
  bloom: 0.2,
  exposure: 1,
  vignette: 0.45,
  veil: 0,
};
export type State = typeof start;

const LAYERS: Part[] = ['dial', 'keys', 'glass', 'face', 'panel', 'chip', 'crypto', 'board', 'frame', 'coil', 'back'];
const rad = MathUtils.degToRad;

export class World {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(27, 1, 0.5, 340);
  readonly materials = new Materials();
  readonly screen: Screen;
  readonly device: Device;
  readonly stage = new Stage();
  private post: Post;
  private width = 1;
  private height = 1;
  private target = new Vector3();

  constructor(
    canvas: HTMLCanvasElement,
    finish: Finish,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.autoClear = true;
    this.screen = new Screen(products, finish);
    this.device = new Device(this.materials, this.screen);
    this.post = new Post(this.renderer);
    this.scene.add(this.stage.group, this.device.root);
    this.paint(finish);
  }

  paint(finish: Finish) {
    this.materials.apply(finish);
    this.stage.apply(finish);
    this.screen.paint(finish);
    this.scene.environment?.dispose();
    this.scene.environment = studio(this.renderer, finish);
    this.device.root.traverse((o) => {
      const source = o.userData.source;
      const own = (o as unknown as { material?: { color: Color } }).material;
      if (source && own) own.color.copy(source.color);
    });
    const shade = new Color(finish.skyHigh);
    this.post.tint(shade.multiplyScalar(0.12), new Color(finish.warm).multiplyScalar(0.012), new Color(finish.ground));
  }

  private reach(s: State) {
    return s.dist * Math.max(1, 1.72 / this.camera.aspect);
  }

  size(width: number, height: number, ratio: number) {
    [this.width, this.height] = [width, height];
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
    this.post.size(w, h);
    this.stage.size(w, h);
    this.camera.aspect = width / height;
  }

  /** The camera on its arc around a point. Narrow windows step back a little. */
  aim(s: State, camera = this.camera) {
    const { target } = this;
    const dist = this.reach(s);
    target.set(s.tx, s.ty, s.tz);
    const [yaw, pitch] = [rad(s.yaw), rad(s.pitch)];
    camera.position.set(
      target.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      target.y + Math.sin(pitch) * dist,
      target.z + Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    camera.up.set(Math.sin(rad(s.roll)), Math.cos(rad(s.roll)), 0);
    camera.fov = s.fov;
    camera.lookAt(target);
    camera.setViewOffset(this.width, this.height, -s.shift * this.width, 0, this.width, this.height);
    camera.updateMatrixWorld();
  }

  /** Has everything ready before the first picture, also what is still hidden inside the device. */
  async warm(open: State) {
    await this.post.warm(this.scene, this.camera);
    this.draw(open, 0);
  }

  draw(s: State, time: number) {
    const { device, stage, materials, scene } = this;
    device.root.position.set(s.x, s.y, s.z);
    device.root.rotation.set(rad(s.rx), rad(s.ry), rad(s.rz), 'YXZ');
    device.pose(s.open, Object.fromEntries(LAYERS.map((p) => [p, s[p as keyof State]])));
    device.parts.chip.rotation.x = rad(s.chipTilt);
    device.parts.crypto.rotation.x = rad(s.cryptoTilt);
    device.parts.panel.rotation.x = device.parts.glass.rotation.x = rad(s.viewTilt);
    device.parts.glass.position.y = -s.glassDown;
    device.knob.rotation.z = -s.knob * Math.PI * 2;
    device.button.position.z = -0.07 * s.press;

    materials.tick(time);
    materials.traceFlow.uPower.value = s.flow;
    materials.coilFlow.uPower.value = s.waves;
    const led = materials.led.uniforms;
    led.uFrom!.value = s.from;
    led.uTo!.value = s.to;
    led.uPower!.value = s.led;

    this.screen.show(s.screen);
    this.screen.material.uniforms.uPower!.value = s.light;
    this.screen.material.uniforms.uTime!.value = time;

    scene.environmentIntensity = s.env;
    scene.environmentRotation.set(rad(s.tilt), rad(s.turn), 0);
    stage.key.intensity = 2.6 * s.key;
    stage.key.shadow.intensity = s.shade;
    stage.rim.intensity = 2.2 * s.rim;
    stage.key.target.position.copy(device.root.position);
    stage.rim.target.position.copy(device.root.position);
    stage.halo = s.halo;
    stage.mist = s.mist;
    stage.wall.uniforms.uPower!.value = s.wall;
    stage.wall.uniforms.uLit!.value = s.lit;
    stage.roll(s.page);
    stage.tick(time);

    this.aim(s);
    scene.updateMatrixWorld();
    stage.reflect(this.renderer, scene, this.camera);
    const look: Look = {
      focus: Math.max(0.6, this.reach(s) + s.focus),
      aperture: s.aperture,
      bloom: s.bloom,
      exposure: s.exposure,
      vignette: s.vignette,
      veil: s.veil,
      time,
    };
    this.post.render(scene, this.camera, look);
  }
}
