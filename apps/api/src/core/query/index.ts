/**
 * Core · query/index.ts
 * The Query Adapter's public surface (ADR 0007 / §4.10).
 *
 * A module imports from here and from nowhere deeper. If a module needs
 * something this file does not export, the answer is to add it here — not to
 * reach for `Binder`, a dialect, or a string.
 * Layer: core/query.
 */

export { Query, ModelWriter, type QueryOptions } from './query';
export { TableQuery, QueryAdapterError, orderAssignments, type QueryRunner } from './builder';
export { GraphQuery, encodeCursor, decodeCursor, type GraphRequest, type GraphResult } from './graph';
export {
  ALWAYS_GUARDED,
  applyMassAssignment,
  assertAssignable,
  type ModelSpec,
} from './model';
export {
  add,
  always,
  and,
  as,
  asText,
  caseWhen,
  ciEquals,
  coalesce,
  col,
  compare,
  contains,
  count,
  countDistinct,
  inList,
  isNotNull,
  escapeLikeTerm,
  exactly,
  exists,
  isNull,
  jsonHas,
  jsonWithout,
  like,
  lower,
  max,
  min,
  mul,
  never,
  not,
  now,
  or,
  quoteColumn,
  scalar,
  star,
  sub,
  sum,
  valueOf,
  type Aliased,
  type ComparisonOperator,
  type Condition,
  type Expression,
  type Valued,
} from './expression';
