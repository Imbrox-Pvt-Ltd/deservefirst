/**
 * Core · jobs/store-work.ts
 * The one loop that takes a scheduled job into each store it has work in.
 *
 * A job says which stores have something due and what to do in one of them. It
 * never walks the stores itself, so a rule about WHICH stores may be worked in
 * is kept here once and no job can forget it.
 *
 * A skipped store is left exactly as it was found. Work is found by asking what
 * is due, not by remembering what was missed, so it is due again on the first
 * run after the store comes back.
 * Layer: core.
 */

export interface StoreWork {
  /** The stores with something due, asked once across the platform. */
  due(): Promise<readonly { readonly store_id: string }[]>;
  /** The work for one store. Runs inside that store's own context. */
  run(): Promise<unknown>;
}

export interface StoreWorkPorts {
  /** Asked per store and at that moment: a run can outlast the decision. */
  isSuspended(storeId: string): Promise<boolean>;
  /** Whether the store has the module that declared the job. */
  isAvailable(storeId: string): Promise<boolean>;
  /** Runs something that belongs to no store. */
  acrossStores<T>(work: () => Promise<T>): Promise<T>;
  within<T>(storeId: string, work: () => Promise<T>): Promise<T>;
}

export async function runInStores(work: StoreWork, ports: StoreWorkPorts): Promise<void> {
  for (const row of await ports.acrossStores(() => work.due())) {
    const storeId = String(row.store_id);
    if (await ports.isSuspended(storeId)) continue;
    if (!(await ports.isAvailable(storeId))) continue;
    await ports.within(storeId, () => work.run());
  }
}
