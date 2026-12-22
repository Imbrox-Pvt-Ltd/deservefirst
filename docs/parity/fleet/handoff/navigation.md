# BLOCK A · navigation

| | |
|---|---|
| Wave | 1 |
| Implementer | dev-16 |
| Verifier | qa-04 (also verifies design-system, i18n-catalogue) |
| Branch | `fleet/navigation` off `main-v2` |
| Report to | `docs/parity/fleet/handoff/navigation.md` |
| Blocked by | nothing — may start immediately |

**Goal** Information architecture: reference order exactly, the Add button, and the published navigation reference

**Territory — exclusive write. A write outside this list blocks the merge.**
- `packages/ui/src/navigation.ts`
- `packages/ui/tests/navigation.test.mjs`
- `packages/ui/tests/navigation-canonical.test.mjs`
- `packages/ui/tests/navigation-labels.test.mjs`
- `packages/ui/tests/partner-navigation.test.mjs`
- `packages/ui/tests/developer-navigation.test.mjs`
- `docs/public`

---

**Job** See `charters/NAVIGATION.md`. Reference order exactly; the one missing affordance; the
published reference.
**Proof** A test asserts the primary order as a literal list; `docs/public/NAVIGATION.md` matches
what the file actually declares.
**REJECT if** the rail is reordered "to improve it" without a brief. Familiarity is the product.

---


---

pod: navigation
status: IN_PROGRESS
updated: 2026-12-22T03:36:42Z
blocked_by:
gaps_claimed_fixed:
files_changed: 0
tests_run:
proof:
not_fixed:
