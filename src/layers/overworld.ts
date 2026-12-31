import placesUrl from './places.png';
import bearerUrl from './bearer.png';
import data from './overworld.json';
import type { Road } from '../world/road';
import type { Walker } from '../world/walker';

/**
 * The surface as a place: eight floating islands, the stepping-stone road
 * that joins them, and the lantern-bearer walking it.
 *
 * It is one low-resolution canvas inside the surface's own node, so the camera
 * carries it like any other content and diving into an island simply brings it
 * closer. One cell is one art pixel. The cell is sized so that it lands on a
 * whole number of screen pixels when the camera rests on the surface.
 *
 * What the visitor does stays done: a stone he has stepped on keeps glowing,
 * and a lamp he has reached stays lit for the session. The sprites come from
 * `npm run art:overworld`; everything that moves on them is drawn here.
 */

const SIZE: number = data.places.size;
const [FX, FY] = data.places.foot as [number, number];
const IDS: string[] = data.places.ids;
const BEARER = data.bearer;
type Set3 = [number, number, number];
const SETS = BEARER.sets as unknown as Record<string, Set3>;
const LANTERN = BEARER.lantern as unknown as Record<string, [number, number]>;

/** How much of the surface the canvas covers, either side of its centre, in design px. */
const REACH_X = 960;
const REACH_Y = 680;
/** Roughly how many design px one cell covers; rounded so cells stay whole on screen. */
const CELL = 3.3;
/** Half an island's lawn, in cells. */
const LAWN = 41;
/** Close enough to a place to go in, in design px. */
const NEAR = 105;
/** Embers per stretch of road. The middle one hangs high enough to need a jump. */
const EMBERS = [0.24, 0.5, 0.76];
const LOW = 15;
const HIGH = 47;

const TAU = Math.PI * 2;
const KEY = 'zoom:lamps';

interface Place {
  id: string;
  s: number;
  x: number;
  y: number;
  /** Lamp and windows, 0 dark .. 1 lit. */
  glow: number;
  lit: boolean;
  lift: number;
  phase: number;
}

interface Stone {
  s: number;
  x: number;
  y: number;
  kind: number;
  press: number;
  glow: number;
  lit: boolean;
  phase: number;
}

interface Ember {
  s: number;
  x: number;
  y: number;
  high: boolean;
  taken: boolean;
  phase: number;
}

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  life: number;
  max: number;
  ink: string;
  size: number;
}

export interface OverworldHooks {
  onProgress(lamps: number, lampsOf: number, embers: number, embersOf: number): void;
  /** Every lamp has just been lit. */
  onComplete(): void;
}

export class Overworld {
  readonly canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private callout = document.createElement('div');
  private art = new Image();
  private sprite = new Image();
  private loaded = false;
  private cell = CELL;
  private cols = 1;
  private rows = 1;
  private places: Place[];
  private stones: Stone[] = [];
  private embers: Ember[] = [];
  private motes: Mote[] = [];
  private stoneArt = [stone(6), stone(5), stone(6.6)];
  private warm = halo('255, 176, 84');
  private red = halo('255, 70, 92');
  private cool = halo('120, 236, 220');
  private hovered = '';
  private near: Place | null = null;
  private lastStep = 0;
  /** The ground under him, eased so stepping off an island is not a jolt. */
  private ground = 0;
  private wasAir = false;
  private squash = 0;
  private strike = { at: 3, seed: 1 };

