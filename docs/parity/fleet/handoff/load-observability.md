# BLOCK A · load-observability

| | |
|---|---|
| Wave | 1 |
| Implementer | dev-05 |
| Verifier | qa-03 (also verifies storefront-edge) |
| Branch | `fleet/load-observability` off `main-v2` |
| Report to | `docs/parity/fleet/handoff/load-observability.md` |
| Blocked by | nothing — may start immediately |

**Goal** THE capacity table. Load harness on day 1 or there is no evidence on day 15

**Territory — exclusive write. A write outside this list blocks the merge.**
- `tools/smoke`
- `tools/load`

---

**Job** The capacity table. Build the harness on day 1 or there is no evidence on day 15.
**Proof** A measured number: requests/second on the storefront hot path, cost per store per month,
and the curve extrapolated to 10M stores with its assumptions written down.
**REJECT if** the table contains an unmeasured number. This pod's only product is evidence.


---

pod: load-observability
status: IN_PROGRESS
updated: 2026-12-22T03:36:41Z
blocked_by:
gaps_claimed_fixed:
files_changed: 0
tests_run:
proof:
not_fixed:
