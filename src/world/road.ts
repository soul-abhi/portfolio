import type { WorldNode } from './types';

/**
 * The road through the surface: one closed, smooth curve through every place
 * on the route and the bends between them (`via` in content.ts).
 *
 * It is measured by distance travelled, `s`, in the surface's design px, so a
 * walker moves at an even pace however tight the bend. The curve is a
 * centripetal Catmull-Rom spline, which passes through its points without the
 * loops and overshoot the uniform kind makes when they are unevenly spaced.
 */

export interface Spot {
  x: number;
  y: number;
  /** Unit direction of travel, for increasing `s`. */
  tx: number;
  ty: number;
}

type P = readonly [number, number];
/** Samples per span between two points. */
const STEPS = 28;

export class Road {
  readonly length: number;
  private xs: number[] = [];
  private ys: number[] = [];
  private at: number[] = [];
  private stops = new Map<string, number>();

  constructor(places: WorldNode[]) {
    const pts: P[] = [];
    const stopAt: Array<[string, number]> = [];
    for (const p of places) {
      stopAt.push([p.id, pts.length]);
      pts.push(p.spec.at ?? [0, 0], ...(p.spec.via ?? []));
    }
    const n = pts.length;
    const p = (i: number) => pts[((i % n) + n) % n]!;
    let s = 0;
    for (let i = 0; i < n; i++) {
      const stop = stopAt.find(([, k]) => k === i);
      if (stop) this.stops.set(stop[0], s);
      for (let k = 0; k < STEPS; k++) {
        const [x, y] = spline(p(i - 1), p(i), p(i + 1), p(i + 2), k / STEPS);
        const [nx, ny] = spline(p(i - 1), p(i), p(i + 1), p(i + 2), (k + 1) / STEPS);
        this.xs.push(x);
        this.ys.push(y);
        this.at.push(s);
        s += Math.hypot(nx - x, ny - y);
      }
    }
    this.length = s;
  }

  /** Where a place stands along the road. */
  stop(id: string): number {
    return this.stops.get(id) ?? 0;
  }

  wrap(s: number): number {
    return ((s % this.length) + this.length) % this.length;
  }

  /** The short way round from `a` to `b`, signed. */
  between(a: number, b: number): number {
    const d = this.wrap(b - a);
    return d > this.length / 2 ? d - this.length : d;
  }

  spot(s: number): Spot {
    const w = this.wrap(s);
    let lo = 0;
    let hi = this.at.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.at[mid]! <= w) lo = mid;
      else hi = mid - 1;
    }
    const n = this.at.length;
    const j = (lo + 1) % n;
    const span = (j === 0 ? this.length : this.at[j]!) - this.at[lo]!;
    const u = span > 0 ? (w - this.at[lo]!) / span : 0;
    const x0 = this.xs[lo]!;
    const y0 = this.ys[lo]!;
    const dx = this.xs[j]! - x0;
    const dy = this.ys[j]! - y0;
    const d = Math.hypot(dx, dy) || 1;
    return { x: x0 + dx * u, y: y0 + dy * u, tx: dx / d, ty: dy / d };
  }

  /** The point of the road closest to (x, y), and how far off it is. */
  nearest(x: number, y: number): { s: number; d: number } {
    let best = Infinity;
    let s = 0;
    for (let i = 0; i < this.at.length; i++) {
      const d = (this.xs[i]! - x) ** 2 + (this.ys[i]! - y) ** 2;
      if (d < best) {
        best = d;
        s = this.at[i]!;
      }
    }
    return { s, d: Math.sqrt(best) };
  }
}

function spline(p0: P, p1: P, p2: P, p3: P, u: number): [number, number] {
  const knot = (a: P, b: P) => Math.max(1e-3, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
  const t1 = knot(p0, p1);
  const t2 = t1 + knot(p1, p2);
  const t3 = t2 + knot(p2, p3);
  const t = t1 + (t2 - t1) * u;
  const axis = (i: 0 | 1) => {
    const mix = (a: number, b: number, ta: number, tb: number) => (a * (tb - t) + b * (t - ta)) / (tb - ta);
    const a1 = mix(p0[i], p1[i], 0, t1);
    const a2 = mix(p1[i], p2[i], t1, t2);
    const a3 = mix(p2[i], p3[i], t2, t3);
    const b1 = mix(a1, a2, 0, t2);
    const b2 = mix(a2, a3, t1, t3);
    return mix(b1, b2, t1, t2);
  };
  return [axis(0), axis(1)];
}
