/**
 * Core · query/expression.ts
 * The things a module may say about a value, without saying SQL.
 *
 * This is the vocabulary half of the Query Adapter (ADR 0007). A repository
 * that wants `balance_minor - 500` must be able to express it, or it will reach
 * for a string and the whole exercise is pointless — so subtraction, addition,
 * `CASE`, `COUNT`, `now()` and column references are all values here.
 *
 * Two properties every expression carries, and both exist because of bugs:
 *
 * **`reads`** — which columns this expression looks at. The update compiler
 * uses it to guarantee that every assignment sees the row as it was BEFORE the
 * update, on both dialects. That is B26-002's whole class: MySQL evaluates a
 * `SET` list left to right and Postgres does not.
 *
 * **Values are bound, never rendered.** An expression compiles by APPENDING to
 * a binder as its text is written, so textual order and bind order are the same
 * thing by construction — B19-002's whole class.
 * Layer: core/query.
 */

import type { Binder } from '../database/bind';
import type { SqlDialect } from '../list-engine/dialect';

/** What an expression needs to render itself. */
export interface CompileContext {
  readonly dialect: SqlDialect;
  readonly bind: Binder;
  /** Qualifies a bare column, e.g. with a table alias. */
  readonly qualify?: (column: string) => string;
}

export interface Expression {
  /** Renders to SQL, appending any values to the binder in textual order. */
  compile(context: CompileContext): string;
  /** Columns this expression READS. Empty for a literal. */
  readonly reads: readonly string[];
}

const isExpression = (value: unknown): value is Expression =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Expression).compile === 'function';

/** Anything a module may pass where a value is expected. */
export type Valued = Expression | string | number | boolean | Date | null;

/**
 * Turns a plain value into a bound parameter, or passes an expression through.
 *
 * The single funnel every value goes through, which is what makes "user input
 * is never concatenated" a property of the adapter rather than a habit.
 */
export function valueOf(value: Valued): Expression {
  if (isExpression(value)) return value;
  return {
    reads: [],
    compile: ({ bind }) => bind.add(value),
  };
}

/**
 * Quotes a column reference, one part at a time.
 *
 * `customers.id` is TWO identifiers, and quoting it whole produces
 * `"customers.id"` — a single column with a dot in its name, which does not
 * exist. That renders as valid SQL and fails at the database with "unknown
 * column", a long way from the call that wrote it.
 */
export function quoteColumn(dialect: SqlDialect, name: string): string {
  return name
    .split('.')
    .map((part) => dialect.quoteIdentifier(part))
    .join('.');
}

/**
 * Every column of a table, optionally one alias's.
 *
 * `star('s')` is `s.*`. Present because a join that projects one side whole and
 * names a few columns from the other is a real and common shape, and without it
 * a caller has to list forty columns or drop back to a string.
 *
 * `reads` is empty on purpose: a star reads everything, so claiming a specific
 * column would be a lie the assignment-ordering rule then acts on.
 */
export function star(alias?: string): Expression {
  return {
    reads: [],
    compile: ({ dialect }) => (alias ? `${dialect.quoteIdentifier(alias)}.*` : '*'),
  };
}

/** A column reference. Quoted by the dialect, qualified if the query says so. */
export function col(name: string): Expression {
  return {
    reads: [name],
    compile: ({ dialect, qualify }) =>
      qualify ? qualify(name) : quoteColumn(dialect, name),
  };
}

/**
 * The database's own clock.
 *
 * `CURRENT_TIMESTAMP(3)` is a MySQL spelling and appears in module code today;
 * this is how it stops. Deliberately the database's clock rather than the
 * application's: two servers with drifting clocks writing `updated_at` is a
 * timeline nobody can order.
 */
export function now(): Expression {
  return { reads: [], compile: ({ dialect }) => dialect.now() };
}

/** Arithmetic, so a balance can move without a module writing SQL. */
function binary(operator: string, left: Valued, right: Valued): Expression {
  const a = valueOf(left);
  const b = valueOf(right);
  return {
    reads: [...a.reads, ...b.reads],
    // Parenthesised: `a - b * c` is not what somebody composing these means.
    compile: (context) => `(${a.compile(context)} ${operator} ${b.compile(context)})`,
  };
}

export const add = (left: Valued, right: Valued): Expression => binary('+', left, right);
export const sub = (left: Valued, right: Valued): Expression => binary('-', left, right);
export const mul = (left: Valued, right: Valued): Expression => binary('*', left, right);

