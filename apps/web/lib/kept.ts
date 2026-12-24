/**
 * Web · lib/kept.ts
 * A small memory for a short time, that nobody can fill for somebody else.
 *
 * Everybody has a limit of their own and loses their own oldest first. When all
 * of it is full, whoever holds the most loses first, so many entries of one
 * person never push out the few of another. What is still at work is not
 * dropped: it is what a second try would do again.
 * Layer: web/lib (server only).
 */

export interface KeptLimits {
  readonly each: number;
  readonly eachBytes: number;
  readonly all: number;
  readonly allBytes: number;
  readonly forMs: number;
}

interface Entry<V> {
  readonly value: V;
  readonly bytes: number;
  /** Null while it is still at work. */
  readonly until: number | null;
}

export class Kept<V> {
  private readonly people = new Map<string, Map<string, Entry<V>>>();
  private readonly limits: KeptLimits;
  private readonly now: () => number;

  constructor(limits: KeptLimits, now: () => number = Date.now) {
    this.limits = limits;
    this.now = now;
  }

  get(person: string, key: string): V | undefined {
    const entry = this.people.get(person)?.get(key);
    return entry && (entry.until === null || entry.until > this.now()) ? entry.value : undefined;
  }

  /** False when this person has too much at work already, and nothing was kept. */
  set(person: string, key: string, value: V, { bytes = 0, atWork = false } = {}): boolean {
    const own = this.people.get(person) ?? new Map<string, Entry<V>>();
    own.delete(key);
    own.set(key, { value, bytes, until: atWork ? null : this.now() + this.limits.forMs });
    this.people.set(person, own);
    this.trim(own);
    if (own.size > this.limits.each) own.delete(key);
    while (this.isFull() && this.dropFromTheLargest());
    return own.has(key);
  }

  get size(): number {
    return [...this.people.values()].reduce((sum, own) => sum + own.size, 0);
  }

  private trim(own: Map<string, Entry<V>>): void {
    for (const [key, { until }] of own) {
      if (until === null) continue;
      if (until > this.now() && own.size <= this.limits.each && bytesOf(own) <= this.limits.eachBytes) return;
      own.delete(key);
    }
  }

  private isFull(): boolean {
    let bytes = 0;
    for (const [person, own] of this.people) {
      if (own.size === 0) this.people.delete(person);
      bytes += bytesOf(own);
    }
    return this.size > this.limits.all || bytes > this.limits.allBytes;
  }

  private dropFromTheLargest(): boolean {
    const share = (own: Map<string, Entry<V>>) =>
      Math.max(own.size / this.limits.all, bytesOf(own) / this.limits.allBytes);
    for (const own of [...this.people.values()].sort((a, b) => share(b) - share(a))) {
      const oldest = [...own].find(([, { until }]) => until !== null);
      if (oldest) return own.delete(oldest[0]);
    }
    return false;
  }
}

const bytesOf = (own: ReadonlyMap<string, { readonly bytes: number }>): number => {
  let bytes = 0;
  for (const entry of own.values()) bytes += entry.bytes;
  return bytes;
};