  constructor(
    private host: HTMLElement,
    private road: Road,
    private walker: Walker,
    route: string[],
    private still: boolean,
    private hooks: OverworldHooks,
  ) {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('overworld: no 2d context');
    this.ctx = ctx;
    this.canvas.className = 'overworld';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.callout.className = 'callout';
    this.callout.setAttribute('aria-hidden', 'true');
    this.callout.innerHTML = '<kbd>E</kbd><span>Go in</span>';
    host.prepend(this.canvas);
    host.append(this.callout);

    const lit = remembered();
    this.places = route.map((id, i) => {
      const s = road.stop(id);
      const p = road.spot(s);
      const on = lit.includes(id);
      return { id, s, x: p.x, y: p.y, glow: on ? 1 : 0, lit: on, lift: 0, phase: i * 1.7 };
    });
    this.places.forEach((a, i) => {
      const b = this.places[(i + 1) % this.places.length]!;
      const gap = road.wrap(b.s - a.s);
      // Spread over the open road, clear of both lawns.
      const edge = 150;
      for (const [k, u] of EMBERS.entries()) {
        const s = road.wrap(a.s + edge + (gap - edge * 2) * u);
        const p = road.spot(s);
        this.embers.push({ s, x: p.x, y: p.y, high: k === 1, taken: false, phase: i * 2 + k });
      }
    });

    for (const el of host.querySelectorAll<HTMLElement>(':scope > .portal')) {
      const id = el.dataset.target ?? '';
      const on = () => (this.hovered = id);
      const off = () => {
        if (this.hovered === id) this.hovered = '';
      };
      el.addEventListener('pointerenter', on);
      el.addEventListener('pointerleave', off);
      el.addEventListener('focus', on);
      el.addEventListener('blur', off);
    }

    this.art.src = placesUrl;
    this.sprite.src = bearerUrl;
    Promise.all([this.art.decode(), this.sprite.decode()]).then(
      () => (this.loaded = true),
      () => undefined,
    );
    this.report();
  }

  /** The place he is standing at, if he is close enough to go in. */
  get here(): string | null {
    return this.near?.id ?? null;
  }

  /** `scale` is the camera's when it rests on the surface. */
  layout(scale: number): void {
    const px = Math.max(2, Math.round(scale * CELL));
    this.cell = px / scale;
    this.cols = 2 * Math.ceil(REACH_X / this.cell);
    this.rows = 2 * Math.ceil(REACH_Y / this.cell);
    this.canvas.width = this.cols;
    this.canvas.height = this.rows;
    this.canvas.style.width = `${this.cols * this.cell}px`;
    this.canvas.style.height = `${this.rows * this.cell}px`;
    this.host.style.setProperty('--cell', `${this.cell}px`);
    this.layStones();
  }

  /** Stones on every stretch of open road, closer together where it climbs. */
  private layStones(): void {
    const was = this.stones.filter((s) => s.lit).map((s) => s.s);
    this.stones = [];
    const c = this.cell;
    const lawn = (LAWN - 1) * c;
    this.places.forEach((a, i) => {
      const b = this.places[(i + 1) % this.places.length]!;
      const gap = this.road.wrap(b.s - a.s);
      const open = (d: number, p: Place) => {
        const q = this.road.spot(a.s + d);
        return Math.hypot(q.x - p.x, (q.y - p.y) * 2.4) > lawn + 5 * c;
      };
      let from = 0;
      let to = gap;
      while (from < gap && !open(from, a)) from += c;
      while (to > from && !open(to, b)) to -= c;
      // Laid out at their natural spacing, then eased to meet both lawns.
      const step = (d: number) => (15 - 4.5 * Math.abs(this.road.spot(a.s + d).ty)) * c;
      const raw: number[] = [];
      for (let d = from; d < to; d += step(d)) raw.push(d);
      const last = raw[raw.length - 1] ?? from;
      const stretch = last > from ? (to - from) / (last - from) : 1;
      raw.forEach((d, k) => {
        const s = this.road.wrap(a.s + from + (d - from) * stretch);
        const p = this.road.spot(s);
        const lit = was.some((w) => Math.abs(this.road.between(w, s)) < 8 * c);
        this.stones.push({ s, x: p.x, y: p.y, kind: (i + k) % 3, press: 0, glow: lit ? 1 : 0, lit, phase: i * 3 + k * 0.7 });
      });
    });
  }

  private col(x: number): number {
    return x / this.cell + this.cols / 2;
  }

  private row(y: number): number {
    return y / this.cell + this.rows / 2;
  }

  /** Slow rise and fall, in cells. */
  private bob(phase: number, t: number, amount = 1.6): number {
    return this.still ? 0 : Math.sin(t * 0.9 + phase) * amount;
  }

  private bobOf(p: Place, t: number): number {
    return Math.round(this.bob(p.phase, t) - p.lift);
  }

  // ---- state ----

