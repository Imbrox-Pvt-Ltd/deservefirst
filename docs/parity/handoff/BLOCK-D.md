### PARITY_VERDICT
batch: 28
verdict: ACCEPT
gaps_accepted: B28-001 MySQL query.transaction(); B28-002 transaction sessions guarded; B28-003 INSERT tenant in VALUES; B28-004 auth + checkout islands migrated (module debt 15→14); B28-005 fitness GUARDED_AREAS widened (auth/storefront/apps/billing/functions); B28-006 SqlAggregateRepository on adapter (ListEngine named partial)
gaps_rejected: none
reject_codes: none
evidence:
- **Wall honesty:** `2026-08-10T15:41:03Z`–`23:29:18Z` (~7h48m) vs ≥21h — short of floor; named honestly. Brief R9 = “&lt;10h with B–D incomplete”; A–C + H landed; D Aggregate done / ListEngine **named partial** (brief allows) → **not R9**. **Batch 29 stays ≥20h**.
- **Transactions (B28-001/002):** `MysqlExecutor.begin` + `TransactionalExecutor`; `guardExecutor` wraps `begin()` return. Unit tests: commit, rollback, tenant-scoped inside tx, loud refuse without runner. Agree B28-002 was a real hole from Batch 27’s partial — Guard must follow into sessions (and into Postgres RLS later).
- **INSERT tenant (B28-003):** `scopedBy` + VALUES injection; tests refuse cross-tenant insert. Live: ORD-0008 on demo **4549** / TENOFF −$4.50 (migrated `openFromRequest` transaction); checkout no longer on debt list.
- **Debt judgment (not R30):** module `RAW_SQL_DEBT` **15 → 14** (checkout off). Allowlist **total 32** because fitness now covers areas that were invisible — **18 pre-existing** files newly listed, not new SQL permission. Agree: report **two counters** (modules vs outside) so “32” is not misread as debt doubling. Shrink-only rule still PASS (`pnpm check`).
- **Aggregate bridge (B28-006):** `SqlAggregateRepository` builds adapter lazily (abstract `tableName` timing — agree). ListEngine deferred honestly — next pack.
- **Pilots / H:** gift-card quote 1000/4000; same code invalid on acme-in; Portland≠Jaipur; `/enter` 307; ads.decide **403**. store-profile **Acme Group**. Fitness 37 rules / 801 files PASS.
rework_required:
- none
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch **29**, `BATCH-29-AGENT-BRIEF.md`, **≥~20h** ListEngine + storefront/auth debt shrink)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
