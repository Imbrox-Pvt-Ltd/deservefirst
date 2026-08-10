# ADR 0007 — An owned Query Adapter

**Status:** accepted (human decision 2026-08-10, §4.10)
**Supersedes nothing. Serves:** ADR 0002 (Postgres + RLS return), B26-DB-001.

## Context

Persistence in `apps/api` is hand-written SQL. Measured on 2026-08-10:
**54 files** author `SELECT` / `INSERT` / `UPDATE` / `DELETE` outside tests —
17 of them in `modules/*/infrastructure`, 9 in `storefront/infrastructure`,
9 in `auth/infrastructure`, the rest spread through core and the shells.

Shared pieces exist and work: `SqlDialect`, `QueryExecutor` behind `QueryGuard`,
`Binder`, `ListEngine` / `query-compiler`, `SqlAggregateRepository`,
`schema-builder`, `column-mapping`. What is missing is not safety primitives —
it is a **complete query API**, so every repository invents statements and every
dialect difference is a fresh chance to be wrong.

Three live bugs came from exactly that, all found by running the product:

- **B19-002** — a placeholder written by hand rather than through `Binder`, so
  textual order and bind order disagreed and a timestamp landed in a
  `source_ref` column. Correct on Postgres, silently wrong on MySQL.
- **B26-002** — MySQL evaluates a `SET` list left to right and a later
  assignment sees the NEW value of an earlier column; Postgres evaluates every
  assignment against the old row. A gift card with £10 spent of £50 came back
  marked `used` with £40 still on it.
- **B26-007** (this batch, below) — the same class again, waiting.

Every one is a *dialect* bug in a *module*. That is the thing to remove.

## Decision

Build a **DeserveFirst-owned** Query Adapter on the existing primitives.
Not Knex, Kysely, Prisma, Drizzle or TypeORM — those are forbidden as the app
query path (**R30**), because the point is not "a builder exists" but that the
platform owns the seam MySQL leaves through.

### The public surface

```ts
query.table('gift_cards')                    // fluent, dialect-neutral
  .where('store_id', storeId)
  .whereGte('balance_minor', amount)
  .update({ balance_minor: sub(col('balance_minor'), amount) })

query.graph({ resource, fields, filters, sort, first, after })  // entity read

query.model(spec).create(attributes)         // fillable / guarded
query.transaction(async (tx) => { … })       // unit of work
```

Modules call these. Modules do not see backticks, `$n`, `?`,
`CURRENT_TIMESTAMP(3)`, `ILIKE`, or the word `SELECT`.

### What each existing piece becomes

| Piece | Fate |
|---|---|
| `SqlDialect` | **Extended, not forked.** Gains `now()`, `supportsReturning`, `trueLiteral`, `jsonExtract`, `assignmentsSeeOldRow`. §4.10 says "SqlDialect or successor"; extending the one both dialects already implement keeps a single place to be right. |
| `QueryExecutor` + `QueryGuard` | **Unchanged, and still the only exit.** The adapter compiles to `{ sql, parameters }` and hands them to the same guarded executor. A builder that bypassed the Guard would be R7. |
| `Binder` | **Absorbed as the compile target.** The builder appends values as it writes fragments, so textual order = bind order by construction rather than by care. |
| `column-mapping` | **Reused.** Money stays an amount+currency pair; the graph read projects through `physicalColumnsFor`. |
| `ListEngine` / `query-compiler` | **Kept for now.** They already implement keyset paging and filters correctly; `graph()` covers the same ground through the adapter, and the two are reconciled in a later sweep rather than by rewriting a working pager under time pressure. |
| `SqlAggregateRepository` | **Kept.** Its optimistic-concurrency update is the behaviour the adapter's `updateVersioned` reproduces; repositories migrate onto the adapter on touch. |

### The rule that retires B26-002's whole class

**Assignment expressions always see the pre-update row, on every dialect.**

Postgres does this natively. MySQL does not, so the adapter **topologically
orders the `SET` list**: any assignment that *reads* a column is emitted before
the assignment that *writes* it. A genuine cycle — two assignments each reading
what the other writes — is refused with a sentence naming both columns, because
no ordering can satisfy it and silently picking one is how B26-002 happened.

