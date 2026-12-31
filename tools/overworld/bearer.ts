import { Grid, type Ink } from './grid.ts';

/**
 * The lantern-bearer from the gate, at the size he walks the road: the same
 * moss-grey hood and cape, pale mask, iron halo and lantern staff. Painted
 * from a pose rather than drawn frame by frame, so the walk is eight evenly
 * spaced moments of one stride and loops without a hitch.
 */

export const BW = 36;
export const BH = 44;
/** Between his feet: the point that touches the ground. */
export const BEARER_FOOT: [number, number] = [16, 41];

export type Facing = 'side' | 'down' | 'up';

export interface Pose {
  /** Place in the stride, 0..1; null when standing. */
  walk: number | null;
  /** Place in the breath, 0..1. */
  breath: number;
  /** -1 rising, 1 falling, 0 on the ground. */
  air: number;
}

const CXB = 16;
const FLOOR = 41;

export function paintBearer(face: Facing, p: Pose): Grid {
  const g = new Grid(BW, BH);
  const stride = p.walk === null ? 0 : p.walk * Math.PI * 2;
  const walking = p.walk !== null;
  // Up at mid-stance, down as the feet land: twice a stride.
  const bob = walking ? Math.round(Math.abs(Math.sin(stride)) * 1.6) : p.breath > 0.5 ? 0 : 1;
  const y0 = (walking ? 1 : 0) - bob;
  const sway = walking ? Math.sin(stride - 0.9) : Math.sin(p.breath * Math.PI * 2) * 0.35;

  legs(g, face, p, stride, walking);
  if (face === 'side') {
    halo(g, CXB - 1, 11 + y0);
    cape(g, y0, sway, p.air, walking);
    body(g, y0, 'side');
    staff(g, 26, y0, sway, walking ? Math.round(Math.cos(stride)) : 0);
    arm(g, y0);
    hood(g, y0, 'side');
  } else if (face === 'down') {
    halo(g, CXB, 11 + y0);
    staff(g, 27, y0, sway, 0);
    cape(g, y0, sway * 0.6, p.air, false);
    body(g, y0, 'down');
    g.rect(23, 25 + y0, 4, 2, 'w4');
    g.px(26, 25 + y0, 'w5');
    hood(g, y0, 'down');
  } else {
    staff(g, 7, y0, sway, 0, true);
    body(g, y0, 'up');
    backCape(g, y0, sway, p.air);
    hood(g, y0, 'up');
    halo(g, CXB, 11 + y0);
  }
  g.outline();
  return g;
}

function legs(g: Grid, face: Facing, p: Pose, stride: number, walking: boolean): void {
  const foot = (x: number, lift: number, far: boolean, toe: number) => {
    const y = FLOOR - Math.round(lift);
    g.rect(x - 1, 33, 3, y - 33, far ? 'w1' : 'w2');
    if (!far) g.rect(x - 1, 33, 1, y - 33, 'w3');
    g.rect(x - 1, y - 1, 3 + toe, 2, far ? 'w1' : 'w3');
    if (!far) g.px(x - 1, y - 1, 'w4');
  };
  if (p.air !== 0) {
    foot(CXB - 3, p.air < 0 ? 1 : 3, true, 1);
    foot(CXB + 2, p.air < 0 ? 4 : 1, false, 1);
    return;
  }
  if (face === 'side') {
    const reach = walking ? 5 : 2;
    const a = Math.cos(stride) * reach;
    // A foot is lifted while it swings forward, planted while it travels back.
    const la = walking ? Math.max(0, -Math.sin(stride)) * 3.4 : 0;
    const lb = walking ? Math.max(0, Math.sin(stride)) * 3.4 : 0;
    foot(Math.round(CXB - a), lb, true, 1);
    foot(Math.round(CXB + a), la, false, 1);
  } else {
    const la = walking ? Math.max(0, Math.sin(stride)) * 3 : 0;
    const lb = walking ? Math.max(0, -Math.sin(stride)) * 3 : 0;
    foot(CXB - 3, la, face === 'up', 0);
    foot(CXB + 3, lb, face === 'up', 0);
  }
}

