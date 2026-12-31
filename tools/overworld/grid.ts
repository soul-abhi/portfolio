/** Shared drawing surface for the overworld art: an indexed grid and a few pixel primitives. */

/** One palette for the whole overworld, so every place sits under the same night. */
export const PALETTE = {
  k: '#070a14',
  n1: '#101828',
  n2: '#1b263d',
  n3: '#2b3a5a',
  n4: '#455a82',
  n5: '#7087ad',
  n6: '#a9bdd8',
  n7: '#e6eefa',
  g1: '#10282b',
  g2: '#1b4340',
  g3: '#2f6a58',
  g4: '#5a9a6e',
  g5: '#a3cf8a',
  w1: '#24151f',
  w2: '#45272c',
  w3: '#6f4138',
  w4: '#a06a48',
  w5: '#d09a63',
  r1: '#4a0f22',
  r2: '#8e1530',
  r3: '#d71935',
  r4: '#ff5668',
  y1: '#b4491f',
  y2: '#f08a2c',
  y3: '#ffc45a',
  y4: '#fff0b8',
  p1: '#3a2a5e',
  p2: '#6b4b9a',
  p3: '#b08ae0',
  c1: '#155a6e',
  c2: '#2fa3a8',
  c3: '#93ecd9',
} as const;

export type Ink = keyof typeof PALETTE;
const NAMES = Object.keys(PALETTE) as Ink[];
/** Index 0 is transparent, so inks start at 1. */
export const INK_HEX: string[] = NAMES.map((n) => PALETTE[n]);
const INDEX = new Map<Ink, number>(NAMES.map((n, i) => [n, i + 1]));

export class Grid {
  readonly w: number;
  readonly h: number;
  readonly d: Uint8Array;
  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.d = new Uint8Array(w * h);
  }

  px(x: number, y: number, c: Ink | null): void {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.d[y * this.w + x] = c === null ? 0 : INDEX.get(c)!;
  }

  at(x: number, y: number): Ink | null {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    const v = this.d[y * this.w + x]!;
    return v ? NAMES[v - 1]! : null;
  }

  rect(x: number, y: number, w: number, h: number, c: Ink | null): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c);
  }

  /** Fills an ellipse; `ink` may vary by position, with u, v in -1..1. */
  ellipse(cx: number, cy: number, rx: number, ry: number, ink: Ink | ((u: number, v: number, x: number, y: number) => Ink | null)): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const u = (x - cx) / (rx + 0.35);
        const v = (y - cy) / (ry + 0.35);
        if (u * u + v * v > 1) continue;
        const c = typeof ink === 'string' ? ink : ink(u, v, x, y);
        if (c) this.px(x, y, c);
      }
  }

  line(x0: number, y0: number, x1: number, y1: number, c: Ink): void {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) this.px(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c);
  }

  /** Copies `src` over this grid, transparent cells left alone. */
  stamp(src: Grid, dx = 0, dy = 0): void {
    for (let y = 0; y < src.h; y++)
      for (let x = 0; x < src.w; x++) {
        const v = src.d[y * src.w + x]!;
        const tx = x + dx;
        const ty = y + dy;
        if (v && tx >= 0 && ty >= 0 && tx < this.w && ty < this.h) this.d[ty * this.w + tx] = v;
      }
  }

  /** One dark pixel round everything drawn, so shapes hold against the sky. */
  outline(c: Ink = 'k'): void {
    const was = this.d.slice();
    const on = (x: number, y: number) => x >= 0 && y >= 0 && x < this.w && y < this.h && was[y * this.w + x] !== 0;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++)
        if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) this.px(x, y, c);
  }
}

/** Ordered dither: true for a share `t` of the cells, in a stable pattern. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function dither(x: number, y: number, t: number): boolean {
  return t > (BAYER[(((y % 4) + 4) % 4) * 4 + (((x % 4) + 4) % 4)]! + 0.5) / 16;
}

/** A seeded generator, so a rebuild draws the same pixels. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}
