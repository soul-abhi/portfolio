import type { Road } from './road';

/**
 * The lantern-bearer's movement along the road. He is a distance `s` and a
 * speed, so he can never leave the path, and the path's curve does the
 * steering: hold one direction and he follows every bend.
 *
 * Three things can move him: held keys (`steer`), a trip to somewhere
 * (`goTo`), or the scroll rail placing him between two places (`place`).
 */

/** Design px per second. */
const WALK = 230;
const RUN = 430;
/** How quickly he reaches the speed asked for, and how quickly he stops; per second. */
const GRIP = 9;
const STOP = 13;
/** Design px covered by one full stride. */
const STRIDE = 78;
/** A trip's pace and its limits, in seconds: near ones stroll, far ones dash. */
const TRIP_PACE = 720;
const TRIP_MIN = 0.35;
const TRIP_MAX = 1.05;
/** Jump, in design px and seconds. */
const LEAP = 400;
const GRAVITY = 1150;

export interface Steering {
  x: number;
  y: number;
  run: boolean;
}

interface Trip {
  from: number;
  by: number;
  t: number;
  dur: number;
  done: (() => void) | null;
}

export type Facing = 'side' | 'down' | 'up';

export class Walker {
  s: number;
  /** Signed speed along the road. */
  v = 0;
  /** Height off the ground, and its speed. */
  h = 0;
  vh = 0;
  /** Strides taken, fractional: the walk cycle's clock. */
  stride = 0;
  facing: Facing = 'side';
  /** True when he faces left. */
  mirrored = false;
  private trip: Trip | null = null;
  /** The held direction, and which way along the road it was taken to mean. */
  private heldKey = '';
  private heldDir = 0;

  constructor(
    private road: Road,
    start: string,
  ) {
    this.s = road.stop(start);
  }

  get onGround(): boolean {
    return this.h <= 0 && this.vh <= 0;
  }

  get moving(): boolean {
    return Math.abs(this.v) > 14;
  }

  get travelling(): boolean {
    return this.trip !== null;
  }

  jump(): void {
    if (this.onGround) this.vh = LEAP;
  }

  /** Walks to `s` the short way round, then calls `done`. */
  goTo(s: number, done: (() => void) | null = null): void {
    const by = this.road.between(this.s, s);
    if (Math.abs(by) < 6) {
      this.trip = null;
      done?.();
      return;
    }
    const dur = Math.max(TRIP_MIN, Math.min(TRIP_MAX, Math.abs(by) / TRIP_PACE));
    this.trip = { from: this.s, by, t: 0, dur, done };
  }

  /** Drops the trip where he stands; its `done` is never called. */
  halt(): void {
    this.trip = null;
  }

  /** Puts him at `s`, walking there if `dt` is given, for the scroll rail. */
  place(s: number, dt = 0): void {
    this.trip = null;
    const by = this.road.between(this.s, s);
    this.v = dt > 0 ? by / dt : 0;
    this.advance(by);
  }

  update(dt: number, want: Steering | null): void {
    if (this.vh !== 0 || this.h > 0) {
      this.h += this.vh * dt - 0.5 * GRAVITY * dt * dt;
      this.vh -= GRAVITY * dt;
      if (this.h <= 0) this.h = this.vh = 0;
    }
    const held = want !== null && (want.x !== 0 || want.y !== 0);
    // Taking the controls ends a trip that was only a stroll.
    if (held && this.trip && !this.trip.done) this.trip = null;
    if (this.trip) return this.travel(dt);

    let goal = 0;
    if (held) goal = this.direction(want) * (want.run ? RUN : WALK);
    else this.heldKey = '';
    this.v += (goal - this.v) * (1 - Math.exp(-(goal === 0 ? STOP : GRIP) * dt));
    if (goal === 0 && Math.abs(this.v) < 4) this.v = 0;
    this.advance(this.v * dt);
  }

  private travel(dt: number): void {
    const trip = this.trip!;
    trip.t = Math.min(trip.dur, trip.t + dt);
    const u = trip.t / trip.dur;
    // Sets off briskly and eases into the stop.
    const e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
    const by = this.road.between(this.s, trip.from + trip.by * e);
    this.v = dt > 0 ? by / dt : 0;
    this.advance(by);
    if (u >= 1) {
      this.trip = null;
      this.v = 0;
      trip.done?.();
    }
  }

  /**
   * Which way along the road the held keys mean. Decided when they are first
   * pressed and then kept, so holding right carries him round a bend rather
   * than turning him back where the road doubles.
   */
  private direction(want: Steering): number {
    const key = `${want.x},${want.y}`;
    if (key === this.heldKey) return this.heldDir;
    this.heldKey = key;
    const here = this.road.spot(this.s);
    let along = want.x * here.tx + want.y * here.ty;
    if (Math.abs(along) < 0.35) {
      // Pressed across the road: judge by where it leads a little way on.
      const on = this.road.spot(this.s + 170);
      const back = this.road.spot(this.s - 170);
      const reach = (p: { x: number; y: number }) => want.x * (p.x - here.x) + want.y * (p.y - here.y);
      along = reach(on) - reach(back);
    }
    this.heldDir = along >= 0 ? 1 : -1;
    return this.heldDir;
  }

  private advance(by: number): void {
    this.s = this.road.wrap(this.s + by);
    if (Math.abs(by) < 1e-4) return;
    // Fast travel lengthens the stride, so the feet never blur.
    this.stride += Math.abs(by) / (STRIDE * Math.max(1, Math.abs(this.v) / RUN));
    const p = this.road.spot(this.s);
    const sign = Math.sign(by);
    const dx = p.tx * sign;
    const dy = p.ty * sign;
    // Side on unless the road is clearly running up or down the screen, with
    // some give so a diagonal doesn't flicker between the two.
    const steep = Math.abs(dy) / (Math.abs(dx) + 1e-3);
    if (this.facing === 'side' ? steep > 2 : steep > 1.3) this.facing = dy > 0 ? 'down' : 'up';
    else this.facing = 'side';
    if (Math.abs(dx) > 0.12) this.mirrored = dx < 0;
  }
}
