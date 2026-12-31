import { Grid, dither, rng, type Ink } from './grid.ts';

/**
 * The eight places on the road, each a floating island with one landmark. A
 * place is two frames: the island by night, and what lights up once the
 * lantern-bearer has been there (windows, lamp, embers), drawn on its own so
 * the site can fade it in.
 */

export const PLACE = 96;
/** The point of a place that sits on its spot in the world: the worn path across the lawn. */
export const FOOT: [number, number] = [48, 65];

const CX = 48;
/** Centre of the grass. */
const GY = 61;
const RX = 41;
const RY = 9;
/** Where landmarks stand. */
const BASE = GY - 1;

type Painter = (g: Grid, lit: Grid) => void;

/** id of the node in src/world/content.ts, and the landmark that stands for it. */
export const PLACES: Array<{ id: string; draw: Painter }> = [
  { id: 'about', draw: cottage },
  { id: 'neopass', draw: stormGate },
  { id: 'denox', draw: smelter },
  { id: 'gitrixhunt', draw: lookout },
  { id: 'skillwallet', draw: hiveTree },
  { id: 'voidctf', draw: temple },
  { id: 'owlsec', draw: portal },
  { id: 'contact', draw: lighthouse },
];

export function paintPlaces(): Grid[] {
  return PLACES.flatMap(({ draw }, i) => {
    const land = new Grid(PLACE, PLACE);
    island(land, 101 + i * 37);
    const mark = new Grid(PLACE, PLACE);
    const lit = new Grid(PLACE, PLACE);
    draw(mark, lit);
    mark.outline();
    land.stamp(mark);
    lamp(land, lit);
    tufts(land, 977 + i * 13);
    return [land, lit];
  });
}

// ---- ground ----

function island(g: Grid, seed: number): void {
  const r = rng(seed);
  const wob = Array.from({ length: 5 }, () => r() * Math.PI * 2);
  const depthAt = (x: number) => {
    const u = Math.abs(x - CX + 3 * Math.sin(wob[0]!)) / RX;
    if (u >= 1) return 0;
    const body = 21 * (1 - u ** 1.7);
    const chunks = 2.6 * Math.sin(x * 0.42 + wob[1]!) + 1.8 * Math.sin(x * 0.9 + wob[2]!);
    return Math.max(1.5, body + chunks * (1 - u));
  };
  const rimAt = (x: number) => {
    const u = (x - CX) / (RX + 0.4);
    return Math.abs(u) > 1 ? -1 : GY + RY * Math.sqrt(1 - u * u);
  };

  // Rock below, cut into facets: each cell takes the tone of its nearest seed.
  const rock = new Grid(g.w, g.h);
  const facets = Array.from({ length: 46 }, () => ({
    x: CX - RX + r() * RX * 2,
    y: GY + r() * 36,
    t: r(),
  }));
  for (let x = CX - RX; x <= CX + RX; x++) {
    const top = rimAt(x);
    if (top < 0) continue;
    const deep = depthAt(x);
    for (let y = Math.floor(top) - 2; y <= top + deep; y++) {
      let best = Infinity;
      let second = Infinity;
      let f = facets[0]!;
      for (const p of facets) {
        const d = (p.x - x) ** 2 + ((p.y - y) * 0.8) ** 2;
        if (d < best) {
          second = best;
          best = d;
          f = p;
        } else if (d < second) second = d;
      }
      // Moon from the upper left: facets on the left and near the top catch it.
      const side = (x - CX) / RX;
      const light = 0.62 - side * 0.34 - ((y - top) / 26) * 0.5 + (f.t - 0.5) * 0.5;
      const crease = Math.sqrt(second) - Math.sqrt(best) < 0.9;
      const c: Ink = crease ? (light > 0.45 ? 'n2' : 'n1') : light > 0.72 ? 'n5' : light > 0.45 ? 'n4' : light > 0.18 ? 'n3' : 'n2';
      rock.px(x, y, c);
    }
  }
  // Roots and loose stones hanging under it.
  for (let i = 0; i < 5; i++) {
    const x = Math.round(CX - 26 + r() * 52);
    const y0 = rimAt(x) + depthAt(x);
    for (let j = 0; j < 2 + r() * 4; j++) rock.px(x + (j > 2 ? 1 : 0), y0 + j, 'w2');
  }
  for (let i = 0; i < 4; i++) {
    const x = CX - 30 + r() * 60;
    const y = Math.min(91, rimAt(x) + depthAt(x) + 3 + r() * 4);
    rock.ellipse(x, y, 1 + r(), 0.6, 'n3');
    rock.px(x - 1, y - 0.6, 'n4');
  }
  rock.outline();
  g.stamp(rock);

  // Soil lip, then grass with a ragged fringe hanging over it.
  for (let x = CX - RX; x <= CX + RX; x++) {
    const y = Math.floor(rimAt(x));
    g.px(x, y + 1, 'w3');
    g.px(x, y + 2, r() < 0.5 ? 'w2' : 'w3');
    if (r() < 0.5) g.px(x, y + 3, 'w2');
  }
  g.ellipse(CX, GY, RX, RY, (u, v, x, y) => {
    const edge = u * u + v * v;
    if (edge > 0.86 && v < 0) return 'g4';
    const light = 0.62 - u * 0.4 - v * 0.42;
    if (light > 0.78) return dither(x, y, (light - 0.78) * 2.2) ? 'g4' : 'g3';
    if (light > 0.4) return dither(x, y, (light - 0.4) * 2.6) ? 'g3' : 'g2';
    return dither(x, y, 0.25 + light) ? 'g2' : 'g1';
  });
  for (let x = CX - RX + 1; x < CX + RX; x++) {
    const y = Math.floor(rimAt(x));
    const hang = r() < 0.32 ? 2 : r() < 0.7 ? 1 : 0;
    for (let j = 0; j <= hang; j++) g.px(x, y + j, j === hang ? 'g2' : 'g3');
    if (x < CX && r() < 0.5) g.px(x, y, 'g4');
  }

  // The road, worn across the lawn from edge to edge.
  for (let x = CX - RX; x <= CX + RX; x++) {
    const u = (x - CX) / RX;
    const mid = FOOT[1] - 0.6 + Math.sin(x * 0.12 + wob[3]!) * 0.7 - Math.abs(u) ** 6 * 3;
    for (let j = -2; j <= 2; j++) {
      const y = Math.round(mid + j);
      if (!g.at(x, y)?.startsWith('g')) continue;
      if (Math.abs(j) === 2 && r() < 0.55) continue;
      g.px(x, y, j < 0 ? (r() < 0.3 ? 'w5' : 'w4') : j === 0 ? 'w4' : r() < 0.35 ? 'w2' : 'w3');
    }
  }
}