  /** `awake` is false while something else has the screen; nothing is found or lit then. */
  update(dt: number, t: number, awake: boolean): void {
    const w = this.walker;
    const c = this.cell;
    const here = this.road.spot(w.s);

    this.near = null;
    for (const p of this.places) {
      const d = Math.abs(this.road.between(p.s, w.s));
      if (d < NEAR) this.near = p;
      if (awake && !p.lit && d < 16) this.light(p, t);
      p.glow += ((p.lit ? 1 : 0) - p.glow) * Math.min(1, dt * 3.2);
      p.lift += ((this.hovered === p.id ? 3 : 0) - p.lift) * Math.min(1, dt * 10);
    }

    let under: Stone | null = null;
    for (const s of this.stones) {
      const on = w.h <= 0 && Math.abs(this.road.between(s.s, w.s)) < 8 * c;
      if (on) under = s;
      if (on && awake) s.lit = true;
      s.press += ((on ? 1 : 0) - s.press) * Math.min(1, dt * (on ? 22 : 6));
      s.glow += ((s.lit ? 1 : 0) - s.glow) * Math.min(1, dt * 5);
    }

    const island = this.near ?? this.places.find((p) => Math.abs(p.x - here.x) < LAWN * c && Math.abs(p.y - here.y) < 12 * c);
    const target = island ? this.bobOf(island, t) : under ? this.bob(under.phase, t, 1) + under.press * 2 : this.ground;
    this.ground += (target - this.ground) * Math.min(1, dt * 16);

    if (awake) this.gather(here.x, here.y);
    this.squash = Math.max(0, this.squash - dt * 7);
    const air = w.h > 0;
    const fx = this.col(here.x);
    const fy = this.row(here.y) + this.ground;
    if (this.wasAir && !air) {
      this.squash = 1;
      this.puff(fx, fy, 9);
    }
    this.wasAir = air;
    if (!air && w.moving && w.stride - this.lastStep >= 0.5) {
      this.lastStep = w.stride;
      this.puff(fx - Math.sign(w.v) * here.tx * 3, fy, Math.abs(w.v) > 330 ? 3 : 1);
    }

    this.ambient(dt, t);
    for (const m of this.motes) {
      m.life -= dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.vy += m.g * dt;
    }
    this.motes = this.motes.filter((m) => m.life > 0);

    const show = awake && this.near !== null && !w.moving && !w.travelling;
    this.callout.classList.toggle('is-shown', show);
    if (show) {
      this.callout.style.left = `calc(50% + ${here.x.toFixed(1)}px)`;
      this.callout.style.top = `calc(50% + ${(here.y - (BEARER.foot[1]! + 5) * c).toFixed(1)}px)`;
    }
  }

  private light(p: Place, t: number): void {
    p.lit = true;
    remember(this.places.filter((q) => q.lit).map((q) => q.id));
    // The lamp stands to the right of the lawn; the flame leaps from it.
    const x = this.col(p.x) + 29;
    const y = this.row(p.y) - 20 + this.bobOf(p, t);
    for (let i = 0; i < 22 && !this.still; i++) {
      const a = (i / 22) * TAU;
      this.mote(x, y, Math.cos(a) * (16 + (i % 3) * 9), Math.sin(a) * (16 + (i % 3) * 9) - 8, 30, 0.7 + (i % 4) * 0.12, i % 2 ? '#ffc45a' : '#fff0b8');
    }
    this.report();
    if (this.places.every((q) => q.lit)) {
      this.hooks.onComplete();
      if (!this.still) for (const q of this.places) this.fountain(this.col(q.x) + 29, this.row(q.y) - 20);
    }
  }

  private gather(x: number, y: number): void {
    const c = this.cell;
    const h = this.walker.h / c;
    for (const e of this.embers) {
      if (e.taken || Math.abs(this.road.between(e.s, this.walker.s)) > 11 * c || Math.hypot(e.x - x, e.y - y) > 14 * c) continue;
      const up = e.high ? HIGH : LOW;
      if (up < h - 4 || up > h + 37) continue;
      e.taken = true;
      for (let i = 0; i < 10 && !this.still; i++) {
        const a = (i / 10) * TAU;
        this.mote(this.col(e.x), this.row(e.y) - up, Math.cos(a) * 20, Math.sin(a) * 20, 20, 0.45, i % 2 ? '#ff5668' : '#ffc45a');
      }
      this.report();
    }
  }

  private report(): void {
    this.hooks.onProgress(
      this.places.filter((p) => p.lit).length,
      this.places.length,
      this.embers.filter((e) => e.taken).length,
      this.embers.length,
    );
  }

  // ---- motes: dust, smoke, sparks, bees' pollen ----

  private mote(x: number, y: number, vx: number, vy: number, g: number, life: number, ink: string, size = 1): void {
    if (this.motes.length < 420) this.motes.push({ x, y, vx, vy, g, life, max: life, ink, size });
  }

  private puff(x: number, y: number, n: number): void {
    if (this.still) return;
    for (let i = 0; i < n; i++)
      this.mote(x + (Math.random() - 0.5) * 7, y - 1, (Math.random() - 0.5) * 22, -5 - Math.random() * 7, 16, 0.3 + Math.random() * 0.25, i % 2 ? '#7087ad' : '#a9bdd8');
  }

  private fountain(x: number, y: number): void {
    for (let i = 0; i < 34; i++)
      this.mote(x, y, (Math.random() - 0.5) * 34, -34 - Math.random() * 34, 46, 1.2 + Math.random() * 0.8, ['#ffc45a', '#fff0b8', '#ff5668'][i % 3]!);
  }

  private ambient(dt: number, t: number): void {
    if (this.still) return;
    const now = (rate: number) => Math.random() < rate * dt;
    for (const p of this.places) {
      const x = this.col(p.x) - FX;
      const y = this.row(p.y) - FY + this.bobOf(p, t);
      if (p.id === 'about' && now(3)) this.smoke(x + 60, y + 18, '#7087ad');
      if (p.id === 'denox' && now(p.lit ? 8 : 2)) this.smoke(x + 61, y + 5, p.lit ? '#a9bdd8' : '#455a82');
      if (p.glow < 0.4) continue;
      if (p.id === 'denox' && now(6)) this.mote(x + 38 + Math.random() * 10, y + 54, (Math.random() - 0.5) * 8, -12 - Math.random() * 10, -6, 0.8, '#ffc45a');
      if (p.id === 'owlsec' && now(9)) {
        const a = Math.random() * TAU;
        this.mote(x + 48 + Math.cos(a) * 15, y + 38 + Math.sin(a) * 18, Math.cos(a) * 7, Math.sin(a) * 7, 0, 0.9, Math.random() < 0.5 ? '#93ecd9' : '#b08ae0');
      }
      if (p.id === 'voidctf' && now(4)) this.mote(x + 40 + Math.random() * 16, y + 42, (Math.random() - 0.5) * 5, -9, -3, 1.6, '#fff0b8');
      if (p.id === 'skillwallet' && now(3)) this.mote(x + 20 + Math.random() * 54, y + 38, 3, 6, 1, 2.4, Math.random() < 0.6 ? '#b08ae0' : '#ff5668');
    }
  }

  private smoke(x: number, y: number, ink: string): void {
    this.mote(x + Math.random() * 3 - 1.5, y, 2 + Math.random() * 3, -7 - Math.random() * 4, 0, 1.8 + Math.random(), ink, 2);
  }

  // ---- drawing ----

  draw(t: number): void {
    if (!this.loaded) return;
    const { ctx } = this;
    ctx.clearRect(0, 0, this.cols, this.rows);
    ctx.imageSmoothingEnabled = false;
    this.drawStones(t);
    for (const e of this.embers) if (!e.high) this.drawEmber(e, t);
    for (const p of [...this.places].sort((a, b) => a.y - b.y)) this.drawPlace(p, t);
    for (const e of this.embers) if (e.high) this.drawEmber(e, t);
    this.drawBearer(t);
    for (const m of this.motes) {
      ctx.globalAlpha = Math.min(1, (m.life / m.max) * 1.6) * (m.size > 1 ? 0.55 : 1);
      ctx.fillStyle = m.ink;
      // Smoke spreads as it thins.
      const size = m.size > 1 ? 2 + Math.round((1 - m.life / m.max) * 3) : 1;
      ctx.fillRect(Math.round(m.x), Math.round(m.y), size, size);
    }
    ctx.globalAlpha = 1;
  }

