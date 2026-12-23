/**
 * Core · http/generic-list.ts
 * The generic read surface. Every resource that declares `rest: true` gets a
 * list and a get endpoint from its declaration alone — the list engine already
 * works from a ResourceDefinition and a table name, so no per-entity repository
 * is needed to read.
 *
 * Writes are deliberately NOT generic: they go through a module's own service,
 * because that is where invariants, state transitions and events live. A generic
 * writer would be a way to bypass the domain (§13.1).
 * Layer: core/http.
 */

import {
  type Connection,
  type ListQuery,
  type ResourceDefinition,
  type StoreId,
} from '@deservefirst/contracts';

import { requireStoreContext } from '../tenant-context/request-context.store';
import { type SqlDialect } from '../list-engine/dialect';
import { ListEngine, type ListRefinement, type QueryExecutor } from '../list-engine';
import { Query } from '../query';
import { comparableColumnFor, physicalColumnsFor, snakeCase } from '../entity-toolkit/column-mapping';
import type { ModuleRegistry } from '../module-registry/registry';

export interface ResourceBinding {
  readonly moduleId: string;
  readonly resource: ResourceDefinition;
  readonly tableName: string;
}

/**
 * Maps every REST-exposed resource to its table, from the manifests. An entity
 * with no matching table is skipped rather than guessed at.
 *
 * So is an entity that does not live on the STORE boundary (**B82-018**). This
 * reader injects `store_id = ?` into every statement it builds, which is the
 * only reason it can be generic at all — and the manifests declare three
 * boundaries, not one. `users` and `partners` are `scope: 'platform'`;
 * `stores` and `business_entities` are `scope: 'organization'`. None of the
 * four carries a `store_id` column, so binding them produced
 * `Unknown column 'store_id' in 'WHERE'` on every list and get: six routes that
 * answered 500 from the day they were declared.
 *
 * Skipping is the fix rather than dropping the predicate, because dropping it
 * is worse than the 500. `users` has neither a `store_id` nor an
 * `organization_id` — a user is global and reached through `memberships` — so
 * an unscoped generic read would hand any session holding
 * `organization.users.read` every user row on the platform. A route that is
 * absent is honest; a route that quietly answers with another tenant's rows is
 * the defect this reader exists to make impossible.
 *
 * What the skipped resources already have is a hand-written surface that scopes
 * through the join the row actually hangs off: `GET /auth/organization/users`
 * answers from `memberships`, and the partner routes prove the caller works at
 * the partner before returning anything. Serving organisation-scoped resources
 * generically is a real gap and a bigger change — `compileListQuery` hardcodes
 * the store predicate too — so it is left to the list engine rather than
 * half-done here.
 */
export function bindResources(registry: ModuleRegistry): Map<string, ResourceBinding> {
  const bindings = new Map<string, ResourceBinding>();

  for (const entry of registry.enabled()) {
    const entities = new Map((entry.manifest.entities ?? []).map((entity) => [entity.name, entity]));

    for (const resource of entry.manifest.resources ?? []) {
      if (!resource.api.rest) continue;
      const entity = entities.get(resource.entity);
      if (!entity) continue;
      // `store` is the default, so an entity that says nothing is store-scoped.
      if ((entity.scope ?? 'store') !== 'store') continue;

      bindings.set(`${entry.manifest.id}:${resource.urlSegment}`, {
        moduleId: entry.manifest.id,
        resource,
        tableName: entity.tableName,
      });
    }
  }

  return bindings;
}

/**
 * How many distinct values one facet may offer.
 *
 * Past this a dropdown stops being a chooser, and the honest answer is search
 * rather than a longer list. The number is here rather than inline so the
 * decision is greppable.
 */
const MAX_FACET_VALUES = 200;

/** By `module:urlSegment`. */
export type ListRefinements = Readonly<Record<string, (query: ListQuery) => Promise<ListRefinement>>>;

