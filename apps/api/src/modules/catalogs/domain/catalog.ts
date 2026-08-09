/**
 * Catalogs · domain/catalog.ts
 * What a partner offers, to whom, and under what name.
 *
 * A catalog is a named set of products an agency curates for the merchants it
 * works with — the B2B surface where "these buyers, these products, these
 * prices" is decided once and reused. It belongs to the ORGANISATION rather
 * than to a store, because the whole point is that it outlives any single
 * client and can be offered to several.
 *
 * Not to be confused with the `catalog` module, which is a store's own product
 * records. Singular `catalog` is what a merchant sells; plural `catalogs` is
 * what a partner packages. The ids differ by one letter and the concepts do not
 * overlap at all, which is worth saying out loud in both directions.
 * Layer: domain (pure).
 */

/**
 * Draft until somebody says otherwise.
 *
 * `published` is a promise to the merchants it was offered to, so it is a
 * deliberate transition rather than a field somebody edits by accident — which
 * is why the service exposes it as its own operation rather than as part of a
 * rename.
 */
export type CatalogStatus = 'draft' | 'published' | 'archived';

export interface Catalog {
  readonly id: string;
  readonly name: string;
  /** URL-safe, unique within the organisation, and stable once created. */
  readonly handle: string;
  readonly description: string;
  readonly status: CatalogStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export class CatalogRuleError extends Error {
  readonly status = 422;
  readonly code = 'validation_failed';
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message);
    this.name = 'CatalogRuleError';
  }
}

export const MAX_NAME_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 500;

/**
 * A URL-safe handle from a chosen name.
 *
 * Generated rather than asked for, because a partner naming a catalog should
 * not have to think about URLs — and derived ONCE, because the handle is how
 * anything else refers to this catalog. Renaming later keeps the original, for
 * the same reason a delivery rate's code survives a rename: changing it would
 * silently repoint every reference.
 */
export function handleFrom(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    /**
     * Drop the combining marks NFKD just separated out.
     *
     * Without this, `ü` decomposes to `u` + a combining diaeresis, the mark is
     * not `[a-z0-9]`, and the word breaks in half: "Ünïcode" became
     * `u-ni-code`. Normalising and then not removing what normalising produced
     * is worse than not normalising at all.
     */
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug === '' ? 'catalog' : slug;
}

/**
 * The handle actually stored, given what the organisation already uses.
 *
 * Two catalogs genuinely called "Spring 2026" is not a mistake to refuse — an
 * agency runs one per client — so the second gets `spring-2026-2` rather than
 * an error telling somebody to rename a thing they named correctly.
 */
export function uniqueHandle(name: string, taken: readonly string[]): string {
  const base = handleFrom(name);
  const used = new Set(taken);
  if (!used.has(base)) return base;

  for (let suffix = 2; suffix < 1000; suffix++) {
    const candidate = `${base}-${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  throw new CatalogRuleError('name', 'Too many catalogs share that name.');
}

export interface CatalogDraft {
  readonly name: string;
  readonly description?: string;
}

/** Refuses a catalog the organisation should not be able to store. */
export function assertCatalogValid(draft: CatalogDraft): void {
  const name = draft.name.trim();
  if (name === '') {
    throw new CatalogRuleError('name', 'A catalog needs a name.');
  }
  if (name.length > MAX_NAME_LENGTH) {
    throw new CatalogRuleError('name', `A catalog name is at most ${MAX_NAME_LENGTH} characters.`);
  }
  if ((draft.description ?? '').length > MAX_DESCRIPTION_LENGTH) {
    throw new CatalogRuleError(
      'description',
      `A description is at most ${MAX_DESCRIPTION_LENGTH} characters.`,
    );
  }
}

/**
 * Which status changes are allowed, declared rather than inferred.
 *
 * A state machine written as a table is one a reader can check against the
 * product's own rules; the same thing written as scattered `if` statements is
 * one nobody can. §4.7 asks for every valid transition to be declared and every
 * invalid one to refuse with a domain error rather than a silent 200.
 */
const TRANSITIONS: Readonly<Record<CatalogStatus, readonly CatalogStatus[]>> = {
  draft: ['published', 'archived'],
  // Unpublishing is going back to draft: the offer stops, the work is kept.
  published: ['draft', 'archived'],
  // Archived is recoverable, and recovers to draft rather than to live — a
  // catalog coming back should be looked at before it is offered again.
  archived: ['draft'],
};

export function assertTransitionAllowed(from: CatalogStatus, to: CatalogStatus): void {
  if (from === to) {
    throw new CatalogRuleError('status', `This catalog is already ${to}.`);
  }
  if (!TRANSITIONS[from].includes(to)) {
    throw new CatalogRuleError('status', `A ${from} catalog cannot become ${to}.`);
  }
}

export function allowedTransitions(from: CatalogStatus): readonly CatalogStatus[] {
  return TRANSITIONS[from];
}

// --- items ---------------------------------------------------------------------

/**
 * One line a partner offers in a catalog.
 *
 * The partner's own description rather than a reference to a merchant's
 * product, and that is a boundary rather than a shortcut: `products` are
 * store-scoped and belong to the merchant, so an organisation-scoped catalog
 * cannot point at them without crossing a tenant line. A merchant adopting a
 * catalog turns these into their own products — an import, not a join.
 */
export interface CatalogItem {
  readonly id: string;
  readonly catalogId: string;
  readonly title: string;
  readonly sku: string | null;
  /** Decimal string, or null when the partner quotes on request. */
  readonly priceAmount: string | null;
  readonly priceCurrency: string | null;
  readonly note: string | null;
}

/**
 * A price is a pair or it is nothing.
 *
 * An amount with no currency is a number nobody can act on — 40 of what? — and
 * a currency with no amount says nothing at all. Refusing the half-filled pair
 * is what stops a catalog quoting in whatever the reader assumes.
 */
export function assertCatalogItemValid(item: CatalogItem): void {
  if (item.title.trim() === '') {
    throw new CatalogRuleError('title', 'A line needs a name — it is what a buyer reads.');
  }
  if (item.title.trim().length > 255) {
    throw new CatalogRuleError('title', 'That name is too long for the field it is stored in.');
  }

  const hasAmount = item.priceAmount !== null && item.priceAmount.trim() !== '';
  const hasCurrency = item.priceCurrency !== null && item.priceCurrency.trim() !== '';

  if (hasAmount !== hasCurrency) {
    throw new CatalogRuleError(
      'price',
      hasAmount
        ? 'A price needs a currency — an amount on its own is 40 of what?'
        : 'A currency needs an amount.',
    );
  }

  if (hasAmount && !/^\d+(\.\d{1,4})?$/.test((item.priceAmount as string).trim())) {
    throw new CatalogRuleError('price', 'A price is a plain decimal, like 19.99.');
  }
  if (hasCurrency && !/^[A-Z]{3}$/.test((item.priceCurrency as string).trim())) {
    throw new CatalogRuleError('price', 'A currency is a three-letter code, like USD.');
  }
}
