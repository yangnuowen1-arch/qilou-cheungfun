export class SeededRng {
  private state: number;

  constructor(seed?: number) {
    if (typeof seed === 'number' && isFinite(seed)) {
      this.state = seed >>> 0;
    } else {
      this.state = (Math.floor(Math.random() * 4294967296) >>> 0);
    }
    if (this.state === 0) {
      this.state = 0x6d2b79f5;
    }
  }

  /** Returns a float in [0, 1). */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a float in [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Returns an integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    const low = Math.ceil(min);
    const high = Math.floor(max);
    if (high <= low) return low;
    return low + Math.floor(this.next() * (high - low + 1));
  }

  /** Returns true with probability p in [0, 1]. */
  chance(probability: number): boolean {
    if (probability <= 0) return false;
    if (probability >= 1) return true;
    return this.next() < probability;
  }

  /** Picks one element from a non-empty array. */
  pick<T>(items: readonly T[]): T {
    const idx = Math.floor(this.next() * items.length);
    return items[idx >= items.length ? items.length - 1 : idx];
  }
}