/**
 * A conditional value.
 *
 * Present because deriving one column from another is exactly where the
 * dialects disagree, and a module that cannot express a CASE will express it
 * as a string instead.
 */
export function caseWhen(
  branches: readonly { when: Condition; then: Valued }[],
  fallback: Valued,
): Expression {
  const otherwise = valueOf(fallback);
  return {
    reads: [
      ...branches.flatMap((branch) => [...branch.when.reads, ...valueOf(branch.then).reads]),
      ...otherwise.reads,
    ],
    compile: (context) => {
      // Branches first, in order, so the binder collects their values in the
      // order they are written — the fallback's value comes last because that
      // is where it appears.
      const rendered = branches
        .map(
          (branch) =>
            `WHEN ${branch.when.compile(context)} THEN ${valueOf(branch.then).compile(context)}`,
        )
        .join(' ');
      return `CASE ${rendered} ELSE ${otherwise.compile(context)} END`;
    },
  };
}

// --- conditions -------------------------------------------------------------

/** A boolean expression. Same contract, named apart so intent reads. */
export interface Condition {
  compile(context: CompileContext): string;
  readonly reads: readonly string[];
}

export type ComparisonOperator = '=' | '<>' | '<' | '<=' | '>' | '>=';

export function compare(left: Valued, operator: ComparisonOperator, right: Valued): Condition {
  const a = valueOf(left);
  const b = valueOf(right);

  return {
    reads: [...a.reads, ...b.reads],
    compile: (context) => {
      /**
       * `= NULL` is never true, in any dialect, and is one of the quietest
       * wrong answers in SQL — a filter that matches nothing and reports it as
       * "no results" rather than as a mistake. Rewritten rather than refused,
       * because comparing to null is a reasonable thing for a caller to do.
       */
      if (right === null && (operator === '=' || operator === '<>')) {
        return `${a.compile(context)} IS ${operator === '=' ? '' : 'NOT '}NULL`;
      }
      return `${a.compile(context)} ${operator} ${b.compile(context)}`;
    },
  };
}

/**
 * The same characters, not only equal ones. MySQL's collation reads é as e and
 * か as が; an address has to be the one that was asked for. Postgres compares
 * so already. The plain comparison stays beside it, because it uses the index.
 */
export function exactly(column: string, value: string): Condition {
  const equal = compare(col(column), '=', value);
  // eslint-disable-next-line no-control-regex
  if (/^[\u0000-\u007f]*$/.test(value)) return equal;
  const inner = col(column);
  return {
    reads: equal.reads,
    compile: (context) =>
      context.dialect.name === 'mysql'
        ? `(${equal.compile(context)} AND CAST(${inner.compile(context)} AS BINARY) = CAST(${context.bind.add(value)} AS BINARY))`
        : equal.compile(context),
  };
}

export const isNull = (column: Valued): Condition => compare(column, '=', null);
export const isNotNull = (column: Valued): Condition => compare(column, '<>', null);

export function inList(left: Valued, values: readonly Valued[]): Condition {
  const target = valueOf(left);
  return {
    reads: [...target.reads, ...values.flatMap((value) => valueOf(value).reads)],
    compile: (context) => {
      /**
       * An empty list is `FALSE`, not a syntax error and not "everything".
       *
       * `IN ()` does not parse, and the tempting shortcut — dropping the clause
       * when the list is empty — turns "none of these" into "all rows", which
       * is a filter that leaks every row it was meant to exclude.
       */
      if (values.length === 0) return context.dialect.booleanLiteral(false);

      /**
       * The SUBJECT compiles first, and that line is load-bearing — **B37-001**.
       *
       * `compile` has a side effect: it binds. So the order sub-expressions are
       * compiled in has to be the order they appear in the statement, or the
       * binder hands a value to the wrong placeholder. This function used to
       * render the values into a `const` and then compile the target inside the
       * template literal — values bound first, subject written first — and
       * `caseWhen` twenty lines above carries a comment about exactly this
       * hazard, so the rule was known and this was the one that slipped it.
       *
       * It was invisible while every subject was a bare column, because a
       * column binds nothing and there was no order to get wrong. The moment a
       * subject carried a value of its own — `LOWER(COALESCE(p.product_type,
       * ''))`, the storefront's case-insensitive facet — the empty string and
       * the shopper's term swapped places and the predicate became
       * `LOWER(COALESCE(product_type, 'shirts')) IN ('')`. Valid SQL, no error,
       * no rows: a collection page that offered "Shirts" and answered "no
       * products". That is B36-007.
       */
      const subject = target.compile(context);
      const rendered = values.map((value) => valueOf(value).compile(context)).join(', ');
      return `${subject} IN (${rendered})`;
    },
  };
}