  private shine(img: HTMLCanvasElement, x: number, y: number, r: number, a: number): void {
    if (a <= 0.01) return;
    const { ctx } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(img, Math.round(x - r), Math.round(y - r), Math.round(r * 2), Math.round(r * 2));
    ctx.restore();
  }

  private drawStones(t: number): void {
    const { ctx } = this;
    for (const s of this.stones) {
      const art = this.stoneArt[s.kind]!;
      const x = Math.round(this.col(s.x) - art.day.width / 2);
      const y = Math.round(this.row(s.y) - 4 + this.bob(s.phase, t, 1) + s.press * 2);
      this.shine(this.warm, x + art.day.width / 2, y + 4, 13, s.glow * 0.2);
      ctx.drawImage(art.day, x, y);
      if (s.glow > 0.02) {
        ctx.globalAlpha = s.glow * (this.still ? 0.9 : 0.78 + 0.22 * Math.sin(t * 2.1 + s.phase));
        ctx.drawImage(art.lit, x, y);
        ctx.globalAlpha = 1;
      }
    }
  }

  private drawEmber(e: Ember, t: number): void {
    if (e.taken) return;
    const { ctx } = this;
    const x = Math.round(this.col(e.x));
    const y = Math.round(this.row(e.y) - (e.high ? HIGH : LOW) + this.bob(e.phase * 1.3, t * 2.2, 1.4));
    const f = this.still ? 0 : Math.floor(t * 8 + e.phase) % 4;
    this.shine(this.red, x, y, 9, 0.5);
    ctx.fillStyle = '#d71935';
    ctx.fillRect(x - 2, y - 1, 5, 3);
    ctx.fillRect(x - 1, y - 3, 3, 6);
    ctx.fillRect(x + (f === 1 ? -1 : f === 3 ? 1 : 0), y - 5, 1, 2);
    ctx.fillStyle = '#f08a2c';
    ctx.fillRect(x - 1, y - 1, 3, 3);
    ctx.fillRect(x, y - 2 - (f % 2), 1, 2);
    ctx.fillStyle = '#fff0b8';
    ctx.fillRect(x, y, 1, 2);
  }

  private drawPlace(p: Place, t: number): void {
    const { ctx } = this;
    const i = IDS.indexOf(p.id);
    if (i < 0) return;
    const x = Math.round(this.col(p.x)) - FX;
    const y = Math.round(this.row(p.y)) - FY + this.bobOf(p, t);
    const flick = this.still ? 1 : 0.9 + 0.1 * Math.sin(t * 9 + p.phase) * Math.sin(t * 5.3 + p.phase);

    if (p.id === 'contact') this.beam(x + 50, y + 13, t, p.glow);
    ctx.drawImage(this.art, i * 2 * SIZE, 0, SIZE, SIZE, x, y, SIZE, SIZE);
    // Before he comes, the windows are only just there.
    ctx.globalAlpha = 0.1 + 0.9 * p.glow * flick;
    ctx.drawImage(this.art, (i * 2 + 1) * SIZE, 0, SIZE, SIZE, x, y, SIZE, SIZE);
    ctx.globalAlpha = 1;
    this.shine(this.warm, x + 77, y + 46, 22, p.glow * 0.5 * flick);

    if (p.id === 'neopass') this.storm(x, y, t, p.glow);
    if (p.id === 'denox') this.shine(this.warm, x + 43, y + 53, 24, p.glow * 0.55 * flick);
    if (p.id === 'owlsec') this.shine(this.cool, x + 48, y + 38, 36, p.glow * 0.42);
    if (p.id === 'voidctf') this.shine(this.warm, x + 48, y + 45, 26, p.glow * 0.35);
    if (p.id === 'skillwallet') this.bees(x + 62, y + 43, t, p.glow);
  }

