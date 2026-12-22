# BLOCK A · contracts-fitness

| | |
|---|---|
| Wave | 1 |
| Implementer | dev-02 |
| Verifier | qa-01 (also verifies db-postgres) |
| Branch | `fleet/contracts-fitness` off `main-v2` |
| Report to | `docs/parity/fleet/handoff/contracts-fitness.md` |
| Blocked by | * |

**Goal** Day-1 contracts; new rules: hot-path has no primary read, sharded table has a shard key

**Territory — exclusive write. A write outside this list blocks the merge.**
- `packages/contracts`
- `tools/fitness`

---

**Job** Publish every interface waves 2–3 build against, on day 1. Then two new rules: a hot-path
handler may not read the primary database, and a sharded table must declare its shard key.
Then **B82-001**: move the closed lists (`TIME_ZONES`, `LOCALES`, `CURRENCIES`, `COUNTRIES`) out of
`apps/api/src/auth/domain` — which `apps/web` cannot import — into contracts, so the API and the
admin read one copy. `closed-lists-single-source` already fails on the duplicate; this removes it.
**Proof** Both rules falsified — revert a known-good file and watch them fail with a useful message.
For B82-001: the admin's currency select offers all five the API accepts, `CAD` included, with the
domain's own labels.
**REJECT if** a contract changes after day 2. Thirteen pods rebase on it.


---

pod: contracts-fitness
status: IN_PROGRESS
updated: 2026-12-22T03:37:05Z
blocked_by:
gaps_claimed_fixed:
files_changed: 0
tests_run:
proof:
not_fixed:
