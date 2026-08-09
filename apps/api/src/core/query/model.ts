/**
 * Core · query/model.ts
 * Mass assignment, with an allow-list (ADR 0007 / §4.10).
 *
 * The discipline Eloquent calls fillable/guarded, for the reason Eloquent has
 * it: a create or update path that spreads a request body into a row lets a
 * caller set any column the table has. On this platform that includes
 * `store_id`, `organization_id`, `version` and `id` — a tenant, a concurrency
 * token and an identity — so the failure is not "unexpected field saved", it is
 * a request writing itself into another shop.
 *
 * Two rules:
 *
 * **A model declares `fillable` (allow-list) or `guarded` (deny-list).** An
 * allow-list is preferred and is what the pilots use; a deny-list exists
 * because some tables are genuinely "everything except these three".
 *
 * **Some columns are always guarded, whatever a model says.** Identity, tenancy
 * and the version token are never fillable, because there is no legitimate
 * caller-supplied value for them and the cost of one slipping through is not
 * proportionate to the convenience.
 * Layer: core/query.
 */

import { QueryAdapterError } from './builder';
import type { Valued } from './expression';

/**
 * Never accepted from a caller, on any model.
 *
 * `id` and the tenant columns are the platform's to decide. `version` is the
 * optimistic-concurrency token — a caller that could set it could claim to have
 * read a row it never read. `created_at` / `deleted_at` are facts about what
 * happened, not fields.
 */
export const ALWAYS_GUARDED: readonly string[] = [
  'id',
  'store_id',
  'organization_id',
  'version',
  'created_at',
  'deleted_at',
];

export interface ModelSpec {
  readonly table: string;
  /** Columns a caller MAY set. Preferred. */
  readonly fillable?: readonly string[];
  /** Columns a caller may NOT set, when everything else is acceptable. */
  readonly guarded?: readonly string[];
}

/**
 * Filters an attribute bag down to what this model accepts.
 *
 * Returns the kept attributes and the rejected keys. Both, because silently
 * dropping a key a caller believed in is its own bug — an API that accepts
 * `{ storeId }` and ignores it looks like it worked.
 */
export function applyMassAssignment(
  spec: ModelSpec,
  attributes: Readonly<Record<string, Valued>>,
): { readonly accepted: Record<string, Valued>; readonly rejected: readonly string[] } {
  if (!spec.fillable && !spec.guarded) {
    throw new QueryAdapterError(
      `Model "${spec.table}" declares neither fillable nor guarded columns. ` +
        'One of them is required — a model that accepts anything is how a request sets its own tenant.',
    );
  }
  if (spec.fillable && spec.guarded) {
    throw new QueryAdapterError(
      `Model "${spec.table}" declares both fillable and guarded columns, so which one wins is a guess.`,
    );
  }

  const accepted: Record<string, Valued> = {};
  const rejected: string[] = [];

  for (const [key, value] of Object.entries(attributes)) {
    if (ALWAYS_GUARDED.includes(key)) {
      rejected.push(key);
      continue;
    }
    const allowed = spec.fillable
      ? spec.fillable.includes(key)
      : !(spec.guarded as readonly string[]).includes(key);

    if (allowed) accepted[key] = value;
    else rejected.push(key);
  }

  return { accepted, rejected };
}

/**
 * The same filter, but refusing rather than dropping.
 *
 * For paths where a rejected key means the caller misunderstood something and
 * should be told — an API body, typically — rather than paths that are
 * deliberately lenient about extra keys.
 */
export function assertAssignable(
  spec: ModelSpec,
  attributes: Readonly<Record<string, Valued>>,
): Record<string, Valued> {
  const { accepted, rejected } = applyMassAssignment(spec, attributes);
  if (rejected.length > 0) {
    throw new QueryAdapterError(
      `"${rejected.join('", "')}" cannot be set on ${spec.table}. ` +
        'Identity, tenancy and the version token are decided by the platform.',
    );
  }
  return accepted;
}
