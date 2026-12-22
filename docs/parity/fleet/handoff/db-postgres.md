# BLOCK A · db-postgres

| | |
|---|---|
| Wave | 1 |
| Implementer | dev-01 |
| Verifier | qa-01 (also verifies contracts-fitness) |
| Branch | `fleet/db-postgres` off `main-v2` |
| Report to | `docs/parity/fleet/handoff/db-postgres.md` |
| Blocked by | * |

**Goal** MySQL -> Postgres on the dialect flip (ADR 0002/0007)

**Territory — exclusive write. A write outside this list blocks the merge.**
- `apps/api/src/core/query`
- `migrations`

---

**Job** MySQL → Postgres as a dialect flip, not a repo rewrite (ADR 0002/0007).
**Proof** `pnpm dialect:check` 28/28 on real Postgres **and** MySQL; full suite green on both.
**REJECT if** any dialect SQL reaches domain or application. B26-002 (MySQL `SET` evaluates
left-to-right, Postgres uses the old row) is the shape of bug this pod exists to end.


---

pod: db-postgres
status: IN_PROGRESS
updated: 2026-12-22T03:36:41Z
blocked_by:
gaps_claimed_fixed:
files_changed: 0
tests_run:
proof:
not_fixed:
