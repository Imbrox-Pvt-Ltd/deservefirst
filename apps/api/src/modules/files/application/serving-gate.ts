/**
 * Files · application/serving-gate.ts
 * Whether a store's files answer in public right now.
 *
 * One question, asked before a byte is read, so no way of asking for a file —
 * sized, ranged or conditional — goes around it. A page of thirty pictures asks
 * thirty times, so the store's own answer is remembered for ten seconds; the
 * platform-wide switch is asked every time, because it is already in memory.
 *
 * It decides what THIS server sends. A browser or CDN that already holds a
 * versioned file keeps it for as long as it was told it could, up to a year,
 * and nothing sent from here can take it back. Purge the CDN when that matters.
 * Layer: application.
 */

export type ServingState = 'open' | 'off' | 'suspended';
export type ServingGate = (storeId: string) => Promise<ServingState>;

/** How long a store's own switch or suspension takes to reach its files. */
export const GATE_SECONDS = 10;

export interface ServingFacts {
  /** The platform's switch for this module. Answered from memory. */
  readonly enabledPlatformWide: () => Promise<boolean>;
  readonly enabledForStore: (storeId: string) => Promise<boolean>;
  /** Null for a store that does not exist. */
  readonly storeStatus: (storeId: string) => Promise<string | null>;
  readonly remember: (
    storeId: string,
    seconds: number,
    compute: () => Promise<ServingState>,
  ) => Promise<ServingState>;
}

/**
 * Thrown rather than returned, so it is not remembered: the id comes from an
 * anonymous address, and keeping an answer per invented one is memory anybody
 * could fill.
 */
const UNKNOWN_STORE = Object.assign(new Error('No such store.'), { status: 404 });

export function createServingGate(facts: ServingFacts): ServingGate {
  return async (storeId) => {
    if (!(await facts.enabledPlatformWide())) return 'off';
    try {
      return await facts.remember(storeId, GATE_SECONDS, async () => {
        const status = await facts.storeStatus(storeId);
        if (status === null) throw UNKNOWN_STORE;
        if (status === 'closed') return 'off';
        if (status === 'paused') return 'suspended';
        return (await facts.enabledForStore(storeId)) ? 'open' : 'off';
      });
    } catch (error) {
      if (error === UNKNOWN_STORE) return 'off';
      throw error;
    }
  };
}