/** Grass blades, flowers and a bush or two along the front, over the landmark's foot. */
function tufts(g: Grid, seed: number): void {
  const r = rng(seed);
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    const x = Math.round(CX + Math.cos(a) * RX * 0.9 * Math.sqrt(r()));
    const y = Math.round(GY + Math.sin(a) * RY * 0.8);
    if (!g.at(x, y)?.startsWith('g')) continue;
    if (r() < 0.62) {
      g.px(x, y, 'g4');
      g.px(x, y - 1, 'g5');
      g.px(x + 1, y, 'g4');
    } else {
      g.px(x, y, 'g4');
      g.px(x, y - 1, r() < 0.5 ? 'n7' : r() < 0.5 ? 'r4' : 'p3');
    }
  }
  for (const [x, y, s] of [[13, 60, 4], [83, 59, 3.4]] as const) bush(g, x + r() * 2, y, s);
}

function bush(g: Grid, x: number, y: number, s: number): void {
  const b = new Grid(g.w, g.h);
  b.ellipse(x, y, s, s * 0.75, (u, v, px, py) => {
    const l = 0.5 - u * 0.4 - v * 0.55;
    return l > 0.72 ? 'g4' : dither(px, py, l) ? 'g3' : 'g2';
  });
  b.outline();
  g.stamp(b);
}

/** The lamp every place has. The bearer lights it: see `lit`. */
function lamp(g: Grid, lit: Grid): void {
  const x = 76;
  const y = GY + 1;
  const l = new Grid(g.w, g.h);
  l.rect(x, y - 13, 1, 13, 'w4');
  l.rect(x + 1, y - 13, 1, 13, 'w2');
  l.rect(x - 1, y, 4, 1, 'n3');
  l.rect(x - 1, y - 19, 4, 1, 'n5');
  l.rect(x, y - 20, 2, 1, 'n6');
  l.rect(x - 1, y - 18, 4, 4, 'n2');
  l.rect(x - 1, y - 14, 4, 1, 'n4');
  l.outline();
  g.stamp(l);
  lit.rect(x - 1, y - 18, 4, 4, 'y2');
  lit.rect(x, y - 17, 2, 3, 'y3');
  lit.rect(x, y - 16, 1, 2, 'y4');
}

