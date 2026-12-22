import {
  CanvasTexture,
  Color,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  VideoTexture,
} from 'three';
import type { Finish } from '../finishes.ts';
import { canvas, MONO, SANS } from './textures.ts';

export const SCREEN_W = 10.2;
export const SCREEN_H = 6.375;
const PX_W = 1632;
const PX_H = 1020;

export interface Row {
  name: string;
  network: string;
}

interface Page {
  texture: Texture;
  /** videos arrive without colour conversion */
  raw: boolean;
  video?: HTMLVideoElement;
}

/** The display of the device: a strip of pages that rolls with the dial. */
export class Screen {
  readonly material: ShaderMaterial;
  readonly mesh: Mesh;
  private pages: Page[] = [];
  private home = canvas(PX_W, PX_H, () => {});
  private sign = canvas(PX_W, PX_H, () => {});
  private homeMap = this.wrap(this.home);
  private signMap = this.wrap(this.sign);
  private selected = -1;
  private signed = -1;
  private asked = new Set<number>();

  constructor(
    private rows: Row[],
    private finish: Finish,
  ) {
    this.material = new ShaderMaterial({
      uniforms: {
        tA: { value: this.homeMap },
        tB: { value: this.homeMap },
        uRaw: { value: [0, 0] },
        uRoll: { value: 0 },
        uPower: { value: 1 },
        uTime: { value: 0 },
        uTint: { value: new Color(1, 1, 1) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tA, tB;
        uniform float uRaw[2];
        uniform float uRoll, uPower, uTime;
        vec3 look(sampler2D map, vec2 uv, float raw) {
          vec3 c = texture2D(map, uv).rgb;
          return raw > 0.5 ? sRGBTransferEOTF(vec4(c, 1.0)).rgb : c;
        }
        vec3 page(vec2 uv) {
          float y = uv.y - uRoll;
          return y < 0.0 ? look(tB, vec2(uv.x, y + 1.0), uRaw[1]) : look(tA, vec2(uv.x, y), uRaw[0]);
        }
        void main() {
          vec2 at = clamp(vUv, 0.0008, 0.9992);
          vec2 size = vec2(${PX_W}.0, ${PX_H}.0);
          float speed = sin(uRoll * 3.14159);
          vec3 c = page(at);
          if (speed > 0.001) {
            for (int i = 1; i < 6; i++) c += page(at + vec2(0.0, (float(i) - 2.5) * 0.012 * speed));
            c /= 6.0;
          }
          vec2 px = vUv * size;
          float near = 1.0 - smoothstep(0.12, 0.42, fwidth(px.x));
          vec3 cell = 0.55 + 0.75 * cos(6.28318 * (px.x + vec3(0.0, 0.33, 0.67)));
          float gap = 0.72 + 0.4 * smoothstep(0.0, 0.2, fract(px.y)) * smoothstep(1.0, 0.8, fract(px.y));
          c *= mix(vec3(1.0), cell * gap * 1.5, near * 0.75);
          vec2 q = abs(vUv - 0.5) * vec2(${SCREEN_W}, ${SCREEN_H}) - vec2(${SCREEN_W / 2 - 0.14}, ${SCREEN_H / 2 - 0.14});
          float corner = smoothstep(0.02, 0.0, length(max(q, 0.0)) - 0.14);
          gl_FragColor = vec4(c * corner * uPower + 0.0015, 1.0);
        }`,
    });
    this.mesh = new Mesh(new PlaneGeometry(SCREEN_W, SCREEN_H), this.material);
    this.drawHome(0);
    this.drawSign(0);
    const home = { texture: this.homeMap, raw: false };
    this.pages = [home, ...rows.map(() => home), { texture: this.signMap, raw: false }];
  }

  private wrap(el: HTMLCanvasElement) {
    const t = new CanvasTexture(el);
    t.colorSpace = SRGBColorSpace;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.anisotropy = 16;
    return t;
  }

  /** Puts a still picture on page i, later replaced by its film. */
  async still(i: number, url: string) {
    const t = await new TextureLoader().loadAsync(url);
    t.colorSpace = SRGBColorSpace;
    t.minFilter = LinearMipmapLinearFilter;
    t.anisotropy = 16;
    if (!this.pages[i]?.video) this.pages[i] = { texture: t, raw: false };
    return t;
  }

  /** Fetches the film of page i the first time it is asked for. */
  film(i: number, url: string) {
    if (this.asked.has(i)) return;
    this.asked.add(i);
    const video = document.createElement('video');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;
    video.addEventListener(
      'loadeddata',
      () => {
        const texture = new VideoTexture(video);
        texture.minFilter = LinearFilter;
        texture.generateMipmaps = false;
        this.pages[i] = { texture, raw: true, video };
      },
      { once: true },
    );
  }

  /** position 0 is the home page, 1 to n the products, n + 1 the signature */
  show(position: number) {
    const last = this.pages.length - 1;
    const p = Math.min(last, Math.max(0, position));
    const i = Math.min(last, Math.floor(p));
    const a = this.pages[i]!;
    const b = this.pages[Math.min(last, i + 1)]!;
    const u = this.material.uniforms;
    u.tA!.value = a.texture;
    u.tB!.value = b.texture;
    u.uRaw!.value = [a.raw ? 1 : 0, b.raw ? 1 : 0];
    u.uRoll!.value = p - i;
    this.pages.forEach((page, k) => {
      if (!page.video) return;
      const wanted = k === i || (k === i + 1 && p > i);
      if (wanted && page.video.paused) void page.video.play().catch(() => {});
      if (!wanted && !page.video.paused) {
        page.video.pause();
        page.video.currentTime = 0;
      }
    });
  }

  paint(finish: Finish) {
    this.finish = finish;
    const [home, sign] = [this.selected, this.signed];
    this.selected = this.signed = -1;
    this.drawHome(home);
    this.drawSign(sign);
  }

  drawHome(selected: number) {
    if (selected === this.selected) return;
    this.selected = selected;
    const f = this.finish;
    const c = this.home.getContext('2d')!;
    this.sheet(c);
    c.fillStyle = f.ink;
    c.font = `500 46px ${SANS}`;
    c.textAlign = 'left';
    c.fillText('MezonQuark', 72, 92);
    c.fillStyle = f.soft;
    c.font = `500 30px ${SANS}`;
    c.textAlign = 'right';
    c.fillText(`${this.rows.length} products, designed and built`, PX_W - 72, 92);
    const top = 156;
    const step = (PX_H - top - 48) / this.rows.length;
    this.rows.forEach((row, i) => {
      const y = top + i * step;
      const on = i === selected;
      if (on) {
        c.fillStyle = f.accent;
        c.beginPath();
        c.roundRect(40, y + 6, PX_W - 80, step - 12, 22);
        c.fill();
      } else if (i !== selected + 1) {
        c.fillStyle = f.line;
        c.fillRect(72, y - 1, PX_W - 144, 2);
      }
      c.textBaseline = 'middle';
      c.textAlign = 'left';
      c.font = `500 54px ${SANS}`;
      c.fillStyle = on ? f.onAccent : f.ink;
      c.fillText(row.name, 72, y + step / 2 + 2);
      c.textAlign = 'right';
      c.font = `500 36px ${SANS}`;
      c.fillStyle = on ? f.onAccent : f.soft;
      c.fillText(row.network, PX_W - 72, y + step / 2 + 2);
      c.textBaseline = 'alphabetic';
    });
    this.homeMap.needsUpdate = true;
  }

  /** progress 0 to 1 while the visitor holds, 1 is signed */
  drawSign(progress: number) {
    const step = Math.round(progress * 60) / 60;
    if (step === this.signed) return;
    this.signed = step;
    const f = this.finish;
    const c = this.sign.getContext('2d')!;
    const done = step >= 1;
    this.sheet(c);
    c.textAlign = 'left';
    c.fillStyle = f.soft;
    c.font = `500 34px ${SANS}`;
    c.fillText(done ? 'Signed' : 'Signature request', 72, 96);
    c.fillStyle = f.ink;
    c.font = `500 150px ${SANS}`;
    c.letterSpacing = '-6px';
    c.fillText(done ? 'Say hello.' : 'Hire MezonQuark', 64, 268);
    c.letterSpacing = '0px';
    const rows: [string, string][] = [
      ['From', 'you'],
      ['For', 'web3 full-stack work'],
      ['Gas', 'one message'],
    ];
    rows.forEach(([k, v], i) => {
      const y = 384 + i * 112;
      c.fillStyle = f.line;
      c.fillRect(72, y, PX_W - 144, 2);
      c.fillStyle = f.soft;
      c.font = `500 42px ${SANS}`;
      c.fillText(k, 72, y + 72);
      c.fillStyle = f.ink;
      c.font = `500 42px ${MONO}`;
      c.textAlign = 'right';
      c.fillText(v, PX_W - 72, y + 72);
      c.textAlign = 'left';
    });
    const y = 798;
    c.strokeStyle = f.accent;
    c.lineWidth = 3;
    c.beginPath();
    c.roundRect(72, y, PX_W - 144, 140, 70);
    c.stroke();
    c.save();
    c.clip();
    c.fillStyle = f.accent;
    c.fillRect(72, y, (PX_W - 144) * step, 140);
    c.restore();
    c.textAlign = 'center';
    c.font = `500 50px ${SANS}`;
    c.fillStyle = step > 0.5 ? f.onAccent : f.accent;
    c.fillText(done ? 'Thank you' : 'Hold the dial to sign', PX_W / 2, y + 88);
    this.signMap.needsUpdate = true;
  }

  private sheet(c: CanvasRenderingContext2D) {
    const g = c.createLinearGradient(0, 0, PX_W * 0.4, PX_H);
    g.addColorStop(0, this.finish.skyHigh);
    g.addColorStop(1, this.finish.skyLow);
    c.fillStyle = g;
    c.fillRect(0, 0, PX_W, PX_H);
  }
}