This is the difference between fixing a bug and removing the ability to write
it. The gift-card statement now sorts itself into the order Batch 26 arrived at
by hand.

### Scope is declared, never inferred (added Batch 32, 2026-08-10)

**`table()` refuses a table it has never heard of.** A read is scoped because
its table is declared store- or organisation-scoped, or it is unscoped because
somebody typed `scope: 'none'`. There is no third state.

There was, and it cost a release. The adapter treated an undeclared table as
needing no tenant predicate, which made two very different things identical in
the source: `sessions`, platform-wide because a session has no store, and
`products`, store-scoped with the declaration forgotten. Batch 31 migrated
twelve tables and declared two; the other ten read across every store on the
platform (**B31-002**). The QueryGuard refused them and the storefront answered
500 on every path rather than leaking — but the adapter should not have produced
those statements, and "the layer below will catch it" is not a design. The guard
only knows tables the manifests declare, so a table nobody declared *anywhere*
is unscoped in both layers at once.

The fix is an asymmetry, not a check. Opting out is a word a reviewer can see
and argue with; omission is invisible and reads as correct. So one compiles and
the other does not, and the refusal names the table and both ways out.

Cost, measured before deciding: two files and one test across the whole
codebase — `session.repository.ts`, whose two classes are genuinely
platform-scoped and now say so. That is the entire blast radius, which is what
made implementing it the right call rather than a deferral.

**`forStore(storeId)`** is the companion the same batch needed: it supplies the
tenant that the request context would have, for work that has no request — a
job paging one store's rows, an event subscriber acting on the store in the
envelope. It scopes the same two places (a read's WHERE, an insert's VALUES),
survives `transaction()`, still refuses a row naming a different tenant, and
does **not** make an undeclared table scoped.

### The dialect claim is executed, not asserted (added Batch 34, 2026-08-10)

**`platform dialect:check` runs the adapter's own statements against a real
Postgres server.** It asks each migrated repository for its SQL with the
Postgres dialect, then `PREPARE`s and `EXECUTE`s every statement — `PREPARE`
being the point, because it forces Postgres to parse and plan the text with its
`$n` placeholders.

Until Batch 34 "the adapter renders for both engines" was a compile-level claim:
nothing executed a single statement on Postgres, and three bugs came through
that gap in two batches, every one of them invisible to a green suite —
**B33-001** (a literal `?` where `$1` belongs), **B33-004** (a Postgres arm
using `query`, which cannot report a row count) and **B34-001** (an upsert
ending in `ON DUPLICATE KEY UPDATE`). The first and third are syntax errors on
Postgres. Nothing but running them there could have found them, and the check
was falsified against both: reintroduce either and it fails with Postgres's own
error.

What it deliberately does **not** claim: that the platform runs on Postgres. The
schema is minimal and loosely typed, and migrations, transactions and the driver
are untouched. It answers one question — does the SQL this adapter emits parse
and run on Postgres — which is the question those bugs were on the wrong side
of. **B33-004's class is out of its reach**, because that bug is about which
method reports a row count rather than about SQL text.

It is not part of `check` or `ci`: it needs a server, and a rule that cannot run
without one would be skipped silently in the place everyone looks. It skips
loudly on its own and fails hard under `DIALECT_CHECK_REQUIRED=1`, which is what
a pipeline sets.

### Mass assignment

A model declares `fillable` (allow-list) or `guarded` (deny-list), and
`id`, `store_id`, `organization_id`, `version`, `created_at`, `deleted_at` are
**always** guarded regardless. An API body cannot smuggle a tenant or a version.

## Consequences

- New modules must use the adapter from day one. Shipping raw dialect SQL in a
  module is **R30**.
- Existing files migrate **on touch**, with the fitness rule holding the line so
  the count goes down and never up. A dated allowlist carries today's 54 files;
  entries are removed as files migrate, and nothing may be added without a date.
- Postgres return becomes a driver swap behind the adapter, which is what
  ADR 0002 needs and what none of the 54 files would have allowed.

## What this batch does NOT claim

The foundation and two pilots. **51 files still author SQL.** Full extinction is
sweep packs, not this batch — see §4.10.3.