// ---- materials ----

/** Coursed stone, lit from the left. */
function masonry(g: Grid, x: number, y: number, w: number, h: number, tones: [Ink, Ink, Ink, Ink], seed = 7): void {
  const r = rng(seed + x * 31 + y);
  const [hi, mid, lo, seam] = tones;
  for (let j = 0; j < h; j++) {
    const row = Math.floor(j / 3);
    for (let i = 0; i < w; i++) {
      const joint = (i + (row % 2) * 3) % 6 === 0;
      const u = i / Math.max(1, w - 1);
      const c = j % 3 === 2 || joint ? seam : u < 0.22 ? hi : u > 0.72 ? lo : r() < 0.12 ? hi : mid;
      g.px(x + i, y + j, c);
    }
  }
}

/** A pitched roof of shingles: `half` cells at the eaves, narrowing to the ridge. */
function gable(g: Grid, cx: number, top: number, h: number, half: number, ridge: number, tones: [Ink, Ink, Ink]): void {
  for (let j = 0; j < h; j++) {
    const t = j / (h - 1);
    const hw = Math.round(ridge + (half - ridge) * t);
    for (let i = -hw; i <= hw; i++) {
      const row = j % 3;
      const scale = (i + Math.floor(j / 3) * 2 + 60) % 4;
      const c = row === 2 ? tones[2] : scale === 0 ? tones[2] : i < -hw * 0.2 ? tones[0] : tones[1];
      g.px(cx + i, top + j, c);
    }
  }
}

function windowAt(g: Grid, lit: Grid, x: number, y: number, w: number, h: number, frame: Ink = 'w2'): void {
  g.rect(x - 1, y - 1, w + 2, h + 2, frame);
  g.rect(x, y, w, h, 'n1');
  g.px(x, y, 'n4');
  lit.rect(x, y, w, h, 'y3');
  lit.rect(x, y + h - 1, w, 1, 'y2');
  lit.px(x + Math.floor(w / 2) - 1, y + 1, 'y4');
  if (w >= 4) for (let j = 0; j < h; j++) lit.px(x + Math.floor(w / 2), y + j, 'y1');
}

function pine(g: Grid, x: number, base: number, h: number): void {
  const t = new Grid(g.w, g.h);
  t.rect(x, base - 3, 2, 3, 'w3');
  for (let j = 0; j < h; j++) {
    const tier = (j % 5) / 5;
    const half = Math.round((j / h) * h * 0.3 * (0.55 + 0.6 * tier));
    for (let i = -half; i <= half; i++) t.px(x + i, base - 3 - h + j, i < -half * 0.3 ? 'g3' : j % 5 === 4 ? 'g1' : 'g2');
    if (j % 5 === 3) t.px(x - half, base - 3 - h + j, 'g4');
  }
  t.outline();
  g.stamp(t);
}

// ---- the landmarks ----

/** Who: his own house, with the kettle on. */
function cottage(g: Grid, lit: Grid): void {
  pine(g, 20, BASE - 1, 26);
  // Chimney behind the ridge.
  masonry(g, 57, 20, 7, 16, ['n6', 'n5', 'n4', 'n3']);
  g.rect(56, 19, 9, 2, 'n5');
  // Walls: plaster between timbers.
  g.rect(31, 42, 34, 18, 'w5');
  for (let y = 42; y < 60; y++) for (let x = 31; x < 65; x++) if (x > 52 || y > 56) g.px(x, y, dither(x, y, 0.5) ? 'w4' : 'w5');
  for (const x of [31, 42, 53, 64]) g.rect(x, 42, 1, 18, 'w2');
  g.rect(31, 50, 11, 1, 'w3');
  g.rect(31, 57, 34, 3, 'n4');
  for (let x = 31; x < 65; x += 4) g.rect(x, 57, 1, 3, 'n3');
  gable(g, 48, 25, 18, 23, 10, ['r3', 'r2', 'r1']);
  g.rect(37, 24, 23, 1, 'w4');
  g.rect(25, 43, 47, 1, 'w2');
  // A dormer in the roof.
  g.rect(35, 32, 9, 8, 'w4');
  gable(g, 39, 28, 5, 6, 0, ['r4', 'r3', 'r1']);
  windowAt(g, lit, 37, 34, 4, 4);
  // Door and window.
  g.rect(45, 47, 7, 13, 'w2');
  g.rect(46, 48, 5, 12, 'w3');
  g.rect(48, 48, 1, 12, 'w2');
  g.px(50, 54, 'y3');
  windowAt(g, lit, 56, 48, 6, 5);
  windowAt(g, lit, 34, 48, 5, 4);
  // A barrel by the wall.
  g.rect(67, 53, 6, 7, 'w4');
  g.rect(71, 53, 2, 7, 'w3');
  g.rect(67, 55, 6, 1, 'n4');
  g.rect(67, 58, 6, 1, 'n4');
}

