/**
 * Core · query/builder.ts
 * The fluent half of the Query Adapter (ADR 0007 / §4.10).
 *
 * A module says what it wants and the builder decides how to spell it. That is
 * the whole point: `CURRENT_TIMESTAMP(3)`, backticks, `?` versus `$1`, `ILIKE`
 * versus `LIKE` and MySQL's `SET` evaluation order are all engine facts, and
 * every one of them has already caused a live bug when a module knew about it.
 *
 * Two guarantees are structural rather than advisory.
 *
 * **Textual order is bind order.** Every fragment is compiled in the order it
 * appears in the finished statement — projection, joins, where, having, order,
 * limit — and each appends its values to the same binder as it goes. A caller
 * cannot get this wrong because a caller never writes a placeholder (B19-002).
 *
 * **Assignments see the row as it was.** MySQL evaluates a `SET` list left to
 * right and a later assignment sees the NEW value of a column assigned earlier;
 * Postgres evaluates every assignment against the old row. `update()` sorts the
 * assignments so both dialects agree on Postgres's answer, and refuses a cycle
 * rather than picking one silently (B26-002).
 * Layer: core/query.
 */

import { Binder, writerFor, type BoundStatement } from '../database/bind';
import type { QueryExecutor } from '../list-engine';
import type { SqlDialect } from '../list-engine/dialect';

import {
  and,
  col,
  quoteColumn,
  compare,
  contains,
  inList,
  isNotNull,
  isNull,
  valueOf,
  type Aliased,
  type CompileContext,
  type ComparisonOperator,
  type Condition,
  type Expression,
  type Valued,
} from './expression';

/** What the builder needs to reach the database. Guarded, always. */
export interface QueryRunner extends QueryExecutor {
  execute?(sql: string, parameters: readonly unknown[]): Promise<{ affectedRows: number }>;
}

type Projection = string | Expression | Aliased;

const isAliased = (value: Projection): value is Aliased =>
  typeof value === 'object' && value !== null && 'alias' in value;

const isExpression = (value: Projection): value is Expression =>
  typeof value === 'object' && value !== null && 'compile' in value;

interface Join {
  readonly kind: 'INNER' | 'LEFT';
  readonly table: string;
  readonly alias?: string;
  readonly on: Condition;
}

interface Ordering {
  readonly column: string;
  readonly direction: 'ASC' | 'DESC';
  /** A projection alias, which must not be qualified with the table alias. */
  readonly isAlias?: boolean;
  /** An expression to order by — `COALESCE(price, 0)`, say. */
  readonly expression?: Expression;
}

/**
 * A statement under construction.
 *
 * Immutable-ish by convention: each method returns `this` for readability, and
 * a builder is used once and thrown away. Reusing one across two queries is not
 * supported and would share a binder, which is exactly the bug class above.
 */
export class TableQuery<TRow extends Record<string, unknown> = Record<string, unknown>> {
  private readonly projections: Projection[] = [];
  private readonly conditions: Condition[] = [];
  private readonly havingConditions: Condition[] = [];
  private readonly joins: Join[] = [];
  private readonly groupings: string[] = [];
  private readonly groupExpressions: Expression[] = [];
  private readonly orderings: Ordering[] = [];
  private limitTo: number | null = null;
  private offsetBy: number | null = null;
  private distinctRows = false;
  private held: 'update' | 'share' | null = null;
  /** The tenant this query is confined to, if its table is scoped. */
  private scope: { readonly column: string; readonly value: string } | null = null;
  private joinScope: ((table: string) => { readonly column: string; readonly value: string } | null) | null = null;

  constructor(
    private readonly runner: QueryRunner,
    private readonly dialect: SqlDialect,
    private readonly table: string,
    private readonly alias?: string,
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  /** Qualifies bare columns with this query's alias, when it has one. */
  private get qualify(): ((column: string) => string) | undefined {
    const alias = this.alias;
    if (!alias) return undefined;
    return (column) =>
      column.includes('.')
        ? column
            .split('.')
            .map((part) => this.q(part))
            .join('.')
        : `${this.q(alias)}.${this.q(column)}`;
  }

  private context(bind: Binder): CompileContext {
    return { dialect: this.dialect, bind, qualify: this.qualify };
  }

  /**
   * Confines every statement this builder produces to one tenant.
   *
   * Called by `Query.table()`, never by a module. It is not the same thing as
   * `where('store_id', …)`: a WHERE constrains a read, an update and a delete,
   * and does **nothing at all** for an INSERT — which has no WHERE. That was a
   * real hole: the first repository migrated onto the adapter tried to insert a
   * checkout and the row simply had no tenant on it. The QueryGuard refused the
   * statement, which is the system working, but the adapter should not have
   * produced it. So the scope is held here and applied in whichever form the
   * statement needs.
   */
  scopedBy(column: string, value: string): this {
    this.scope = { column, value };
    this.where(column, value);
    return this;
  }

  /**
   * Confines what is joined, by the same rule as the table it is joined to.
   *
   * Called by `Query.table()`. In the ON and not the WHERE, so that a left join
   * still answers for the row that has nothing on the other side.
   */
  joinsScopedBy(scopeOf: (table: string) => { readonly column: string; readonly value: string } | null): this {
    this.joinScope = scopeOf;
    return this;
  }

  private confined(table: string, on: Condition, alias: string | undefined): Condition {
    const scope = this.joinScope?.(table);
    return scope ? and(compare(col(`${alias ?? table}.${scope.column}`), '=', scope.value), on) : on;
  }

  // --- shaping ------------------------------------------------------------

  select(...projections: readonly Projection[]): this {
    this.projections.push(...projections);
    return this;
  }

  distinct(): this {
    this.distinctRows = true;
    return this;
  }

  /** `where('status', 'active')` or `where('value', '>=', 10)`. */
  where(column: string, operator: ComparisonOperator | Valued, value?: Valued): this {
    const hasOperator = value !== undefined;
    this.conditions.push(
      hasOperator
        ? compare(col(column), operator as ComparisonOperator, value as Valued)
        : compare(col(column), '=', operator as Valued),
    );
    return this;
  }

  /** An arbitrary condition, for anything the shorthands do not cover. */
  whereCondition(condition: Condition): this {
    this.conditions.push(condition);
    return this;
  }

  whereIn(column: string, values: readonly Valued[]): this {
    this.conditions.push(inList(col(column), values));
    return this;
  }

  whereNull(column: string): this {
    this.conditions.push(isNull(col(column)));
    return this;
  }

  whereNotNull(column: string): this {
    this.conditions.push(isNotNull(col(column)));
    return this;
  }

  /** Case-insensitive containment, spelled by the dialect. */
  whereContains(column: string, term: string): this {
    this.conditions.push(contains(column, term));
    return this;
  }

  join(table: string, on: Condition, alias?: string): this {
    this.joins.push({ kind: 'INNER', table, alias, on: this.confined(table, on, alias) });
    return this;
  }

  leftJoin(table: string, on: Condition, alias?: string): this {
    this.joins.push({ kind: 'LEFT', table, alias, on: this.confined(table, on, alias) });
    return this;
  }

  groupBy(...columns: readonly string[]): this {
    this.groupings.push(...columns);
    return this;
  }

  /**
   * Groups by an expression.
   *
   * A facet groups on `COALESCE(vendor, '')` — the same expression it projects,
   * because grouping on the raw column would split "no vendor" from the empty
   * string and offer a shopper two facets that mean the same thing.
   */
  groupByExpression(expression: Expression): this {
    this.groupExpressions.push(expression);
    return this;
  }

  having(condition: Condition): this {
    this.havingConditions.push(condition);
    return this;
  }

  orderBy(column: string, direction: 'ASC' | 'DESC' = 'ASC'): this {
    this.orderings.push({ column, direction });
    return this;
  }

  /**
   * Orders by a PROJECTION alias rather than a column.
   *
   * `orderBy` qualifies a bare name with the query's table alias, which is
   * right for a column and wrong for a computed one: a recommendation ranking
   * selected `AS rank_order` would be ordered by `p.rank_order`, a column that
   * does not exist. Naming the two cases apart is cheaper than a rule about
   * when qualification applies.
   */
  orderByAlias(alias: string, direction: 'ASC' | 'DESC' = 'ASC'): this {
    this.orderings.push({ column: alias, direction, isAlias: true });
    return this;
  }

  /**
   * Orders by an expression.
   *
   * "Price, low to high" has to sort on `COALESCE(price, 0)` — a product with
   * no price is not dearer than every product that has one — and that is a
   * value, not a column name.
   */
  orderByExpression(expression: Expression, direction: 'ASC' | 'DESC' = 'ASC'): this {
    this.orderings.push({ column: '', direction, expression });
    return this;
  }

  limit(rows: number): this {
    this.limitTo = rows;
    return this;
  }

  offset(rows: number): this {
    this.offsetBy = rows;
    return this;
  }

  /**
   * Keeps the rows from changing until the transaction ends, and reads them as
   * they are now rather than as they were when it began.
   */
  forUpdate(): this {
    this.held = 'update';
    return this;
  }

  /** The same, for any number of transactions at once. */
  forShare(): this {
    this.held = 'share';
    return this;
  }

  // --- compiling ----------------------------------------------------------

  /**
   * The finished SELECT, with its parameters in textual order.
   *
   * Public because tests assert on it and because a reader debugging a query
   * should be able to see it without a database — not because callers should
   * run it themselves.
   */
  toSelect(): BoundStatement {
    const bind = new Binder(this.dialect);
    return bind.finish(this.compileInto(this.context(bind)));
  }

  /**
   * Renders this SELECT into somebody else's binder.
   *
   * What makes a subquery safe. A nested statement compiled with its own binder
   * would collect its values separately, and on MySQL — where every placeholder
   * is positional — the outer and inner lists would interleave in the wrong
   * order. Sharing the context means there is one binder and one order, which
   * is the same guarantee the top-level statement already has.
   *
   * Only the binder is shared. A bare column is this statement's own: under the
   * outer one's alias, the tenant predicate confined the outer table a second
   * time and this one not at all.
   */
  compileInto(outer: CompileContext): string {
    const context: CompileContext = { ...outer, qualify: this.qualify };

    // Compiled in the order the finished statement reads. This ordering IS the
    // guarantee that bind order matches textual order.
    const projection =
      this.projections.length === 0
        ? '*'
        : this.projections
            .map((entry) => {
              if (typeof entry === 'string') {
                return this.qualify ? this.qualify(entry) : quoteColumn(this.dialect, entry);
              }
              if (isAliased(entry)) {
                return `${entry.expression.compile(context)} AS ${this.q(entry.alias)}`;
              }
              return entry.compile(context);
            })
            .join(', ');

    let sql = `SELECT ${this.distinctRows ? 'DISTINCT ' : ''}${projection} FROM ${this.q(this.table)}`;
    if (this.alias) sql += ` ${this.q(this.alias)}`;

    for (const entry of this.joins) {
      sql += ` ${entry.kind} JOIN ${this.q(entry.table)}`;
      if (entry.alias) sql += ` ${this.q(entry.alias)}`;
      sql += ` ON ${entry.on.compile(context)}`;
    }

    if (this.conditions.length > 0) sql += ` WHERE ${and(...this.conditions).compile(context)}`;

    const grouped = [
      ...this.groupings.map((column) =>
        this.qualify ? this.qualify(column) : quoteColumn(this.dialect, column),
      ),
      ...this.groupExpressions.map((expression) => expression.compile(context)),
    ];
    if (grouped.length > 0) sql += ` GROUP BY ${grouped.join(', ')}`;

    if (this.havingConditions.length > 0) {
      sql += ` HAVING ${and(...this.havingConditions).compile(context)}`;
    }

    if (this.orderings.length > 0) {
      const ordered = this.orderings
        .map(
          (entry) =>
            `${
              entry.expression
                ? entry.expression.compile(context)
                : entry.isAlias
                  ? this.q(entry.column)
                  : this.qualify
                    ? this.qualify(entry.column)
                    : quoteColumn(this.dialect, entry.column)
            } ${entry.direction}`,
        )
        .join(', ');
      sql += ` ORDER BY ${ordered}`;
    }

    /**
     * Bound, not interpolated.
     *
     * A limit is a number the application chose rather than a user string, so
     * inlining it would probably be safe — "probably safe" is how the other
     * interpolation gets written later, and the cost of binding it is nothing.
     */
    if (this.limitTo !== null) sql += ` LIMIT ${context.bind.add(this.limitTo)}`;
    if (this.offsetBy !== null) sql += ` OFFSET ${context.bind.add(this.offsetBy)}`;
    // Both engines want it last.
    if (this.held) sql += ` ${this.held === 'update' ? 'FOR UPDATE' : this.dialect.shareLock}`;

    return sql;
  }

  async get(): Promise<TRow[]> {
    const statement = this.toSelect();
    return this.runner.query<TRow>(statement.sql, statement.parameters);
  }

  async first(): Promise<TRow | null> {
    const rows = await this.limit(1).get();
    return rows[0] ?? null;
  }

  /**
   * The finished COUNT, with its parameters.
   *
   * Built from the same conditions rather than sliced out of the SELECT's text.
   * The list compiler used to search its own compiled SQL for `WHERE` and
   * `ORDER BY` and take what lay between them, which is correct exactly as long
   * as nothing about the statement's shape ever changes.
   */
  toCount(alias = 'n'): BoundStatement {
    const bind = new Binder(this.dialect);
    const context = this.context(bind);

    let sql = `SELECT ${this.dialect.countExpression()} AS ${this.q(alias)} FROM ${this.q(this.table)}`;
    if (this.alias) sql += ` ${this.q(this.alias)}`;
    for (const entry of this.joins) {
      sql += ` ${entry.kind} JOIN ${this.q(entry.table)}`;
      if (entry.alias) sql += ` ${this.q(entry.alias)}`;
      sql += ` ON ${entry.on.compile(context)}`;
    }
    if (this.conditions.length > 0) sql += ` WHERE ${and(...this.conditions).compile(context)}`;

    return bind.finish(sql);
  }

  /** How many rows match, without projecting any of them. */
  async count(): Promise<number> {
    const statement = this.toCount();
    const rows = await this.runner.query<{ n: number | string }>(
      statement.sql,
      statement.parameters,
    );
    return Number(rows[0]?.n ?? 0);
  }

  // --- writes -------------------------------------------------------------

  /**
   * The finished UPDATE.
   *
   * The assignment ORDER is the part to read. See `orderAssignments`.
   */
  toUpdate(assignments: Readonly<Record<string, Valued>>): BoundStatement {
    const entries = Object.entries(assignments).map(([column, value]) => ({
      column,
      expression: valueOf(value),
    }));

    if (entries.length === 0) {
      throw new QueryAdapterError('An update needs at least one assignment.');
    }
    /**
     * A WHERE is required, not optional.
     *
     * An UPDATE with no predicate rewrites every row in the table, and the
     * cost of forgetting one is not recoverable. A caller that genuinely means
     * every row says so with an explicit always-true condition.
     */
    if (this.conditions.length === 0) {
      throw new QueryAdapterError(
        `Refusing to update every row of "${this.table}". Add a condition, or say so explicitly.`,
      );
    }

    const ordered = orderAssignments(entries, this.dialect, this.table);

    const bind = new Binder(this.dialect);
    const context = this.context(bind);

    const sets = ordered
      .map((entry) => `${this.q(entry.column)} = ${entry.expression.compile(context)}`)
      .join(', ');

    const sql =
      `UPDATE ${this.q(this.table)} SET ${sets}` +
      ` WHERE ${and(...this.conditions).compile(context)}`;

    return bind.finish(sql);
  }

  /** Runs the update and reports how many rows it touched. */
  async update(assignments: Readonly<Record<string, Valued>>): Promise<number> {
    const statement = this.toUpdate(assignments);
    const writer = writerFor(this.runner, `updating ${this.table}`);
    const { affectedRows } = await writer.execute(statement.sql, statement.parameters);
    return affectedRows;
  }

  /**
   * An INSERT that overwrites the named columns when the row already exists.
   *
   * `conflict` names the columns of the unique index this upserts against.
   * Postgres requires it; MySQL ignores it and takes whichever index the row
   * collides with. Passing it on both engines is deliberate: it makes the
   * caller state which uniqueness they mean, which MySQL never asked for and
   * which is the thing a reader needs in order to check the statement.
   *
   * `update` defaults to every column except the conflict target and `id` —
   * overwriting either would be rewriting the identity of the row you matched.
   */
  toUpsert(
    rows: readonly Readonly<Record<string, Valued>>[],
    options: { readonly conflict: readonly string[]; readonly update?: readonly string[] },
  ): BoundStatement {
    const base = this.toInsert(rows);
    const columns = Object.keys(rows[0] as Record<string, Valued>);
    const scopeColumn = this.scope?.column;

    const update =
      options.update ??
      columns.filter(
        (column) =>
          column !== 'id' && column !== scopeColumn && !options.conflict.includes(column),
      );

    if (update.length === 0) {
      throw new QueryAdapterError(
        `An upsert on "${this.table}" would update nothing — every column is either the ` +
          'identity or part of the conflict target. Use `insert` if a duplicate should fail.',
      );
    }

    return {
      sql: base.sql + this.dialect.upsertClause(options.conflict, update),
      parameters: base.parameters,
    };
  }

  /** Runs the upsert and reports the rows it touched. */
  async upsert(
    rows: readonly Readonly<Record<string, Valued>>[],
    options: { readonly conflict: readonly string[]; readonly update?: readonly string[] },
  ): Promise<number> {
    const statement = this.toUpsert(rows, options);
    const writer = writerFor(this.runner, `upserting into ${this.table}`);
    const { affectedRows } = await writer.execute(statement.sql, statement.parameters);
    return affectedRows;
  }

  toInsert(rows: readonly Readonly<Record<string, Valued>>[]): BoundStatement {
    if (rows.length === 0) throw new QueryAdapterError('An insert needs at least one row.');

    /**
     * Every row must name the same columns.
     *
     * A multi-row insert where the second row omits a key would otherwise
     * shift values into the wrong columns — silently, because the counts still
     * match. Checked here rather than trusted.
     */
    /**
     * The tenant goes into the VALUES, because an INSERT has no WHERE.
     *
     * A caller that names the scope column itself must name the SAME tenant:
     * anything else is a write aimed at another shop, and quietly overwriting
     * it would hide that rather than stop it.
     */
    const scoped = this.scope
      ? rows.map((row) => {
          const given = row[this.scope!.column];
          if (given !== undefined && given !== this.scope!.value) {
            throw new QueryAdapterError(
              `This insert sets "${this.scope!.column}" to a different tenant than the one in ` +
                `context. A row belongs to the caller's ${this.scope!.column}, not to one chosen ` +
                'by the caller.',
            );
          }
          return { ...row, [this.scope!.column]: this.scope!.value };
        })
      : rows;

    const columns = Object.keys(scoped[0] as Record<string, Valued>);
    for (const row of scoped) {
      const keys = Object.keys(row);
      const same = keys.length === columns.length && keys.every((key) => columns.includes(key));
      if (!same) {
        throw new QueryAdapterError(
          'Every row in one insert must set the same columns, or the values land in the wrong ones.',
        );
      }
    }

    const bind = new Binder(this.dialect);
    const context = this.context(bind);

    const tuples = scoped
      .map(
        (row) =>
          `(${columns.map((column) => valueOf(row[column] as Valued).compile(context)).join(', ')})`,
      )
      .join(', ');

    const sql =
      `INSERT INTO ${this.q(this.table)} (${columns.map((column) => this.q(column)).join(', ')})` +
      ` VALUES ${tuples}`;

    return bind.finish(sql);
  }

  async insert(rows: readonly Readonly<Record<string, Valued>>[]): Promise<number> {
    const statement = this.toInsert(rows);
    const writer = writerFor(this.runner, `inserting into ${this.table}`);
    const { affectedRows } = await writer.execute(statement.sql, statement.parameters);
    return affectedRows;
  }

  toDelete(): BoundStatement {
    if (this.conditions.length === 0) {
      throw new QueryAdapterError(
        `Refusing to delete every row of "${this.table}". Add a condition.`,
      );
    }
    const bind = new Binder(this.dialect);
    const context = this.context(bind);
    const sql =
      `DELETE FROM ${this.q(this.table)} WHERE ${and(...this.conditions).compile(context)}`;
    return bind.finish(sql);
  }

  /** A hard delete. Soft delete is `update({ deleted_at: now() })`. */
  async delete(): Promise<number> {
    const statement = this.toDelete();
    const writer = writerFor(this.runner, `deleting from ${this.table}`);
    const { affectedRows } = await writer.execute(statement.sql, statement.parameters);
    return affectedRows;
  }
}

export class QueryAdapterError extends Error {
  readonly status = 500;
  constructor(detail: string) {
    super(detail);
    this.name = 'QueryAdapterError';
  }
}

/**
 * Orders a `SET` list so every assignment sees the PRE-UPDATE row.
 *
 * This function is the reason the adapter exists.
 *
 * Postgres evaluates every assignment against the old row. MySQL evaluates them
 * left to right, and a later assignment sees the NEW value of a column assigned
 * earlier. The same statement therefore means two different things, and the
 * difference is invisible until somebody's money is wrong: B26-002 marked a
 * gift card `used` with £40 still on it, because a status derived from
 * `balance_minor - ?` was evaluated after the balance had already been reduced.
 *
 * Rather than ask every author to know that, the adapter emits assignments in
 * dependency order — anything that READS a column comes before the assignment
 * that WRITES it — so MySQL produces Postgres's answer.
 *
 * A cycle is refused. If A reads B while writing A, and B reads A while writing
 * B, no ordering satisfies both; picking one silently is precisely the failure
 * this prevents, so the caller is told which two columns disagree.
 */
export function orderAssignments(
  entries: readonly { column: string; expression: Expression }[],
  dialect: SqlDialect,
  table: string,
): readonly { column: string; expression: Expression }[] {
  // On a dialect that already sees the old row, the written order is the
  // author's and carries no meaning worth changing.
  if (dialect.assignmentsSeeOldRow) return entries;

  const written = new Set(entries.map((entry) => entry.column));
  const byColumn = new Map(entries.map((entry) => [entry.column, entry]));

  /** Which written columns each assignment depends on being un-touched. */
  const dependsOn = new Map<string, string[]>();
  for (const entry of entries) {
    dependsOn.set(
      entry.column,
      entry.expression.reads.filter((read) => written.has(read) && read !== entry.column),
    );
  }

  const ordered: { column: string; expression: Expression }[] = [];
  const state = new Map<string, 'visiting' | 'done'>();

  const visit = (column: string, trail: readonly string[]): void => {
    const mark = state.get(column);
    if (mark === 'done') return;
    if (mark === 'visiting') {
      throw new QueryAdapterError(
        `These assignments to "${table}" depend on each other in a circle: ` +
          `${[...trail, column].join(' → ')}. No order can give both the pre-update value, ` +
          'so express one of them from a value the statement does not also write.',
      );
    }

    state.set(column, 'visiting');
    // Anything that reads THIS column must be written after it is read, so the
    // readers are emitted first — hence: visit those, then place this one.
    for (const [other, reads] of dependsOn) {
      if (other !== column && reads.includes(column)) visit(other, [...trail, column]);
    }
    state.set(column, 'done');
    ordered.push(byColumn.get(column) as { column: string; expression: Expression });
  };

  for (const entry of entries) visit(entry.column, []);
  return ordered;
}
