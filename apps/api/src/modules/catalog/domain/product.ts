/**
 * Catalog · domain/product.ts
 * The Product aggregate root and its invariants. Pure business rules — no I/O,
 * no framework, no transport. Variants, media and options are loaded, saved and
 * authorised through this root; nothing reaches into them directly (§14.3).
 * Layer: domain (pure).
 */

import type { Money } from '@deservefirst/contracts';

/** Single vocabulary for product status (R31) — resource enum, API, and domain share this. */
export const PRODUCT_STATUS = {
  DRAFT: 'draft',
  ACTIVE: 'active',
  ARCHIVED: 'archived',
} as const;

export type ProductStatus = (typeof PRODUCT_STATUS)[keyof typeof PRODUCT_STATUS];

export const PRODUCT_STATUS_VALUES: readonly ProductStatus[] = Object.freeze(
  Object.values(PRODUCT_STATUS),
);

export interface ProductVariant {
  readonly id: string;
  readonly sku: string | null;
  readonly optionValues: Readonly<Record<string, string>>;
  readonly price: Money;
  readonly inventoryQuantity: number;
}

export interface Product {
  readonly id: string;
  readonly handle: string;
  readonly title: string;
  readonly description: string;
  readonly status: ProductStatus;
  readonly vendor: string | null;
  readonly productType: string | null;
  readonly price: Money;
  readonly compareAtPrice: Money | null;
  readonly costPerItem: Money | null;
  readonly variants: readonly ProductVariant[];
  readonly optionNames: readonly string[];
  readonly publishedChannels: readonly string[];
  readonly version: number;
}

export class ProductInvariantError extends Error {
  readonly status = 422;
  constructor(
    readonly field: string,
    detail: string,
  ) {
    super(`Product ${field}: ${detail}`);
    this.name = 'ProductInvariantError';
  }
}

export const TITLE_MAX_LENGTH = 255;
export const MAX_OPTIONS = 3;

/**
 * Rules that must hold for any product, at any point. Checked on every write
 * rather than only on create — an update can break an invariant just as easily.
 */
export function assertProductValid(product: Product): void {
  if (product.title.trim().length === 0) {
    throw new ProductInvariantError('title', 'is required');
  }
  if (product.title.length > TITLE_MAX_LENGTH) {
    throw new ProductInvariantError('title', `must be ${TITLE_MAX_LENGTH} characters or fewer`);
  }
  if (product.handle.trim().length === 0) {
    throw new ProductInvariantError('handle', 'is required');
  }
  if (product.price.amountMinor < 0n) {
    throw new ProductInvariantError('price', 'cannot be negative');
  }
  if (product.compareAtPrice && product.compareAtPrice.currency !== product.price.currency) {
    throw new ProductInvariantError('compareAtPrice', 'must use the same currency as price');
  }
  if (product.optionNames.length > MAX_OPTIONS) {
    throw new ProductInvariantError('options', `a product may have at most ${MAX_OPTIONS} options`);
  }

  assertVariantsConsistent(product);
}

/**
 * Every variant must supply exactly the declared options, and no two variants
 * may share the same combination — otherwise a buyer's selection is ambiguous
 * and inventory silently splits across duplicates.
 */
function assertVariantsConsistent(product: Product): void {
  const declared = new Set(product.optionNames);
  const seen = new Set<string>();

  for (const variant of product.variants) {
    const supplied = Object.keys(variant.optionValues);

    if (supplied.length !== declared.size || supplied.some((name) => !declared.has(name))) {
      throw new ProductInvariantError(
        'variants',
        `variant ${variant.id} must supply exactly the declared options (${[...declared].join(', ') || 'none'})`,
      );
    }

    const signature = product.optionNames.map((name) => variant.optionValues[name]).join(' / ');
    if (seen.has(signature)) {
      throw new ProductInvariantError('variants', `duplicate option combination "${signature}"`);
    }
    seen.add(signature);

    if (variant.price.currency !== product.price.currency) {
      throw new ProductInvariantError('variants', `variant ${variant.id} uses a different currency`);
    }
  }
}

/** One option and the values a merchant listed for it: Size → S, M, L. */
export interface ProductOption {
  readonly name: string;
  readonly values: readonly string[];
}

export const MAX_VARIANTS = 100;

/**
 * The variant matrix for a set of options: every combination, once.
 *
 * Existing variants are matched by their option combination and carried over
 * whole, so renaming an unrelated option or adding a colour does not wipe the
 * prices and SKUs someone already typed. A combination that no longer exists is
 * dropped — that is what removing an option value means — and this is why the
 * screen warns before it happens.
 */