/**
 * The negation of a condition.
 *
 * `NOT (…)`, parenthesised, because `NOT a AND b` is not what anybody composing
 * these means — it binds to `a` alone.
 */
export function not(condition: Condition): Condition {
  return {
    reads: condition.reads,
    compile: (context) => `NOT (${condition.compile(context)})`,
  };
}

/**
 * A condition that is never true, and one that always is.
 *
 * `never()` is what a nonsensical filter compiles to — "price starts with" —
 * rather than throwing or being dropped. A DROPPED condition widens the result,
 * which is the direction that leaks rows somebody meant to exclude.
 */
export const never = (): Condition => or();
export const always = (): Condition => and();

export function and(...conditions: readonly Condition[]): Condition {
  return {
    reads: conditions.flatMap((condition) => condition.reads),
    compile: (context) =>
      conditions.length === 0
        ? context.dialect.booleanLiteral(true)
        : conditions.map((condition) => `(${condition.compile(context)})`).join(' AND '),
  };
}

export function or(...conditions: readonly Condition[]): Condition {
  return {
    reads: conditions.flatMap((condition) => condition.reads),
    compile: (context) =>
      conditions.length === 0
        ? context.dialect.booleanLiteral(false)
        : conditions.map((condition) => `(${condition.compile(context)})`).join(' OR '),
  };
}

/**
 * Case-insensitive EQUALITY, spelled by the dialect.
 *
 * Not the same as `contains`: this is what a filter token means. Users do not
 * think in case, and on MySQL the default collation already compares this way
 * — so wrapping the column in `lower()` there would disable every index on it.
 * The dialect decides which is which.
 */
export function ciEquals(column: string, value: string): Condition {
  return {
    reads: [column],
    compile: ({ dialect, bind, qualify }) =>
      dialect.caseInsensitiveEquals(
        qualify ? qualify(column) : quoteColumn(dialect, column),
        bind.add(value),
      ),
  };
}

/** Case-insensitive containment, spelled by the dialect (ILIKE vs LIKE). */
export function contains(column: string, term: string): Condition {
  return {
    reads: [column],
    compile: ({ dialect, bind, qualify }) =>
      dialect.caseInsensitiveLike(
        qualify ? qualify(column) : quoteColumn(dialect, column),
        bind.add(`%${term}%`),
      ),
  };
}

/**
 * `COALESCE(x, fallback)` — the value, or the fallback when it is null.
 *
 * The storefront's collection rules need it: a null compare-at price reads as
 * zero, exactly as the domain's `valueFor` does, so "compare-at price under
 * 100" includes the products that have no compare-at price at all. Written as
 * an expression so that rule lives in one place rather than in a string.
 */
export function coalesce(value: Valued, fallback: Valued): Expression {
  const a = valueOf(value);
  const b = valueOf(fallback);
  return {
    reads: [...a.reads, ...b.reads],
    compile: (context) => `COALESCE(${a.compile(context)}, ${b.compile(context)})`,
  };
}

/** Lower-cased, for comparisons a collation does not already fold. */
export function lower(value: Valued): Expression {
  const inner = valueOf(value);
  return {
    reads: inner.reads,
    compile: (context) => `LOWER(${inner.compile(context)})`,
  };
}

/**
 * A pattern match, with the pattern's wildcards escaped by the CALLER.
 *
 * `like` takes a finished pattern rather than a term plus a mode, because
 * "starts with", "ends with" and "contains" are three different patterns and
 * hiding that behind a flag is how one of them ends up wrong. `escapeLikeTerm`
 * is the other half: a merchant searching for `50%` means the characters, not
 * "anything after 50".
 */
export function like(column: Valued, pattern: string, negated = false): Condition {
  /**
   * Takes a VALUE, not only a column name.
   *
   * A collection rule matches on `LOWER(COALESCE(vendor, ''))`, which is an
   * expression rather than a column — and a `like` that only accepted names
   * would have sent that back to a string.
   */
  const target = typeof column === 'string' ? col(column) : valueOf(column);
  return {
    reads: target.reads,
    compile: (context) =>
      `${target.compile(context)} ${negated ? 'NOT LIKE' : 'LIKE'} ${context.bind.add(pattern)}`,
  };
}

/**
 * A column read as text, whatever it stores.
 *
 * Postgres has no `LIKE` over a JSON column and MySQL's text type for a cast
 * has a different name, so searching a document needs the cast spelled once.
 */
export function asText(column: string): Expression {
  const inner = col(column);
  return {
    reads: inner.reads,
    compile: (context) =>
      `CAST(${inner.compile(context)} AS ${context.dialect.name === 'mysql' ? 'CHAR' : 'TEXT'})`,
  };
}

const MYSQL_KEY = (key: string) => `$.${JSON.stringify(key)}`;

/** Whether a JSON object has this key at its top, whatever it holds there. */
export function jsonHas(column: string, key: string): Condition {
  const inner = col(column);
  return {
    reads: inner.reads,
    compile: (context) => {
      const document = inner.compile(context);
      return context.dialect.name === 'mysql'
        ? `JSON_CONTAINS_PATH(${document}, 'one', ${context.bind.add(MYSQL_KEY(key))})`
        : `jsonb_exists(CAST(${document} AS JSONB), ${context.bind.add(key)})`;
    },
  };
}

/** A JSON object without one of its top keys. */
export function jsonWithout(column: string, key: string): Expression {
  const inner = col(column);
  return {
    reads: inner.reads,
    compile: (context) => {
      const document = inner.compile(context);
      return context.dialect.name === 'mysql'
        ? `JSON_REMOVE(${document}, ${context.bind.add(MYSQL_KEY(key))})`
        : `(CAST(${document} AS JSONB) - CAST(${context.bind.add(key)} AS TEXT))`;
    },
  };
}

/** Escapes the wildcards a user's own text may contain. */
export function escapeLikeTerm(term: string): string {
  return term.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/**
 * `EXISTS (subquery)` — whether a related row is there.
 *
 * Takes an already-compiled statement builder rather than raw SQL, so the
 * subquery's own values are bound in the order they are written, in the same
 * binder as the outer statement. That ordering is the whole reason a subquery
 * cannot be a string here.
 */
/**
 * A subquery used as a VALUE — `(SELECT COUNT(*) FROM …)`.
 *
 * Same contract as `exists`: it takes a builder, not text, so its values bind
 * into the outer statement's binder in the order the finished SQL reads them.
 */
export function scalar(subquery: { compileInto(context: CompileContext): string }): Expression {
  return {
    reads: [],
    compile: (context) => `(${subquery.compileInto(context)})`,
  };
}

export function exists(
  subquery: { compileInto(context: CompileContext): string },
  negated = false,
): Condition {
  return {
    reads: [],
    compile: (context) => `${negated ? 'NOT ' : ''}EXISTS (${subquery.compileInto(context)})`,
  };
}

// --- aggregates -------------------------------------------------------------

export function count(column?: string): Expression {
  return {
    reads: column ? [column] : [],
    compile: ({ dialect, qualify }) =>
      column
        ? `COUNT(${qualify ? qualify(column) : quoteColumn(dialect, column)})`
        : dialect.countExpression(),
  };
}

/**
 * How many DISTINCT values a column holds.
 *
 * Its own function rather than a flag on `count`, because the difference is one
 * a reader must see: counting membership ROWS instead of PEOPLE told an
 * organisation it had three colleagues when two could sign in.
 */
export function countDistinct(column: string): Expression {
  return {
    reads: [column],
    compile: ({ dialect, qualify }) =>
      `COUNT(DISTINCT ${qualify ? qualify(column) : quoteColumn(dialect, column)})`,
  };
}

/** The smallest and largest value an expression takes across the group. */
export const min = (value: Valued): Expression => aggregate('MIN', value);
export const max = (value: Valued): Expression => aggregate('MAX', value);

function aggregate(name: string, value: Valued): Expression {
  const inner = valueOf(value);
  return {
    reads: inner.reads,
    compile: (context) => `${name}(${inner.compile(context)})`,
  };
}

/**
 * Totals a column or an expression.
 *
 * Widened from a column name because a cart's subtotal is
 * `SUM(quantity * unit_price)` — an expression, not a column, and a `sum` that
 * only took names would have sent that back to a string.
 */
export function sum(value: Valued): Expression {
  return typeof value === 'string' ? aggregate('SUM', col(value)) : aggregate('SUM', value);
}

/** Gives an expression a name in the projection. */
export interface Aliased {
  readonly expression: Expression;
  readonly alias: string;
}

export const as = (expression: Expression, alias: string): Aliased => ({ expression, alias });
