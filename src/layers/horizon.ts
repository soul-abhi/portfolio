import type { Camera } from '../core/camera';
import { Night } from '../intro/night';
import { Dragon } from './dragon';
import { ZOOM_STEP } from '../world/types';

/**
 * The hero's ground: the intro's night carried on into the site - the moonlit
 * ridges, the ruined tower, the lake and the moon's path on it, under the same
 * dithered sky.
 *
 * It is screen-fixed, not part of the world. As the camera descends past the
 * surface it draws nearer and dims within half a stratum, so the plates below sit
 * against a quieter version of the same night rather than on plain black.
 *
 * Drawn on a cell grid like the intro, one cell per art pixel, at the same
 * pixel scale the intro picks for the viewport.
 */

const HORIZON = 0.73;
/** Background, not the subject: it stays a little under full strength. */
const STRENGTH = 0.82;
/** Log-zoom over which it fades once the camera dives past the surface. */
const FADE = Math.log(ZOOM_STEP) * 0.5;
/** How much of it stays behind the plates, as a share of full strength. */
const BELOW = 0.42;

export class Horizon {
  private ctx: CanvasRenderingContext2D;
  private night: Night;
  private dragon = new Dragon();
  private cols = 1;
  private rows = 1;
  private shown = -1;

  constructor(
    private canvas: HTMLCanvasElement,
    private still: boolean,
  ) {
    // The land drifts past like the view from a train, unless motion is reduced.
    this.night = new Night({ sky: true, moon: [0.655, 0.1], drift: !still });
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('horizon: no 2d context');
    this.ctx = ctx;
  }

  resize(w: number, h: number): void {
    const q = cellFor(w, h);
    this.cols = Math.ceil(w / q);
    this.rows = Math.ceil(h / q);
    this.canvas.width = this.cols;
    this.canvas.height = this.rows;
    this.canvas.style.width = `${this.cols * q}px`;
    this.canvas.style.height = `${this.rows * q}px`;
    // Clear of the islands: high between the second and third, or up in the
    // corner on a narrow screen, where the title fills the middle.
    this.night.setMoon(w < 760 ? [0.82, 0.15] : [0.655, 0.1]);
    this.night.layout(this.cols, this.rows, Math.round(this.rows * HORIZON));
    this.shown = -1;
  }

  /** `rootZ` is the camera's z when it is settled on the surface. */
  draw(cam: Camera, t: number, rootZ: number): void {
    const d = Math.max(0, cam.z - rootZ) / FADE;
    const a = (1 - smooth(d) * (1 - BELOW)) * STRENGTH;
    if (a !== this.shown) {
      this.canvas.style.opacity = a.toFixed(3);
      this.canvas.style.transform = `scale(${(1 + smooth(d) * 0.08).toFixed(4)})`;
      this.shown = a;
    }
    if (a <= 0.001) return;
    this.night.paintTo(this.still ? 0 : t * 1000, this.ctx);
    if (!this.still) this.dragon.paint(this.ctx, t, this.cols, this.rows);
  }
}

function smooth(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

/** The hero's pixel size: the intro's rule, so everything drawn on a grid shares one cell. */
export function cellFor(w: number, h: number): number {
  return Math.max(2, Math.min(Math.round((h * 0.58) / 165), Math.floor(w / 152), 7));
}