export function buildVariantMatrix(
  options: readonly ProductOption[],
  existing: readonly ProductVariant[],
  defaults: { price: Money; newId: () => string },
): ProductVariant[] {
  const named = options.filter((option) => option.name.trim() !== '' && option.values.length > 0);
  if (named.length === 0) return [];

  if (named.length > MAX_OPTIONS) {
    throw new ProductInvariantError('options', `a product may have at most ${MAX_OPTIONS} options`);
  }

  for (const option of named) {
    const unique = new Set(option.values.map((value) => value.trim().toLowerCase()));
    if (unique.size !== option.values.length) {
      throw new ProductInvariantError('options', `"${option.name}" repeats a value`);
    }
  }

  const total = named.reduce((product, option) => product * option.values.length, 1);
  if (total > MAX_VARIANTS) {
    // Three options with ten values each is a thousand rows nobody will price by
    // hand. Refusing is kinder than generating them.
    throw new ProductInvariantError(
      'options',
      `these options make ${total} variants, more than the ${MAX_VARIANTS} allowed`,
    );
  }

  const names = named.map((option) => option.name);

  // Removing an option collapses several old variants onto one signature —
  // "S/Red" and "S/Blue" both become "S". The FIRST is kept rather than the
  // last: either choice loses a price, but first-wins is the one a merchant can
  // predict from the order on screen, and last-wins depends on iteration order
  // nobody sees.
  const bySignature = new Map<string, ProductVariant>();
  for (const variant of existing) {
    const key = signatureOf(names, variant.optionValues);
    if (!bySignature.has(key)) bySignature.set(key, variant);
  }

  const combinations = named.reduce<Record<string, string>[]>(
    (rows, option) =>
      rows.flatMap((row) => option.values.map((value) => ({ ...row, [option.name]: value }))),
    [{}],
  );

  return combinations.map((optionValues) => {
    const carried = bySignature.get(signatureOf(names, optionValues));
    if (carried) return { ...carried, optionValues };

    return {
      id: defaults.newId(),
      sku: null,
      optionValues,
      // A new combination inherits the product's price rather than zero: zero is
      // a real price, and a variant silently worth nothing is worse than one
      // that needs correcting.
      price: defaults.price,
      inventoryQuantity: 0,
    };
  });
}

function signatureOf(names: readonly string[], values: Readonly<Record<string, string>>): string {
  // A NUL separator, written as an escape: it cannot appear in an option
  // value, so two different combinations cannot collide into one key.
  return names.map((name) => values[name] ?? '').join('\u0000');
}

/**
 * Publishing is a state transition with rules, not an enum write (§36.2). A
 * draft with no price or an archived product cannot go live by accident.
 */
export function canPublish(product: Product): { ok: true } | { ok: false; reason: string } {
  if (product.status === 'archived') {
    return { ok: false, reason: 'Archived products must be unarchived before publishing.' };
  }
  if (product.title.trim().length === 0) {
    return { ok: false, reason: 'A product needs a title before it can be published.' };
  }
  if (product.price.amountMinor === 0n && product.variants.length === 0) {
    return { ok: false, reason: 'Set a price, or add variants with prices, before publishing.' };
  }
  return { ok: true };
}

const ALLOWED_TRANSITIONS: Readonly<Record<ProductStatus, readonly ProductStatus[]>> = {
  draft: ['active', 'archived'],
  active: ['draft', 'archived'],
  archived: ['draft'],
};

export function assertTransitionAllowed(from: ProductStatus, to: ProductStatus): void {
  if (from === to) return;
  if (!ALLOWED_TRANSITIONS[from].includes(to)) {
    throw new ProductInvariantError('status', `cannot move from ${from} to ${to}`);
  }
}

/** Total inventory across variants, or the product's own count when simple. */
export function totalInventory(product: Product): number {
  if (product.variants.length === 0) return 0;
  return product.variants.reduce((sum, variant) => sum + variant.inventoryQuantity, 0);
}

/**
 * Margin from cost and price, in basis points to avoid floating-point drift.
 * Returns null when cost is unknown — an unknown margin is not a zero margin.
 */
export function marginBasisPoints(product: Product): number | null {
  if (!product.costPerItem || product.price.amountMinor === 0n) return null;
  const profit = product.price.amountMinor - product.costPerItem.amountMinor;
  return Number((profit * 10_000n) / product.price.amountMinor);
}
