/**
 * Files · application/serving-gate.ts
 * Whether a store's files answer in public right now, and whether one does.
 *
 * A deleted file must not answer even while storage still holds its bytes,
 * because it refused to remove them or has not yet. Those are nearly always
 * none, so they are remembered with the store's answer and an ordinary picture
 * costs no question of its own. `forget` drops the answer when a file is
 * deleted; another server process learns of it within the ten seconds.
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

type StoreState = 'open' | 'off' | 'suspended';
export type ServingState = StoreState | 'deleted';
export type ServingGate = (storeId: string, key: string) => Promise<ServingState>;

/** Past this many, each address is asked about instead of a list being carried. */
export const MAX_LEFT_BEHIND = 500;

/** How long a store's own switch or suspension takes to reach its files. */
export const GATE_SECONDS = 10;

export interface Served {
  readonly state: StoreState;
  /** One string, not a list: it is read back for every picture. */
  readonly leftBehind: string | null;
}

export interface ServingFacts {
  /** The platform's switch for this module. Answered from memory. */
  readonly enabledPlatformWide: () => Promise<boolean>;
  readonly enabledForStore: (storeId: string) => Promise<boolean>;
  /** Null for a store that does not exist. */
  readonly storeStatus: (storeId: string) => Promise<string | null>;
  /** Keys of deleted files whose bytes may still be stored; null when they are too many. */
  readonly leftBehind: (storeId: string) => Promise<readonly string[] | null>;
  readonly isLeftBehind: (storeId: string, key: string) => Promise<boolean>;
  readonly remember: (storeId: string, seconds: number, compute: () => Promise<Served>) => Promise<Served>;
}

/**
 * Thrown rather than returned, so it is not remembered: the id comes from an
 * anonymous address, and keeping an answer per invented one is memory anybody
 * could fill.
 */
const UNKNOWN_STORE = Object.assign(new Error('No such store.'), { status: 404 });

export function createServingGate(facts: ServingFacts): ServingGate {
  return async (storeId, key) => {
    if (!(await facts.enabledPlatformWide())) return 'off';
    try {
      const { state, leftBehind } = await facts.remember(storeId, GATE_SECONDS, async () => {
        const status = await facts.storeStatus(storeId);
        if (status === null) throw UNKNOWN_STORE;
        const open = status !== 'closed' && status !== 'paused' && (await facts.enabledForStore(storeId));
        return open
          ? { state: 'open', leftBehind: joined(await facts.leftBehind(storeId)) }
          : { state: status === 'paused' ? 'suspended' : 'off', leftBehind: '' };
      });
      if (state !== 'open') return state;
      return (leftBehind === null ? await facts.isLeftBehind(storeId, key) : leftBehind.includes(line(key))) ? 'deleted' : 'open';
    } catch (error) {
      if (error === UNKNOWN_STORE) return 'off';
      throw error;
    }
  };
}

/** Whatever its case: some disks open a file under any. */
const line = (key: string): string => `/${key.toLowerCase()}\n`;
const joined = (keys: readonly string[] | null): string | null => keys && keys.map(line).join('');