/** ENTROPY_CHAOS: the gate that decides whether the storm is let through. */
function stormGate(g: Grid, lit: Grid): void {
  const stone: [Ink, Ink, Ink, Ink] = ['n6', 'n5', 'n4', 'n3'];
  for (const [x, top] of [[25, 24], [57, 18]] as const) {
    masonry(g, x, top + 5, 14, 60 - top - 5, stone, x);
    g.rect(x - 1, top + 3, 16, 3, 'n5');
    g.rect(x + 10, top + 3, 5, 3, 'n4');
    for (let i = 0; i < 4; i++) g.rect(x - 1 + i * 4, top, 3, 3, i < 3 ? 'n5' : 'n4');
    // Arrow slits.
    for (const y of [top + 11, top + 22]) {
      g.rect(x + 6, y, 2, 5, 'n1');
      lit.rect(x + 6, y, 2, 5, 'r4');
      lit.px(x + 6, y + 1, 'y4');
    }
  }
  // The span and its portcullis.
  masonry(g, 39, 34, 18, 9, stone, 5);
  g.rect(38, 32, 20, 2, 'n6');
  g.rect(39, 43, 18, 17, 'n1');
  g.ellipse(48, 47, 9, 5, 'n1');
  for (let x = 41; x < 57; x += 3) g.rect(x, 43, 1, 13, 'n4');
  for (let y = 45; y < 56; y += 4) g.rect(40, y, 16, 1, 'n4');
  for (let x = 41; x < 57; x += 3) g.px(x, 56, 'n6');
  // The core it guards, hung over the span on two arms.
  g.line(39, 30, 43, 24, 'n4');
  g.line(57, 30, 53, 24, 'n4');
  for (let j = -9; j <= 9; j++) {
    const hw = Math.round(5 * (1 - Math.abs(j) / 9.5));
    for (let i = -hw; i <= hw; i++) g.px(48 + i, 21 + j, i < -hw * 0.3 ? 'r4' : i > hw * 0.4 ? 'r1' : j < 0 ? 'r3' : 'r2');
  }
  for (let j = -8; j <= 8; j++) {
    const hw = Math.round(3.4 * (1 - Math.abs(j) / 9));
    for (let i = -hw; i <= hw; i++) lit.px(48 + i, 21 + j, Math.abs(i) < 1 ? 'y4' : 'r4');
  }
  // Cracks, and the pieces that have already come away.
  for (const [x, y] of [[33, 40], [34, 41], [33, 42], [34, 43], [35, 44], [35, 45], [63, 36], [62, 37], [62, 38], [63, 39], [64, 40]] as const) g.px(x, y, 'n1');
  for (const [x, y, w, h] of [[20, 18, 4, 3], [16, 27, 3, 2], [74, 13, 4, 3], [77, 24, 2, 2], [22, 9, 2, 2]] as const) {
    g.rect(x, y, w, h, 'n5');
    g.rect(x, y + h - 1, w, 1, 'n3');
  }
  // Lightning rod on the tall tower.
  g.rect(63, 6, 1, 12, 'n6');
  g.rect(62, 5, 3, 1, 'y3');
}