  /** The lighthouse lamp, sweeping round: broad side on, a glint when it faces you. */
  private beam(x: number, y: number, t: number, a: number): void {
    if (a < 0.02) return;
    const { ctx } = this;
    const turn = this.still ? 0.5 : t * 0.7;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const side of [0, Math.PI]) {
      const reach = Math.cos(turn + side) * 92;
      const spread = 5 + 9 * (Math.abs(reach) / 92);
      const sign = Math.sign(reach) || 1;
      for (let i = 4; i < Math.abs(reach); i++) {
        const u = i / Math.abs(reach);
        const h = Math.max(1, Math.round(1 + spread * u));
        ctx.fillStyle = `rgba(255, 224, 150, ${(a * 0.26 * (1 - u) ** 1.3).toFixed(3)})`;
        ctx.fillRect(Math.round(x + sign * i), Math.round(y - h / 2 - u * 2), 1, h);
      }
    }
    ctx.restore();
    const facing = this.still ? 0 : Math.max(0, Math.sin(turn)) ** 6;
    this.shine(this.warm, x, y, 15 + facing * 12, a * (0.5 + facing * 0.5));
  }

  /** Every few seconds a bolt finds the rod, and the gate holds. */
  private storm(x: number, y: number, t: number, a: number): void {
    this.shine(this.red, x + 48, y + 21, 24, 0.22 + a * 0.4 * (this.still ? 1 : 0.8 + 0.2 * Math.sin(t * 3)));
    if (this.still) return;
    const { ctx } = this;
    if (t > this.strike.at + 0.32) this.strike = { at: t + 3.5 + Math.random() * 5, seed: Math.floor(Math.random() * 1e6) };
    const k = t - this.strike.at;
    if (k < 0) return;
    const on = k < 0.09 || (k > 0.15 && k < 0.24);
    this.shine(this.cool, x + 63, y + 5, 26, on ? 0.75 : 0.25);
    if (!on) return;
    let seed = this.strike.seed + (k > 0.12 ? 77 : 0);
    let bx = x + 63 + ((seed % 23) - 11);
    let by = y - 34;
    while (by < y + 5) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const u = (by - (y - 34)) / 39;
      const to = bx + (x + 63 - bx) * u * 0.6 + ((seed >>> 8) % 7) - 3;
      const next = Math.min(y + 5, by + 5);
      for (let i = 0; i <= 5; i++) {
        const px = Math.round(bx + ((to - bx) * i) / 5);
        ctx.fillStyle = '#93ecd9';
        ctx.fillRect(px - 1, Math.round(by + ((next - by) * i) / 5), 3, 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px, Math.round(by + ((next - by) * i) / 5), 1, 1);
      }
      bx = to;
      by = next;
    }
  }

  private bees(x: number, y: number, t: number, a: number): void {
    this.shine(this.warm, x, y, 16, a * 0.5);
    if (this.still) return;
    const { ctx } = this;
    const n = 2 + Math.round(a * 4);
    for (let i = 0; i < n; i++) {
      const w = t * (1.3 + i * 0.23) + i * 2.1;
      const bx = Math.round(x + Math.sin(w) * (9 + i * 2.4));
      const by = Math.round(y + Math.sin(w * 1.7 + i) * (5 + i));
      ctx.fillStyle = '#ffc45a';
      ctx.fillRect(bx, by, 2, 1);
      ctx.fillStyle = '#24151f';
      ctx.fillRect(bx + (Math.cos(w) > 0 ? 0 : 1), by, 1, 1);
      if (Math.floor(t * 18 + i) % 2) {
        ctx.fillStyle = '#e6eefa';
        ctx.fillRect(bx, by - 1, 1, 1);
      }
    }
  }

  private drawBearer(t: number): void {
    const { ctx } = this;
    const w = this.walker;
    const p = this.road.spot(w.s);
    const h = w.h / this.cell;
    const x = Math.round(this.col(p.x));
    const floor = Math.round(this.row(p.y) + this.ground);
    const y = Math.round(floor - h);

    let name = `${w.facing}-idle`;
    if (w.h > 0) name = `${w.facing}-air`;
    else if (w.moving) name = `${w.facing}-walk`;
    const [first, count, ms] = SETS[name]!;
    let f = 0;
    if (w.h > 0) f = w.vh > 0 ? 0 : 1;
    else if (w.moving) f = Math.floor(w.stride * count) % count;
    else if (!this.still) f = Math.floor((t * 1000) / ms) % count;

    // His shadow tightens as he leaves the ground.
    const sw = Math.max(4, Math.round(17 - h * 0.35));
    ctx.fillStyle = 'rgba(5, 8, 16, 0.5)';
    ctx.fillRect(x - Math.floor(sw / 2), floor, sw, 1);
    ctx.fillRect(x - Math.floor(sw / 2) + 1, floor - 1, sw - 2, 3);

    const [lx, ly] = LANTERN[w.facing]!;
    const flip = w.facing === 'side' && w.mirrored;
    const gx = x + (flip ? -(lx - BEARER.foot[0]!) : lx - BEARER.foot[0]!);
    const gy = y + ly - BEARER.foot[1]!;
    const flick = this.still ? 1 : 0.88 + 0.12 * Math.sin(t * 11) * Math.sin(t * 6.1);
    this.shine(this.warm, gx, gy, 34, 0.42 * flick);

    ctx.save();
    ctx.translate(x, y);
    // Landing gives at the knees for a moment; leaving stretches a little.
    const sy = 1 - this.squash * 0.12 + (w.h > 0 && w.vh > 0 ? 0.04 : 0);
    ctx.scale(flip ? -1 : 1, sy);
    ctx.drawImage(this.sprite, (first + f) * BEARER.w, 0, BEARER.w, BEARER.h, -BEARER.foot[0]!, -BEARER.foot[1]!, BEARER.w, BEARER.h);
    ctx.restore();
    this.shine(this.warm, gx, gy, 9, 0.6 * flick);
  }
}

