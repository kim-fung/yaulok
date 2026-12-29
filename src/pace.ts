/** Seconds of play that each decision is based on, and to let things calm down after a change. */
const WINDOW = 1.5;
const SETTLE = 0.6;
/** Slower than this isn't smooth. Only when it is slower than the second does the picture lose its finishing effects. */
const SMOOTH = 1 / 52;
const ROUGH = 1 / 36;
/** How many steps down to try before deciding that detail isn't what makes it slow. */
const TRIES = 3;

/**
 * Chooses how much detail to draw from how long frames take. Level 0 is the
 * best, and the last has no finishing effects. Steps down that turn out not to
 * help are taken back, since some phones limit themselves to 30 frames a second
 * to save power, whatever is drawn. After a smooth spell it tries a step up,
 * as whatever slowed things down may have passed.
 */
export class Pace {
  private spent = 0;
  private frames = 0;
  private gap = false;
  private settling = SETTLE;
  /** The last level known to be worth it, and how long its frames took, while looking for a better one. */
  private from?: { level: number; took: number };
  /** After looking in vain: how long frames took, and how long to put up with it. */
  private stuck = { took: 0, wait: 0, patience: 30 };
  /** How long it has been smooth, and how long that should last before trying a step up. */
  private calm = { time: 0, wait: 25, climbing: false };
  level: number;
  levels: number;

  constructor(levels: number, level = 0) {
    this.levels = levels;
    this.level = Math.max(0, Math.min(level, levels - 1));
  }

  /** Whether it is happy with the level it is on, rather than trying one out. */
  get settled() {
    return !this.from && !this.calm.climbing;
  }

  /** Forgets the last few frames, such as when the game was paused. */
  rest() {
    this.spent = this.frames = 0;
  }

  /** Takes the time since the last frame, and says whether the level has changed. */
  watch(dt: number) {
    // One long gap is a pause, but several in a row are just a very slow picture
    const gap = dt > 0.25, paused = gap && !this.gap;
    this.gap = gap;
    if (paused) {
      this.rest();
      return false;
    }
    this.stuck.wait -= dt;
    if ((this.settling -= dt) > 0) return false;
    this.spent += dt;
    this.frames++;
    if (this.spent < WINDOW) return false;
    const took = this.spent / this.frames, spent = this.spent;
    this.rest();
    return took <= SMOOTH ? this.smooth(spent) : this.slow(took);
  }

  private smooth(spent: number) {
    const { calm } = this;
    this.from = undefined;
    if (calm.climbing) Object.assign(calm, { time: 0, wait: 25, climbing: false });
    calm.time += spent;
    if (!this.level || calm.time < calm.wait) return false;
    calm.climbing = true;
    return this.move(this.level - 1);
  }

  private slow(took: number) {
    const { calm, stuck } = this;
    if (calm.climbing) {
      Object.assign(calm, { time: 0, wait: Math.min(calm.wait * 2, 400), climbing: false });
      return this.move(this.level + 1);
    }
    calm.time = 0;
    // Worth another look sooner if it has become much worse, such as when a phone gets hot
    if (!this.from && stuck.wait > 0 && took < stuck.took * 1.25) return false;
    if (!this.from || took < this.from.took * 0.9) this.from = { level: this.level, took };
    const next = this.level + 1, last = this.levels - 1;
    if (this.level - this.from.level < TRIES && next <= last && (next < last || took > ROUGH)) return this.move(next);
    // Nothing helped, or there is nothing left to try
    const changed = this.from.level !== this.level;
    this.stuck = { took: this.from.took, wait: stuck.patience, patience: Math.min(stuck.patience * 2, 600) };
    const { level } = this.from;
    this.from = undefined;
    return changed && this.move(level);
  }

  private move(level: number) {
    this.level = level;
    this.settling = SETTLE;
    return true;
  }
}