/** The iron ring behind his head. */
function halo(g: Grid, x: number, y: number): void {
  for (let a = 0; a < 48; a++) {
    const t = (a / 48) * Math.PI * 2;
    g.px(x + Math.cos(t) * 8.4, y + Math.sin(t) * 8.4, t > Math.PI && t < Math.PI * 1.75 ? 'w5' : 'w4');
  }
  g.rect(x, y - 11, 1, 3, 'n6');
}

function cape(g: Grid, y0: number, sway: number, air: number, trail: boolean): void {
  const top = 19 + y0;
  const len = 17 - (air < 0 ? 0 : air * 3);
  for (let j = 0; j < len; j++) {
    const t = j / 16;
    const back = 6 + t * (trail ? 6.5 : 3) + sway * t * 2.2 + (air > 0 ? t * 3 : 0);
    const front = 5 + t * 2;
    const x1 = Math.round(CXB + front);
    const x0 = Math.round(CXB - back);
    for (let x = x0; x <= x1; x++) {
      // Torn hem.
      if (j > len - 4 && (x * 7 + 3) % 5 < j - (len - 4)) continue;
      const u = (x - x0) / Math.max(1, x1 - x0);
      const fold = Math.sin(u * 13 + sway) > 0.55;
      const c: Ink = fold ? 'g1' : u < 0.22 ? 'n4' : u < 0.55 ? 'g2' : 'n3';
      g.px(x, top + j, c);
    }
  }
}

function backCape(g: Grid, y0: number, sway: number, air: number): void {
  const top = 19 + y0;
  const len = 18 - Math.max(0, air) * 3;
  for (let j = 0; j < len; j++) {
    const t = j / 17;
    const half = 6 + t * 3.4;
    const off = sway * t * 1.4;
    for (let i = -Math.round(half); i <= Math.round(half); i++) {
      if (j > len - 4 && (i * 7 + 38) % 5 < j - (len - 4)) continue;
      const u = i / half;
      const fold = Math.sin(u * 7 + 1 + sway * 0.6) > 0.62;
      g.px(CXB + off + i, top + j, fold ? 'g1' : u < -0.45 ? 'n5' : u < 0.35 ? 'n4' : 'n3');
    }
  }
}

function body(g: Grid, y0: number, face: Facing): void {
  if (face === 'up') return;
  const x = face === 'side' ? CXB - 1 : CXB - 4;
  const w = face === 'side' ? 7 : 9;
  for (let j = 0; j < 14; j++) {
    const flare = Math.round(j / 9);
    for (let i = -flare; i < w + flare; i++) g.px(x + i, 20 + y0 + j, i < 2 ? 'w4' : i > w - 3 ? 'w2' : 'w3');
  }
  g.rect(x, 28 + y0, w, 2, 'w1');
  g.rect(x + Math.floor(w / 2) - 1, 28 + y0, 3, 2, 'n7');
  g.rect(x + w - 1, 30 + y0, 3, 3, 'w5');
  g.rect(x + w - 1, 32 + y0, 3, 1, 'w3');
  // Shoulders of the cape over the chest.
  for (let i = 0; i < w + 6; i++) {
    g.px(x - 3 + i, 19 + y0, 'n4');
    g.px(x - 3 + i, 20 + y0, i % 4 === 1 ? 'n3' : 'n4');
    if (i % 3 !== 0) g.px(x - 3 + i, 21 + y0, 'n3');
  }
}

function arm(g: Grid, y0: number): void {
  g.rect(19, 23 + y0, 5, 3, 'n4');
  g.rect(19, 25 + y0, 5, 1, 'n3');
  g.rect(23, 23 + y0, 3, 3, 'n6');
  g.rect(25, 23 + y0, 2, 3, 'w5');
}