// ---- small art ----

/** A stepping stone, by day and with its rune lit. */
function stone(half: number): { day: HTMLCanvasElement; lit: HTMLCanvasElement } {
  const w = Math.ceil(half * 2) + 3;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = 11;
    return c;
  };
  const day = make();
  const lit = make();
  const a = day.getContext('2d');
  const b = lit.getContext('2d');
  if (!a || !b) return { day, lit };
  const cx = (w - 1) / 2;
  const rows: Array<[number, number, string, string]> = [
    // y, half-width as a share, ink, ink on the shaded side
    [0, 0.62, '#070a14', '#070a14'],
    [1, 0.98, '#a9bdd8', '#7087ad'],
    [2, 1.14, '#7087ad', '#7087ad'],
    [3, 1.18, '#7087ad', '#455a82'],
    [4, 1.14, '#a9bdd8', '#455a82'],
    [5, 1.1, '#455a82', '#2b3a5a'],
    [6, 1, '#2b3a5a', '#1b263d'],
    [7, 0.78, '#2b3a5a', '#1b263d'],
    [8, 0.44, '#1b263d', '#101828'],
    [9, 0.2, '#070a14', '#070a14'],
  ];
  for (const [y, share, ink, dark] of rows) {
    const hw = Math.min(cx, half * share);
    for (let x = Math.ceil(cx - hw); x <= Math.floor(cx + hw); x++) {
      const rim = x === Math.ceil(cx - hw) || x === Math.floor(cx + hw);
      a.fillStyle = rim ? '#070a14' : x > cx + hw * 0.3 ? dark : ink;
      a.fillRect(x, y, 1, 1);
    }
  }
  a.fillStyle = '#2f6a58';
  a.fillRect(2, 5, 2, 1);
  a.fillRect(3, 6, 1, 1);
  b.fillStyle = '#f08a2c';
  b.fillRect(Math.round(cx) - 3, 3, 7, 1);
  b.fillStyle = '#ffc45a';
  b.fillRect(Math.round(cx) - 1, 2, 3, 3);
  b.fillStyle = '#fff0b8';
  b.fillRect(Math.round(cx), 3, 1, 1);
  return { day, lit };
}

/** A soft pool of light. Smooth on purpose: light is the one thing here not drawn in pixels. */
function halo(rgb: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, `rgba(${rgb}, 0.95)`);
  g.addColorStop(0.35, `rgba(${rgb}, 0.38)`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return c;
}

function remembered(): string[] {
  try {
    return (sessionStorage.getItem(KEY) ?? '').split(',').filter((id) => IDS.includes(id));
  } catch {
    return [];
  }
}

function remember(ids: string[]): void {
  try {
    sessionStorage.setItem(KEY, ids.join(','));
  } catch {
    /* private mode: the lamps stay lit for this page only */
  }
}
