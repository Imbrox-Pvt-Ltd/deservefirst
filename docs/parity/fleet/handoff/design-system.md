# BLOCK A · design-system

| | |
|---|---|
| Wave | 1 |
| Implementer | dev-07 |
| Verifier | qa-04 (also verifies navigation, i18n-catalogue) |
| Branch | `fleet/design-system` off `main-v2` |
| Report to | `docs/parity/fleet/handoff/design-system.md` |
| Blocked by | nothing — may start immediately |

**Goal** Kit primitives. Server-component title resolution (B81-001)

**Territory — exclusive write. A write outside this list blocks the merge.**
- `packages/ui/src/components`
- `packages/ui/src/theme`

---

**Job** Kit primitives. Close **B81-001** — `Page` cannot resolve a title in a server component,
which is why two screens still print English.
**Proof** Both server pages render French; English unchanged word for word.
**REJECT if** `Page` gains a special case rather than a mechanism. Every screen draws it.


---

pod: design-system
status: IN_PROGRESS
updated: 2026-12-22T03:36:41Z
blocked_by:
gaps_claimed_fixed:
files_changed: 0
tests_run:
proof:
not_fixed:
