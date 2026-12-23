/**
 * Core · list-engine/dialect.ts
 * SQL dialect abstraction. The platform targets Postgres (ADR 0001 D7); MySQL /
 * MariaDB is a supported interim so development can proceed against the
 * available database. Everything dialect-specific lives here so the move back to
 * Postgres is a config change rather than a rewrite.
 *
 * IMPORTANT: dialects are not equivalent on security. Postgres enforces the
 * tenant boundary in the database through row-level security; MySQL has no such
 * mechanism, so on MySQL the boundary is enforced by the query guard in
 * core/tenant-context/query-guard.ts instead. See docs/adr/0002.
 * Layer: core.
 */

export type SqlDialectName = 'postgres' | 'mysql';

export interface SqlDialect {
  readonly name: SqlDialectName;
  /** True when the database itself can enforce tenant isolation. */
  readonly enforcesRowLevelSecurity: boolean;
  /** Renders the placeholder for the nth bound parameter (1-based). */
  placeholder(index: number): string;
  quoteIdentifier(name: string): string;
  /** Case-insensitive containment match. */
  caseInsensitiveLike(column: string, placeholder: string): string;
  /** Case-insensitive equality. */
  caseInsensitiveEquals(column: string, placeholder: string): string;
  countExpression(): string;

  // --- the Query Adapter's needs (ADR 0007 / §4.10) ------------------------
  //
  // Added here rather than in a parallel interface because §4.10 asks for ONE
  // place engine differences live, and both dialects already implement this
  // one. A second "QueryDialect" beside it would be two places to be right.

  /** The database's own clock. `CURRENT_TIMESTAMP(3)` is a MySQL spelling. */
  now(): string;
  /**
   * Whether an UPDATE or DELETE can hand back the rows it touched.
   *
   * Postgres can (`RETURNING`), MySQL cannot — which is why the platform reads
   * `affectedRows` and why a write that needs its result reads it explicitly.
   */
  readonly supportsReturning: boolean;
  /**
   * Whether every expression in a `SET` list sees the row as it was BEFORE the
   * update.
   *
   * Postgres: yes. MySQL: no — assignments are evaluated left to right and a
   * later one sees the new value of a column assigned earlier. That difference
   * destroyed gift-card balances (B26-002), so the adapter reads this flag and
   * orders the assignments itself rather than hoping an author knew.
   */
  readonly assignmentsSeeOldRow: boolean;
  /** Boolean literals, which MySQL spells as integers. */
  booleanLiteral(value: boolean): string;
  /**
   * The tail that turns an INSERT into an upsert, given the columns that
   * identify a conflict and the columns to overwrite.
   *
   * The two engines disagree completely here — `ON DUPLICATE KEY UPDATE col =
   * VALUES(col)` against `ON CONFLICT (a, b) DO UPDATE SET col = EXCLUDED.col`
   * — and they disagree in a way that is a SYNTAX error rather than a wrong
   * answer, which is why the SEO repository's upsert could not have run on
   * Postgres at all (B34-001, the same family as B33-001 and B33-004).
   *
   * MySQL ignores `conflict`: it upserts on whichever unique index the row
   * collides with. Postgres requires the target, so a caller must name it and
   * both engines then agree about which index is meant — an improvement on
   * MySQL's silence rather than a concession to Postgres.
   */
  upsertClause(conflict: readonly string[], update: readonly string[]): string;
  /** Keeps a row from changing while still letting others read and hold it. */
  readonly shareLock: string;
}

export const postgresDialect: SqlDialect = {
  name: 'postgres',
  enforcesRowLevelSecurity: true,
  placeholder: (index) => `$${index}`,
  quoteIdentifier: (name) => `"${name}"`,
  caseInsensitiveLike: (column, placeholder) => `${column} ILIKE ${placeholder}`,
  caseInsensitiveEquals: (column, placeholder) => `lower(${column}) = lower(${placeholder})`,
  countExpression: () => 'COUNT(*)::int',
  now: () => 'CURRENT_TIMESTAMP',
  shareLock: 'FOR SHARE',
  supportsReturning: true,
  assignmentsSeeOldRow: true,
  booleanLiteral: (value) => (value ? 'TRUE' : 'FALSE'),
  upsertClause: (conflict, update) =>
    ` ON CONFLICT (${conflict.map((name) => `"${name}"`).join(', ')}) DO UPDATE SET ` +
    update.map((name) => `"${name}" = EXCLUDED."${name}"`).join(', '),
};

export const mysqlDialect: SqlDialect = {
  name: 'mysql',
  enforcesRowLevelSecurity: false,
  placeholder: () => '?',
  quoteIdentifier: (name) => `\`${name}\``,
  /**
   * The default utf8mb4_general_ci collation is already case-insensitive, so a
   * plain comparison is both correct AND index-usable here. Wrapping the column
   * in lower() would silently disable every index on it.
   */
  caseInsensitiveLike: (column, placeholder) => `${column} LIKE ${placeholder}`,
  caseInsensitiveEquals: (column, placeholder) => `${column} = ${placeholder}`,
  countExpression: () => 'COUNT(*)',
  /**
   * Millisecond precision, explicitly. A bare `CURRENT_TIMESTAMP` on MySQL is
   * whole seconds, and every timestamp column on this platform is `(3)` — so
   * the default would silently truncate every `updated_at` the adapter writes.
   */
  now: () => 'CURRENT_TIMESTAMP(3)',
  // The one spelling MySQL and MariaDB both read.
  shareLock: 'LOCK IN SHARE MODE',
  supportsReturning: false,
  assignmentsSeeOldRow: false,
  booleanLiteral: (value) => (value ? '1' : '0'),
  /**
   * `conflict` is unused: MySQL upserts against whichever unique index the row
   * collides with and offers no way to name one. The caller still passes it,
   * because Postgres needs it and a signature that differed per engine would
   * put the difference back in the caller.
   */
  upsertClause: (_conflict, update) =>
    ' ON DUPLICATE KEY UPDATE ' +
    update.map((name) => `\`${name}\` = VALUES(\`${name}\`)`).join(', '),
};

const DIALECTS: Record<SqlDialectName, SqlDialect> = {
  postgres: postgresDialect,
  mysql: mysqlDialect,
};

export function dialectFor(name: SqlDialectName): SqlDialect {
  const dialect = DIALECTS[name];
  if (!dialect) throw new Error(`Unsupported SQL dialect "${name}"`);
  return dialect;
}
