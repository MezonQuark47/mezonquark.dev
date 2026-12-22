import type { GL } from '../gl/context.ts';
import source from '../data/letters.json';

type Command = [kind: string, narrow: number[], wide: number[]];
const shapes = source.shapes as unknown as Record<string, Command[]>;
const words = source.words as unknown as Record<string, [number, number][]>;

export type Name = keyof typeof source.words;

/** A name whose letters are drawn from their outlines, each at its own width. */
export class Lettering {
  /** where the name sits on the page: left, bottom, width, height, all 0..1 */
  readonly box = new Float32Array(4);
  readonly texture: WebGLTexture;
  /** how wide each letter is drawn, 0 narrowest to 1 widest */
  readonly widths: number[];
  private readonly gl: GL;
  private readonly name: string;
  private readonly canvas = document.createElement('canvas');
  private readonly ink: CanvasRenderingContext2D;
  private size = 0;
  private drawn = '';

  constructor(gl: GL, name: Name, width = 0.5) {
    this.gl = gl;
    this.name = name;
    this.widths = Array.from(name, () => width);
    this.ink = this.canvas.getContext('2d', { willReadFrequently: false })!;
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  /** Empty space the first letter keeps on its left, in ems. */
  get bearing() {
    const points = shapes[this.name[0]!]!.flatMap(([, narrow, wide]) => narrow.map((v, k) => (k % 2 ? 1 : v + (wide[k]! - v) * this.widths[0]!)));
    return Math.min(...points);
  }

  /** Width of the whole name in ems, at the letters' current widths. */
  get ems() {
    return words[this.name]!.reduce((sum, [a, b], i) => sum + a + (b - a) * this.widths[i]!, 0);
  }

  /** Sets every letter to the one width that makes the name `ems` wide. */
  fit(ems: number) {
    const [a, b] = words[this.name]!.reduce(([x, y], [p, q]) => [x + p, y + q], [0, 0]);
    this.widths.fill(Math.min(1.1, Math.max(0, (ems - a) / (b - a))));
  }

  /** Places the name: left edge and baseline in pixels from the top left, letters `size` pixels tall per em. */
  place(left: number, baseline: number, size: number, page: { width: number; height: number; scale: number }) {
    const pad = 0.06, up = 0.82, down = 0.24;
    const ems = this.ems + pad * 2;
    this.box[0] = (left - pad * size) / page.width;
    this.box[1] = 1 - (baseline + down * size) / page.height;
    this.box[2] = (ems * size) / page.width;
    this.box[3] = ((up + down) * size) / page.height;
    const width = Math.ceil(ems * size * page.scale), height = Math.ceil((up + down) * size * page.scale);
    const key = `${width}x${height}:${this.widths.map((w) => w.toFixed(3)).join()}`;
    if (key === this.drawn) return;
    this.drawn = key;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.size = size * page.scale;
    this.draw(pad, up);
  }

  private draw(pad: number, up: number) {
    const { ink, gl, size } = this;
    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.fillStyle = '#000';
    ink.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ink.fillStyle = '#fff';
    let x = pad;
    words[this.name]!.forEach(([a, b], i) => {
      const w = this.widths[i]!;
      ink.setTransform(size, 0, 0, -size, x * size, up * size);
      ink.beginPath();
      for (const [kind, narrow, wide] of shapes[this.name[i]!]!) {
        const p = narrow.map((v, k) => v + (wide[k]! - v) * w);
        if (kind === 'm') ink.moveTo(p[0]!, p[1]!);
        else if (kind === 'l') ink.lineTo(p[0]!, p[1]!);
        else if (kind === 'q') ink.quadraticCurveTo(p[0]!, p[1]!, p[2]!, p[3]!);
        else ink.closePath();
      }
      ink.fill();
      x += a + (b - a) * w;
    });
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, this.canvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
}
