/**
 * Core · tenant-context/data-source.ts
 * The shape of a pooled Postgres data source, as this platform needs it.
 *
 * **B36-005.** These four members used to come from `typeorm`, as a type-only
 * import in two files. Type-only, so nothing loaded it at runtime — and yet
 * `typeorm` was a declared PRODUCTION dependency of the API for the whole life
 * of the project, which is the thing R30 exists to prevent. Six hand-offs
 * asserted the opposite because the check was `pnpm why` run at the repo root,
 * where nothing is declared and so nothing is ever found.
 *
 * Declaring the shape here rather than depending on the package is not a
 * work-around. Nothing in the platform constructs a TypeORM DataSource; these
 * functions only ever receive one from the outside and duck-type it. What was
 * imported was a description of somebody else's object, and a description is
 * cheaper to write than to depend on: the dependency brought an entire ORM, a
 * decompressed footprint measured in megabytes, and a standing invitation to
 * use it for real.
 *
 * The members are exactly the ones the two callers touch. Widening this is a
 * decision somebody makes deliberately, which is the same property `SQL_LAYER`
 * gave the fitness exemption in Batch 35.
 * Layer: core/infrastructure.
 */

/** One borrowed connection. `query` and `release` are all that is patched. */
export interface PooledQueryRunner {
  query(query: string, parameters?: unknown[]): Promise<unknown>;
  release(): Promise<void>;
}

/**
 * A pool that hands out runners and knows which engine it speaks.
 *
 * `options.type` is read as a string rather than as a union of every driver
 * name: the only question asked of it is whether it is `'postgres'`, and
 * enumerating the drivers this platform does not support would be inventing a
 * list nobody maintains.
 */
export interface PooledDataSource {
  readonly options: { readonly type: string };
  createQueryRunner(mode?: 'master' | 'slave'): PooledQueryRunner;
  /**
   * A statement run without borrowing a runner first.
   *
   * The isolation check uses it — it asks Postgres about its own catalogue
   * (`pg_policies`, `pg_tables`) rather than about any tenant's rows, so there
   * is no context to apply and no runner to patch.
   */
  query(query: string, parameters?: unknown[]): Promise<unknown>;
}