function hood(g: Grid, y0: number, face: Facing): void {
  const cx = face === 'side' ? CXB : CXB;
  const cy = 13 + y0;
  g.ellipse(cx, cy, 6.6, 7, (u, v) => {
    const l = 0.55 - u * 0.4 - v * 0.55;
    return l > 0.85 ? 'n6' : l > 0.55 ? 'n5' : l > 0.25 ? 'n4' : 'n3';
  });
  // The point of the hood, folded back.
  if (face === 'side') {
    g.rect(cx - 8, cy - 3, 3, 3, 'n4');
    g.rect(cx - 9, cy - 1, 2, 2, 'n3');
  }
  if (face === 'up') {
    g.rect(cx, cy - 6, 1, 12, 'n3');
    g.rect(cx - 3, cy + 4, 7, 1, 'n3');
    return;
  }
  const mx = face === 'side' ? cx + 3 : cx;
  g.ellipse(mx, cy + 1, face === 'side' ? 3.8 : 4.4, 5.2, 'k');
  g.ellipse(mx + (face === 'side' ? 0.6 : 0), cy + 1, face === 'side' ? 2.7 : 3.2, 4.2, (u) => (u > 0.45 ? 'n6' : 'n7'));
  // Eye slits and the bars of the mask.
  if (face === 'side') {
    g.rect(mx, cy, 2, 1, 'k');
    g.rect(mx + 3, cy, 1, 1, 'k');
    g.rect(mx + 1, cy + 3, 1, 2, 'n4');
    g.rect(mx + 3, cy + 3, 1, 2, 'n4');
  } else {
    g.rect(mx - 2, cy, 2, 1, 'k');
    g.rect(mx + 1, cy, 2, 1, 'k');
    for (const i of [-1, 1]) g.rect(mx + i, cy + 3, 1, 2, 'n4');
  }
}

/** `left` hangs the lantern on the far side, for when his back is turned. */
function staff(g: Grid, x: number, y0: number, sway: number, plant: number, left = false): void {
  const y = y0 + (plant > 0 ? 1 : 0);
  const d = left ? -1 : 1;
  g.rect(x, 5 + y, 1, 35 - y, 'w5');
  g.rect(x + 1, 13 + y, 1, 27 - y, 'w3');
  g.rect(x + 1, 5 + y, 1, 8, 'w5');
  // The hook, and the lantern swinging from it.
  g.rect(left ? x - 3 : x + 1, 4 + y, 4, 1, 'w5');
  const lx = (left ? x - 5 : x + 3) + Math.round(sway * 0.9 * d);
  g.px(left ? x - 3 : x + 4, 5 + y, 'n6');
  g.rect(lx, 6 + y, 4, 1, 'n6');
  g.rect(lx - 1, 7 + y, 6, 6, 'n4');
  g.rect(lx, 8 + y, 4, 4, 'y2');
  g.rect(lx + 1, 8 + y, 2, 3, 'y3');
  g.px(lx + 1, 9 + y, 'y4');
  g.px(lx + 2, 9 + y, 'y4');
  g.rect(lx, 13 + y, 4, 1, 'n3');
}

/** The lantern's flame in a frame's cell, so the site can hang light on it. */
export const LANTERN: Record<Facing, [number, number]> = { side: [31, 10], down: [32, 10], up: [4, 10] };

export function bearerFrames(): { frames: Grid[]; tags: Array<{ name: string; from: number; to: number; ms: number }> } {
  const frames: Grid[] = [];
  const tags: Array<{ name: string; from: number; to: number; ms: number }> = [];
  const add = (name: string, ms: number, list: Grid[]) => {
    tags.push({ name, from: frames.length, to: frames.length + list.length - 1, ms });
    frames.push(...list);
  };
  for (const face of ['side', 'down', 'up'] as const) {
    add(`${face}-walk`, 90, Array.from({ length: 8 }, (_, i) => paintBearer(face, { walk: i / 8, breath: 0, air: 0 })));
    add(`${face}-idle`, 260, Array.from({ length: 4 }, (_, i) => paintBearer(face, { walk: null, breath: i / 4, air: 0 })));
    add(`${face}-air`, 100, [-1, 1].map((air) => paintBearer(face, { walk: null, breath: 0, air })));
  }
  return { frames, tags };
}