export class GenericReader {
  private readonly listEngine: ListEngine;

  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect,
    /** Absent for a resource whose own fields say it all. */
    private readonly refinements: ListRefinements = {},
  ) {
    this.listEngine = new ListEngine(executor);
  }

  async list(binding: ResourceBinding, query: ListQuery): Promise<Connection<Record<string, unknown>>> {
    const refine = this.refinements[`${binding.moduleId}:${binding.resource.urlSegment}`];
    return this.listEngine.list({
      resource: binding.resource,
      tableName: binding.tableName,
      ...(refine ? await refine(query) : { query }),
      dialect: this.dialect,
    });
  }

  /**
   * The values a merchant may filter this resource by (**B28-STD-003** / §3.10 / R17).
   *
   * The Products list used to build its own vendor and type options from
   * `connection.nodes` — the rows on the CURRENT PAGE. That is wrong in two
   * ways, and the second is the one merchants hit:
   *
   *   · a catalogue longer than one page offers only the values that happen to
   *     be on it, so a vendor on page 3 is unreachable; and
   *   · once a filter is applied, the only rows left carry the value that was
   *     filtered for — so the chooser COLLAPSES to the thing already chosen and
   *     there is no way to switch vendors without clearing first.
   *
   * Measured on the seed store before this existed: unfiltered offered three
   * vendors, and filtering by one left exactly one on offer.
   *
   * So the values come from the store, not from the page, and deliberately NOT
   * from the current filter — a facet list that narrows as you use it is the
   * defect, not the feature. Counts are a separate question and are not
   * answered here: the storefront's faceting computes per-value counts with the
   * OTHER filters applied, which is a different and more expensive query, and
   * an admin chooser does not need it to be correct.
   */
  async facets(binding: ResourceBinding): Promise<Record<string, readonly string[]>> {
    requireStoreContext(`${binding.resource.name}.facets`);

    const facets: Record<string, readonly string[]> = {};

    for (const field of binding.resource.fields) {
      if (!field.filterable) continue;

      /**
       * An enum already knows its values, so asking the database would be both
       * slower and WRONG: a status nobody has used yet must still be offered,
       * or a merchant cannot find the empty state they are looking for.
       */
      if (field.type === 'enum') {
        facets[field.name] = [...(field.values ?? [])];
        continue;
      }

      /**
       * A string has to say it is a facet.
       *
       * Only strings are askable at all — booleans, dates and numbers are
       * toggles and ranges, and a distinct scan over them would offer a
       * merchant every timestamp in their catalogue. But `filterable` alone is
       * not enough: `title` is filterable and produced a dropdown holding every
       * product name on the first run of this endpoint. `facetable` is the
       * resource saying "these values are a short list worth choosing from".
       */
      if (field.type !== 'string' || !field.facetable) continue;

      const column = snakeCase(field.name);

      const rows = await new Query(this.executor, this.dialect, {
        storeScopedTables: [binding.tableName],
      })
        .table<Record<string, unknown>>(binding.tableName)
        .distinct()
        .select(column)
        .whereNotNull(column)
        .whereNull('deleted_at')
        .orderBy(column, 'ASC')
        /**
         * Bounded, and the bound is visible rather than silent. A store with
         * ten thousand vendors would otherwise send ten thousand options into a
         * dropdown; a merchant with more than this many needs search, which is
         * a different feature and is not pretended at here.
         */
        .limit(MAX_FACET_VALUES)
        .get();

      const values = rows
        .map((row) => String(row[column] ?? '').trim())
        .filter((value) => value !== '');

      if (values.length > 0) facets[field.name] = values;
    }

    return facets;
  }

  async get(binding: ResourceBinding, id: string): Promise<Record<string, unknown> | null> {
    requireStoreContext(`${binding.resource.name}.get`);

    // Project only the declared fields: a `SELECT *` would leak any column added
    // to the table but not to the resource, including internal ones.
    const columns = new Set([
      'id',
      'version',
      'handle',
      ...binding.resource.fields.flatMap(physicalColumnsFor),
    ]);

    /**
     * The table comes from the RESOURCE BINDING, so the scoped list is built
     * from it per call. Every entity this reader serves is store-scoped — that
     * is what makes it generic — and the adapter injects the tenant rather than
     * this method naming it.
     *
     * That sentence used to be an assumption; `bindResources` now enforces it,
     * which is what stopped `users` reaching this line and asking the database
     * for a `store_id` it has never had (**B82-018**).
     */
    return (
      (await new Query(this.executor, this.dialect, { storeScopedTables: [binding.tableName] })
        .table<Record<string, unknown>>(binding.tableName)
        .select(...columns)
        .where('id', id)
        .whereNull('deleted_at')
        .first()) ?? null
    );
  }
}

/**
 * Serialises a row for the wire using the resource's declared visibility.
 * Private and internal fields never leave the server (§26.4), and money is
 * emitted as an exact decimal string rather than a float.
 */
export function serializeRow(
  resource: ResourceDefinition,
  row: Record<string, unknown>,
): Record<string, unknown> {
  // Base-entity fields are part of every resource's contract whether or not the
  // author listed them. `version` especially: a client that cannot read it
  // cannot send it back, and optimistic concurrency stops working silently.
  const output: Record<string, unknown> = { id: row.id };
  if (row.version !== undefined) output.version = Number(row.version);
  if (row.handle !== undefined && row.handle !== null) output.handle = row.handle;

  for (const field of resource.fields) {
    if (field.name === 'id') continue;
    // The public surface is what a client may see; anything else is omitted.
    if (field.visibility === 'private' || field.visibility === 'internal') continue;

    if (field.type === 'money') {
      const amount = row[`${snakeCase(field.name)}_amount_minor`];
      const currency = row[`${snakeCase(field.name)}_currency`];
      output[field.name] =
        amount === null || amount === undefined
          ? null
          : { amount: toDecimal(String(amount), String(currency ?? 'USD')), currency: currency ?? 'USD' };
      continue;
    }

    const value = row[comparableColumnFor(field)];
    output[field.name] =
      field.type === 'boolean' && value !== null && value !== undefined
        ? Boolean(Number(value))
        : (value ?? null);
  }

  return output;
}

const ZERO_DECIMAL = new Set(['JPY', 'KRW', 'VND', 'CLP', 'ISK']);
const THREE_DECIMAL = new Set(['BHD', 'IQD', 'JOD', 'KWD', 'OMR', 'TND']);

/** Minor units to a decimal string, without ever creating a float. */
function toDecimal(amountMinor: string, currency: string): string {
  const exponent = ZERO_DECIMAL.has(currency) ? 0 : THREE_DECIMAL.has(currency) ? 3 : 2;
  if (exponent === 0) return amountMinor;

  const negative = amountMinor.startsWith('-');
  const digits = (negative ? amountMinor.slice(1) : amountMinor).padStart(exponent + 1, '0');
  const whole = digits.slice(0, digits.length - exponent);
  const fraction = digits.slice(digits.length - exponent);
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}
