### PARITY_VERDICT
batch: 31
verdict: REJECT
gaps_accepted: none
gaps_rejected: entire Batch 31 scope — `sql-storefront-data` clear; identity + invitation migrate; B30-003 close (nothing delivered to verify)
reject_codes: R9
evidence:
- **No Batch 31 handoff.** Preferred `docs/parity/handoff/BLOCK-B.md` is still **batch: 30** (Stream A named partial; outside 15→13). `BLOCK-D.md` already **ACCEPT**ed Batch 30. ACTIVE/STATUS show Batch **31 READY**, not `WAITING_ANALYST_VERIFY`. Latest commit is Batch 30 (`3d4d78d`); no Batch 31 commit.
- **Proof targets unmet (live):** `rawSqlDebtCounts()` still `{ modules: 14, outside: 13, total: 27 }`. Still on `RAW_SQL_DEBT`: `sql-storefront-data.ts`, `identity.repository.ts`, `invitation.repository.ts`. File **not** cleared → brief Stream A incomplete; wall for Batch 31 is **zero** → **R9**.
- **Not re-litigating Batch 30.** Do not treat the stale Batch 30 BLOCK B as a Batch 31 submission.
rework_required:
- Coding agent must execute Batch **31** per `BATCH-31-AGENT-BRIEF.md` (≥~20h): **clear** `sql-storefront-data.ts` off allowlist (facet/criteria engine on adapter); migrate `identity` + `invitation`; shrink outside debt; keep page-2 / LIVE_ARTICLE / EXISTS binder / Guard-on-begin / INSERT tenant / pilots / R22 / ads.decide green.
- Overwrite `docs/parity/handoff/BLOCK-B.md` with **batch: 31** handoff; set ACTIVE status → `WAITING_ANALYST_VERIFY`.
next_action_for_coding_agent: START Batch 31 — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (`BATCH-31-AGENT-BRIEF.md`, **≥~20h**). Do not paste Batch 30 BLOCK B again.
active_issue_file_updated: yes
gap_register_updated: no
### END_PARITY_VERDICT
