import type { Program } from '../gl/context.ts';
import type { Look } from '../gl/develop.ts';
import type { Camera, Vec3, View } from '../gl/math.ts';

export interface Hand {
  /** position on the page, -1..1 with y up */
  at: [number, number];
  /** page units per second */
  speed: [number, number];
  down: boolean;
  /** true while the pointer is over the page at all */
  here: boolean;
}

export interface Frame {
  time: number;
  dt: number;
  /** how far the visitor has scrolled through this scene while it holds still, 0..1 */
  local: number;
  /** how present the scene is, 0..1 */
  near: number;
  hand: Hand;
  camera: Camera;
}

export interface Rig {
  focus: number;
  lens: number;
  light: Vec3;
  sheen: Vec3;
  grains: number;
  flow: number;
  floorY: number;
}

export type Uniforms = Parameters<Program['use']>[0] & object;

export interface Scene {
  readonly program: Program;
  readonly look: Look;
  readonly rig: Rig;
  view(frame: Pick<Frame, 'time' | 'local'>): View;
  update(frame: Frame): Uniforms;
  /** Returns true when the scene has taken the pointer, so the page leaves it alone. */
  press?(frame: Frame): boolean;
  release?(frame: Frame): void;
  /** Cursor to show, or nothing for the usual one. */
  cursor?(frame: Frame): string | undefined;
}
