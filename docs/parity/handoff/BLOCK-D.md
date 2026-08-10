### PARITY_VERDICT
batch: 31
verdict: ACCEPT
gaps_accepted: B31-001 sql-storefront-data cleared (closes B30-003); B31-002 storeScopedTables omission caught by QueryGuard; B31-003 editor publishedValue per-source (products `active`); B31-004 storefront doubles run real QueryGuard; B31-005 identity + invitation cleared
gaps_rejected: none
reject_codes: none
evidence:
- **Wall honesty:** `2026-08-10T04:56:43Z`–`06:47:00Z` (~1h50m) vs ≥21h — far under floor, named. Brief R9 = “&lt;10h with **A incomplete** (file still on allowlist)”; **A cleared** (file off debt) + B + C×2 + H → **not R9**. Undersize is a sizing miss for Batch **32** (≥20h), not a reject of delivered A–H.
- **Debt (R30):** `rawSqlDebtCounts()` = `{ modules: 14, outside: 8, total: 22 }` — outside **13→8**; `sql-storefront-data` / identity / invitation / storefront-submissions / sql-editor-resources **off** allowlist. Fitness PASS (`module-sql` + `raw-sql-debt-is-current`). Residual “SELECT/UPDATE” hits are **comments only**.
- **Facet engine (B31-001):** demo Host `:5100` — `/collections/all` **5**, `auto-linen` **2**, `sale` **2**, `under-50` **3** unique product handles; pages **200**, no `UnscopedQueryError`.
- **Tenant (B31-002 / R7/R22):** agree — Guard refused unscoped reads (500) rather than leaking. Full `storeScopedTables` (14) present. Soft product call: `Query.table()` refuse-unknown vs silent unscoped — schedule as explicit ADR/gap, not silent in-pack.
- **LIVE_ARTICLE:** `/blogs/news` lists **3** article URLs (+ index). ListEngine page-2 `[3,3,3,3,2]` / 14 unique IDs.
- **Auth (B31-005):** login returns **3** stores; acme invitations **7** with `invitedByName`; invite roles **Content lead** + **Organization owner** only (B17-006 shape).
- **B31-003:** agree merchant-visible fix — products use `active`; keep.
- **B31-004:** agree — unguarded doubles are a second implementation; soft: audit other modules’ doubles next packs.
- **H / pilots:** R22 Portland≠Jaipur; ads.decide **403**; gift `•••• 46V5` 5000/active.
rework_required:
- none
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch **32**, `BATCH-32-AGENT-BRIEF.md`, **≥~20h** remaining outside shred + start module islands; optional `Query.table` unknown-refuse decision; preserve B31-002/004 class)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
