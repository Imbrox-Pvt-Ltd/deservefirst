/**
 * Auth · application/partner-search.ts
 * What the partner top bar finds.
 *
 * The box existed for several batches wired to `() => {}` — a full-width
 * control that did nothing when typed into — and was removed in Batch 10
 * because a dead control is worse than an absence (R5). `parity:visual` has
 * carried the resulting mismatch as B10-004 ever since. This is the other way
 * to close it: give the box something real to ask.
 *
 * It searches only what the seat can already reach — the organisation's client
 * stores, the apps it publishes and the catalogs it offers. There is no index
 * and no cross-tenant reach: each source is the same query the corresponding
 * screen already runs, filtered in memory. That is honest at this size and
 * becomes a search provider the day one of these lists is too big to hold,
 * which is exactly when a real index earns its keep.
 * Layer: application.
 */

export type PartnerHitKind = 'store' | 'app' | 'catalog';

export interface PartnerSearchHit {
  readonly kind: PartnerHitKind;
  readonly id: string;
  readonly label: string;
  /** The second line — what tells two similarly-named things apart. */
  readonly detail: string | null;
  /** Where the hit goes. Built by the caller from its own path contracts. */
  readonly url: string;
}

export interface PartnerSearchPorts {
  stores(partnerId: string): Promise<readonly { id: string; handle: string; name: string }[]>;
  apps(partnerId: string): Promise<readonly { id: string; name: string; handle?: string }[]>;
  catalogs(partnerId: string): Promise<readonly { id: string; name: string; handle: string }[]>;
  /** Path builders, so the service never assembles a URL itself (R2). */
  urls: {
    store(partnerId: string, storeId: string): string;
    app(partnerId: string, appId: string): string;
    catalog(partnerId: string, catalogId: string): string;
  };
}

/**
 * The shortest term worth running.
 *
 * One character matches most of everything, which is not a search result — it
 * is the whole list with extra steps, and it teaches people the box is useless.
 */
export const MIN_SEARCH_LENGTH = 2;

/** How many of each kind come back. Enough to recognise, few enough to scan. */
const PER_KIND = 5;

const matches = (term: string, ...fields: readonly (string | undefined | null)[]) =>
  fields.some((field) => (field ?? '').toLowerCase().includes(term));

export class PartnerSearchService {
  constructor(private readonly ports: PartnerSearchPorts) {}

  /**
   * Hits for a term, grouped in the order a partner thinks about them.
   *
   * A term too short comes back empty rather than as everything, and the caller
   * is told which of the two it is — a screen that cannot tell "type more" from
   * "nothing found" gives the same unhelpful answer to both.
   */
  async search(
    partnerId: string,
    rawTerm: string,
  ): Promise<{ term: string; tooShort: boolean; hits: readonly PartnerSearchHit[] }> {
    const term = rawTerm.trim().toLowerCase();
    if (term.length < MIN_SEARCH_LENGTH) return { term, tooShort: true, hits: [] };

    /**
     * All three read in parallel, and one failing does not lose the others.
     *
     * A partner whose catalogs module is off should still find their stores;
     * failing the whole search because one source is unavailable turns a
     * degraded feature into a broken one.
     */
    const [stores, apps, catalogs] = await Promise.all([
      this.ports.stores(partnerId).catch(() => []),
      this.ports.apps(partnerId).catch(() => []),
      this.ports.catalogs(partnerId).catch(() => []),
    ]);

    const hits: PartnerSearchHit[] = [];

    for (const store of stores) {
      if (!matches(term, store.name, store.handle)) continue;
      hits.push({
        kind: 'store',
        id: store.id,
        label: store.name,
        detail: store.handle,
        url: this.ports.urls.store(partnerId, store.id),
      });
      if (hits.length >= PER_KIND) break;
    }

    let appHits = 0;
    for (const app of apps) {
      if (!matches(term, app.name, app.handle)) continue;
      hits.push({
        kind: 'app',
        id: app.id,
        label: app.name,
        detail: app.handle ?? null,
        url: this.ports.urls.app(partnerId, app.id),
      });
      if (++appHits >= PER_KIND) break;
    }

    let catalogHits = 0;
    for (const catalog of catalogs) {
      if (!matches(term, catalog.name, catalog.handle)) continue;
      hits.push({
        kind: 'catalog',
        id: catalog.id,
        label: catalog.name,
        detail: catalog.handle,
        url: this.ports.urls.catalog(partnerId, catalog.id),
      });
      if (++catalogHits >= PER_KIND) break;
    }

    return { term, tooShort: false, hits };
  }
}
