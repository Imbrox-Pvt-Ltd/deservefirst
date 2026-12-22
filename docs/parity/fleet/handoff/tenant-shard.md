# BLOCK A · tenant-shard

| | |
|---|---|
| Wave | 1 |
| Implementer | dev-03 |
| Verifier | qa-02 (also verifies hotpath-identity) |
| Branch | `fleet/tenant-shard` off `main-v2` |
| Report to | `docs/parity/fleet/handoff/tenant-shard.md` |
| Blocked by | db-postgres |

**Goal** Shard key + shard-directory indirection wired. NOT sharded (Stage 3 design, Stage 1 build)

**Territory — exclusive write. A write outside this list blocks the merge.**
- `apps/api/src/core/tenant-context`
- `apps/api/src/core/platform`

---

**Job** Shard key and shard-directory indirection wired and resolved in tenant context. Lazy
provisioning made real: allocate a storefront, index or cache only when a store needs it.
**Proof** Directory resolves for a store that has never been provisioned; no row written until use.
**REJECT if** anything is actually sharded. Stage 3 *design*, Stage 1 *build* — that is the spec's
most repeated discipline (§1/§7/§11/§16).


---

pod: tenant-shard
status: IN_PROGRESS
updated: 2026-12-22T03:36:41Z
blocked_by:
gaps_claimed_fixed:
files_changed: 0
tests_run:
proof:
not_fixed:
