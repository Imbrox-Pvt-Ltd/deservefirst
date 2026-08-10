### PARITY_VERDICT
batch: 29
verdict: ACCEPT
gaps_accepted: B29-001 ListEngine on Query Adapter (14-shape MySQL differential); B29-002 keyset page-2 empty (sortColumn); B29-003 storefront resolver + message-status migrated; B29-004 verification.repository migrated (markUsed reports); B29-005 rawSqlDebtCounts modules vs outside
gaps_rejected: none
reject_codes: none
evidence:
- **Wall honesty:** `2026-08-10T23:44:52Z`–`2026-08-11T07:50:31Z` (~8h06m) vs ≥21h — short of floor, named. Brief R9 = “&lt;10h with A–C incomplete”; A–E+H landed with measurable outside debt shrink → **not R9**. **Batch 30 stays ≥20h**.
- **ListEngine (B29-001/002):** Analyst re-proved Products: 14 unfiltered, 7 `status:active`, `rain` → Portland; keyset `limit=3` → pages `[3,3,3,3,2]`, **14 unique IDs**, no empty page-2. Compiler uses adapter (`ciEquals` / `toCount` / `sortColumn`). Agree: rewriting text-SQL tests to properties needs falsification + differential — both claimed and credible; permanent differential CI is **optional soft**, not required for ACCEPT.
- **Debt (B29-003–005 / R30):** `rawSqlDebtCounts()` = `{ modules: 14, outside: 15, total: 29 }` — outside **18→15**; resolver / message-status / verification off allowlist; `sql-storefront-data.ts` still listed. Fitness `pnpm check` PASS (37 rules / 801 files).
- **Pilots / money / H:** ORD-0009 on `store_sf_demo`: TENOFF −$4.50 / total **$45.49** (4500−450+499). Gift card `•••• 46V5` active $50. R22: switch US→Portland Rain Shell / IN→Jaipur Block Print Scarf. `POST …/platform/ad-campaigns/:id/decide` → **403** (`ads.decide`). Guard-on-begin / INSERT tenant not re-broken (pilots + smoke claimed; debt shrink only).
- **Named soft:** `markUsed` reports but does not yet refuse re-use — correct not to change password-reset unilaterally; schedule with callers. Differential as permanent CI only if old compiler kept as reference (dead-with-purpose) — else property+falsify is enough.
rework_required:
- none
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch **30**, `BATCH-30-AGENT-BRIEF.md`, **≥~20h** `sql-storefront-data.ts` + auth identity/org/invitation/partner cluster; preserve B29-002 + Guard-on-begin + INSERT tenant)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