/** DE-NOX: a smelter that melts old builds back into free space. */
function smelter(g: Grid, lit: Grid): void {
  // Stack.
  for (let y = 8; y < 46; y++) {
    const w = 8 + Math.floor((y - 8) / 9);
    const x0 = 61 - Math.floor(w / 2);
    for (let i = 0; i < w; i++) g.px(x0 + i, y, i < w * 0.3 ? 'w5' : i > w * 0.7 ? 'w2' : (y + i) % 4 === 0 ? 'w3' : 'w4');
    if (y % 4 === 0) g.rect(x0, y, w, 1, 'w3');
  }
  g.rect(55, 6, 12, 3, 'n4');
  g.rect(55, 6, 5, 1, 'n6');
  g.rect(55, 22, 12, 2, 'n4');
  // The furnace: a brick dome.
  g.ellipse(45, 48, 20, 19, (u, v, x, y) => {
    if (y > 59) return null;
    const row = Math.floor(y / 3);
    const joint = y % 3 === 0 || (x + (row % 2) * 3) % 6 === 0;
    const l = 0.55 - u * 0.5 - v * 0.35;
    if (joint) return l > 0.5 ? 'w3' : 'w2';
    return l > 0.85 ? 'w5' : l > 0.4 ? 'w4' : 'w3';
  });
  // Iron bands and rivets.
  for (const y of [38, 52])
    for (let x = 25; x <= 65; x++)
      if (g.at(x, y)) {
        g.px(x, y, 'n5');
        g.px(x, y + 1, 'n3');
        if (x % 5 === 0) g.px(x, y, 'n7');
      }
  // Its mouth.
  g.ellipse(43, 53, 9, 9, (_u, _v, _x, y) => (y > 59 ? null : 'n3'));
  g.ellipse(43, 54, 7, 7, (_u, _v, _x, y) => (y > 59 ? null : 'w1'));
  lit.ellipse(43, 54, 7, 7, (u, v, x, y) => {
    if (y > 59) return null;
    const heat = v + (1 - Math.abs(u)) * 0.7;
    return heat > 1.1 ? 'y4' : heat > 0.7 ? 'y3' : heat > 0.3 ? 'y2' : dither(x, y, 0.6) ? 'y1' : 'r1';
  });
  g.rect(39, 51, 1, 9, 'n4');
  g.rect(43, 50, 1, 10, 'n4');
  g.rect(47, 51, 1, 9, 'n4');
  // Pressure gauge.
  g.ellipse(43, 40, 3, 3, 'n6');
  g.ellipse(43, 40, 2, 2, 'n1');
  g.px(44, 39, 'r4');
  // A hopper of crates waiting to go in.
  for (const [x, y] of [[17, 53], [24, 53], [20, 46]] as const) {
    g.rect(x, y, 7, 7, 'w4');
    g.rect(x, y, 7, 1, 'w5');
    g.line(x, y + 6, x + 6, y, 'w3');
    g.rect(x + 6, y, 1, 7, 'w2');
    g.rect(x, y + 6, 7, 1, 'w2');
  }
}

/** GITRIXHUNT: a hunter's lookout above the trees. */
function lookout(g: Grid, lit: Grid): void {
  pine(g, 22, BASE, 30);
  pine(g, 71, BASE - 2, 24);
  pine(g, 14, BASE + 1, 18);
  // Legs and cross-bracing.
  g.line(36, 59, 40, 32, 'w4');
  g.line(37, 59, 41, 32, 'w3');
  g.line(61, 59, 57, 32, 'w3');
  g.line(60, 59, 56, 32, 'w2');
  g.line(38, 56, 58, 44, 'w3');
  g.line(59, 56, 39, 44, 'w3');
  g.line(40, 43, 57, 34, 'w2');
  g.line(57, 43, 41, 34, 'w2');
  g.rect(38, 44, 21, 1, 'w4');
  // Ladder.
  g.rect(46, 33, 1, 27, 'w5');
  g.rect(51, 33, 1, 27, 'w4');
  for (let y = 35; y < 60; y += 3) g.rect(46, y, 6, 1, 'w5');
  // Platform and cabin.
  g.rect(32, 31, 33, 2, 'w5');
  g.rect(32, 33, 33, 1, 'w2');
  g.rect(38, 19, 21, 12, 'w4');
  for (let y = 19; y < 31; y += 3) g.rect(38, y + 2, 21, 1, 'w3');
  g.rect(55, 19, 4, 12, 'w3');
  windowAt(g, lit, 42, 21, 13, 5);
  for (let x = 32; x < 65; x += 4) g.rect(x, 27, 1, 4, 'w4');
  g.rect(32, 27, 33, 1, 'w5');
  gable(g, 48, 7, 12, 16, 1, ['g4', 'g3', 'g1']);
  // The long glass, pointed at the horizon.
  g.line(60, 26, 69, 21, 'n5');
  g.line(60, 27, 69, 22, 'y2');
  g.rect(69, 20, 2, 3, 'n6');
  g.line(62, 27, 62, 30, 'n4');
  // Pennant.
  g.rect(48, 1, 1, 7, 'n6');
  for (let j = 0; j < 4; j++) g.rect(49, 1 + j, 8 - Math.abs(j - 1.5) * 2, 1, j < 2 ? 'r4' : 'r3');
}

/** BIXBEE: a blossoming tree whose hive hums with things said anonymously. */
function hiveTree(g: Grid, lit: Grid): void {
  // Trunk, roots flaring out.
  for (let y = 32; y < 60; y++) {
    const half = 3.4 + Math.max(0, y - 51) ** 1.5 * 0.35;
    const lean = Math.sin(y * 0.14) * 1.6;
    for (let i = -Math.round(half); i <= Math.round(half); i++)
      g.px(46 + lean + i, y, i < -half * 0.3 ? 'w4' : i > half * 0.4 ? 'w2' : (y * 3 + i * 5) % 11 === 0 ? 'w2' : 'w3');
  }
  g.line(47, 40, 62, 33, 'w3');
  g.line(47, 41, 62, 34, 'w2');
  // Canopy: overlapping puffs, each lit from the upper left.
  for (const [x, y, s] of [[60, 28, 13], [31, 29, 13], [46, 30, 13], [37, 17, 13], [56, 16, 13], [46, 12, 11]] as const) {
    g.ellipse(x, y, s, s * 0.78, (u, v, px, py) => {
      const l = 0.5 - u * 0.42 - v * 0.6;
      if (u * u + v * v > 0.9 && v > 0.1) return 'p1';
      if (l > 0.95) return dither(px, py, 0.65) ? 'n7' : 'p3';
      if (l > 0.55) return dither(px, py, (l - 0.4) * 1.4) ? 'p3' : 'p2';
      return dither(px, py, l + 0.1) ? 'p2' : 'p1';
    });
  }
  const r = rng(515);
  for (let i = 0; i < 46; i++) {
    const x = Math.round(20 + r() * 52);
    const y = Math.round(4 + r() * 34);
    const c = g.at(x, y);
    if (c === 'p2' || c === 'p3') {
      g.px(x, y, r() < 0.4 ? 'n7' : 'r4');
      if (r() < 0.4) g.px(x + 1, y, 'p3');
    }
  }
  // The hive, hung from the branch.
  g.rect(62, 35, 1, 3, 'w5');
  for (const [j, hw] of [[0, 2], [1, 4], [2, 5], [3, 6], [4, 6], [5, 6], [6, 6], [7, 5], [8, 5], [9, 4], [10, 2]] as const)
    for (let i = -hw; i <= hw; i++) g.px(62 + i, 38 + j, j % 3 === 2 ? 'y1' : i < -hw * 0.3 ? 'y3' : i > hw * 0.5 ? 'y1' : 'y2');
  g.ellipse(62, 44, 2, 1.6, 'w1');
  lit.ellipse(62, 44, 2, 1.6, 'y4');
  // Little lights strung in the branches.
  for (const [x, y] of [[27, 38], [34, 41], [40, 39], [54, 39], [30, 25], [49, 20], [60, 23], [40, 10]] as const) {
    g.px(x, y - 1, 'w3');
    g.px(x, y, 'n5');
    lit.rect(x - 1, y, 3, 1, 'y2');
    lit.rect(x, y - 1, 1, 3, 'y3');
    lit.px(x, y, 'y4');
  }
}

/** SHANTIKUNJ LMS: a temple library, one book open under the dome. */
function temple(g: Grid, lit: Grid): void {
  const s: [Ink, Ink, Ink] = ['n7', 'n6', 'n5'];
  // Plinth, three steps.
  for (const [x, y, w] of [[20, 57, 56], [23, 54, 50], [26, 51, 44]] as const) {
    g.rect(x, y, w, 3, s[1]);
    g.rect(x, y, w, 1, s[0]);
    g.rect(x, y + 2, w, 1, 'n4');
    g.rect(x + Math.round(w * 0.7), y + 1, Math.round(w * 0.3), 1, s[2]);
  }
  // Hall and pillars.
  g.rect(28, 36, 40, 15, 'n3');
  lit.rect(30, 38, 36, 13, 'y1');
  for (let y = 38; y < 51; y++) for (let x = 30; x < 66; x++) if (dither(x, y, 0.2 + (y - 38) / 16)) lit.px(x, y, 'y2');
  for (const x of [28, 35, 42, 51, 58, 65]) {
    g.rect(x, 37, 3, 14, s[1]);
    g.rect(x, 37, 1, 14, s[0]);
    g.rect(x + 2, 37, 1, 14, s[2]);
    g.rect(x - 1, 36, 5, 1, s[0]);
    g.rect(x - 1, 50, 5, 1, s[2]);
    lit.rect(x, 37, 3, 14, null);
  }
  // Entablature with a saffron band.
  g.rect(25, 32, 46, 4, s[1]);
  g.rect(25, 32, 46, 1, s[0]);
  g.rect(25, 34, 46, 1, 'y2');
  g.rect(25, 35, 46, 1, 'n4');
  // Side domes and the tall ribbed spire.
  for (const x of [31, 65]) {
    g.ellipse(x, 32, 5, 7, (u, _v, _x, y) => (y > 31 ? null : u < -0.3 ? s[0] : u > 0.4 ? s[2] : s[1]));
    g.rect(x, 22, 1, 3, 'y3');
  }
  for (let j = 0; j < 25; j++) {
    const t = j / 24;
    const hw = Math.round(2 + 9.5 * Math.sin((t * Math.PI) / 2) ** 0.85);
    for (let i = -hw; i <= hw; i++) {
      const rib = Math.abs(i) % 4 === 3;
      g.px(48 + i, 7 + j, j % 6 === 5 ? s[2] : rib ? 'n4' : i < -hw * 0.25 ? s[0] : i > hw * 0.45 ? s[2] : s[1]);
    }
  }
  g.rect(45, 5, 7, 2, 'y2');
  g.rect(46, 3, 5, 2, 'y3');
  g.rect(48, 0, 1, 3, 'y4');
  // Flag.
  for (let j = 0; j < 4; j++) g.rect(49, j, 7 - j * 2 + 1, 1, 'y2');
  // The open book on its stand.
  g.rect(47, 46, 3, 5, 'w3');
  for (let i = 0; i <= 5; i++) {
    const y = 41 + Math.round(i * 0.4);
    g.rect(48 - 5 + i - 1, y, 1, 4, 'n7');
    g.rect(48 + 6 - i, y, 1, 4, 'n6');
  }
  g.rect(48, 43, 1, 4, 'n4');
  lit.rect(41, 40, 15, 7, null);
  for (const [x, y] of [[43, 43], [44, 43], [45, 44], [51, 44], [52, 43], [53, 43], [44, 41], [52, 41], [48, 42]] as const) lit.px(x, y, 'y4');
  lit.rect(47, 46, 3, 5, null);
}

/** WEBSITES: a gallery of doors, each frame a live site. */
function portal(g: Grid, lit: Grid): void {
  // The ring: cut stones round a doorway.
  g.ellipse(48, 37, 21, 25, (u, v, x, y) => {
    if (y > 59) return null;
    const rr = Math.sqrt(u * u + v * v);
    if (rr < 0.72) return null;
    const a = Math.atan2(v, u);
    const joint = Math.abs(((a / Math.PI) * 11 + 40) % 1) < 0.14;
    if (joint) return 'n3';
    const l = 0.5 - u * 0.35 - v * 0.35;
    if (rr < 0.8) return 'n3';
    return l > 0.72 ? 'n7' : l > 0.42 ? 'n6' : dither(x, y, 0.5) ? 'n5' : 'n4';
  });
  // The door itself: a slow spiral, dim until lit.
  const swirl = (bright: boolean) => (u: number, v: number, x: number, y: number): Ink | null => {
    if (y > 59) return null;
    const rr = Math.sqrt(u * u + v * v);
    const w = Math.sin(Math.atan2(v, u) * 2 + rr * 9);
    if (!bright) return w > 0.35 ? 'p1' : 'n1';
    if (rr < 0.2) return 'n7';
    return w > 0.6 ? 'c3' : w > 0.05 ? 'c2' : w > -0.5 ? (dither(x, y, 0.5) ? 'c1' : 'p2') : 'p1';
  };
  g.ellipse(48, 38, 14, 18, swirl(false));
  lit.ellipse(48, 38, 14, 18, swirl(true));
  // Keystone.
  g.rect(45, 10, 7, 7, 'n7');
  g.rect(50, 10, 2, 7, 'n5');
  g.rect(47, 12, 3, 3, 'r3');
  // Threshold.
  g.rect(28, 57, 41, 3, 'n5');
  g.rect(28, 57, 41, 1, 'n7');
  // Hanging frames, one screen each.
  const screens: Array<[number, number, number, number, Ink, Ink]> = [
    [10, 24, 13, 10, 'c2', 'c3'],
    [14, 41, 11, 9, 'r3', 'r4'],
    [73, 20, 13, 10, 'y2', 'y3'],
    [80, 35, 11, 8, 'p2', 'p3'],
  ];
  for (const [x, y, w, h, a, b] of screens) {
    g.rect(x, y, w, h, 'w4');
    g.rect(x, y, w, 1, 'w5');
    g.rect(x + 1, y + 1, w - 2, h - 2, 'n2');
    g.rect(x + 1, y + 1, w - 2, 1, 'n4');
    lit.rect(x + 1, y + 1, w - 2, h - 2, a);
    lit.rect(x + 1, y + 1, w - 2, 1, b);
    lit.rect(x + 2, y + 3, Math.round(w * 0.4), h - 5, b);
    lit.rect(x + 3 + Math.round(w * 0.4), y + 3, w - 6 - Math.round(w * 0.4), 1, 'n7');
    lit.rect(x + 3 + Math.round(w * 0.4), y + 5, w - 7 - Math.round(w * 0.4), 1, 'n7');
  }
}

/** Reach: a lighthouse, so a message always finds its way. */
function lighthouse(g: Grid, lit: Grid): void {
  // Keeper's hut.
  g.rect(21, 46, 19, 14, 'n6');
  g.rect(34, 46, 6, 14, 'n5');
  gable(g, 30, 37, 10, 13, 2, ['r3', 'r2', 'r1']);
  g.rect(30, 51, 6, 9, 'w2');
  g.rect(31, 52, 4, 8, 'w3');
  windowAt(g, lit, 24, 50, 4, 4);
  // Tower, tapering, in bands.
  for (let y = 20; y < 60; y++) {
    const hw = 6 + Math.round(((y - 20) / 40) * 4);
    const red = Math.floor((y - 20) / 8) % 2 === 1;
    for (let i = -hw; i <= hw; i++) {
      const u = i / hw;
      g.px(50 + i, y, red ? (u < -0.35 ? 'r4' : u > 0.45 ? 'r1' : u > 0 ? 'r2' : 'r3') : u < -0.35 ? 'n7' : u > 0.45 ? 'n4' : u > 0 ? 'n5' : 'n6');
    }
  }
  for (const y of [31, 45]) windowAt(g, lit, 49, y, 3, 4, 'n3');
  g.rect(47, 52, 7, 8, 'w2');
  g.rect(48, 53, 5, 7, 'w3');
  // Gallery rail, lamp room, cap.
  g.rect(41, 18, 19, 2, 'n5');
  g.rect(41, 18, 19, 1, 'n7');
  for (let x = 41; x < 60; x += 3) g.rect(x, 14, 1, 4, 'n5');
  g.rect(41, 14, 19, 1, 'n6');
  g.rect(45, 9, 11, 9, 'n2');
  g.rect(45, 9, 1, 9, 'n6');
  g.rect(50, 9, 1, 9, 'n5');
  g.rect(55, 9, 1, 9, 'n4');
  lit.rect(46, 9, 4, 9, 'y3');
  lit.rect(51, 9, 4, 9, 'y3');
  lit.rect(48, 11, 2, 5, 'y4');
  lit.rect(51, 11, 2, 5, 'y4');
  for (const [j, hw] of [[0, 1], [1, 3], [2, 5], [3, 6], [4, 7]] as const) for (let i = -hw; i <= hw; i++) g.px(50 + i, 4 + j, i < 0 ? 'r3' : 'r2');
  g.rect(50, 1, 1, 3, 'n6');
  // Mail, waiting.
  g.rect(65, 54, 1, 6, 'w3');
  g.rect(63, 50, 7, 4, 'r3');
  g.rect(63, 50, 7, 1, 'r4');
  g.rect(69, 47, 1, 4, 'y3');
}
