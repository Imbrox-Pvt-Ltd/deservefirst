/**
 * Web · tests/device.mjs
 * What a browser keeps on the device: its storage and its locks, and a tab that dies.
 * Layer: web/tests.
 */

import { window } from './mount.mjs';

/** An empty device. `state.full` makes every write fail. */
export function device() {
  const state = { kept: new Map(), locks: new Set(), full: false };
  const { kept, locks } = state;
  window.localStorage = {
    get length() { return kept.size; },
    key: (at) => [...kept.keys()][at] ?? null,
    getItem: (key) => kept.get(key) ?? null,
    setItem(key, value) { if (state.full) throw new Error('QuotaExceededError'); kept.set(key, value); },
    removeItem: (key) => void kept.delete(key),
  };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: {
    request: async (name, run) => { locks.add(name); await run(); locks.delete(name); },
    query: async () => ({ held: [...locks].map((name) => ({ name })) }),
  } } });
  return {
    state,
    drafts: () => [...kept.keys()].filter((key) => key.includes('|')).length,
    /** Long enough for what was typed to be written. */
    written: () => new Promise((done) => setTimeout(done, 560)),
    /** The tab dies: nothing in it is unmounted, and the browser drops its locks. */
    async crash(unmount) {
      await this.written();
      const left = new Map(kept);
      await unmount();
      kept.clear();
      for (const [key, value] of left) kept.set(key, value);
      locks.clear();
    },
  };
}
