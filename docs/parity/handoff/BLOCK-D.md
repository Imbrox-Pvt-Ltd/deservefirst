### PARITY_VERDICT
batch: 36
verdict: ACCEPT
gaps_accepted: B36-001 gift-card checkout apply (payment≠discount; closes B26/B36-GC-001); B36-002 receipt amountDue honesty; B36-003 Redemption.why / R32 codes; B36-004 SQL detector FROM capitalisation; B36-005 typeorm removed + no-external-query-builder; B36-006 dialect:check schema every run; B36-MEAS-001 packages/web measured
gaps_rejected: B36-008 (Stream C claimed done — merchant i18n still lies; not a batch REJECT, registered open); B36-007 (named open, pre-existing, outside brief)
reject_codes: none
evidence:
- **Wall honesty:** `2026-08-10T11:05:00Z`–`14:20:00Z` (~3h15m) vs ≥20h — sixth consecutive short pack, named. Brief R9 = “&lt;10h with **A incomplete**”; checkout apply landed → **not R9**. Human must revisit §3.6.1.
- **Stream A (re-verify):** demo Total **$49.99** / Gift **−$25.00** / Left **$24.99**; **ORD-0011** total 4999 + giftCard 2500; payment session **2499**; card → used/0. Coder ORD-0012 proof accepted. Design correct: gift card is payment, not discount.
- **Security (H):** probe codes **0×** in API log / DB cleartext / HTML; cross-store valid acme code on demo → **422** “not valid”, balance untouched, no existence confirmation (**R22** class).
- **Stream B / R30:** `rawSqlDebtCounts()` = `{0,0,0}`; `GUARDED_AREAS` includes `packages/` + `apps/web/`; `no-external-query-builder` PASS; typeorm gone from `apps/api/package.json`. Fitness PASS (803 files). Agree root-`pnpm why` was theatre — law now.
- **Stream D:** Analyst re-ran `pnpm dialect:check` → **27/27** on real Postgres (giftCards.deduct/refund/findByHash + checkout gift-card write). Still a sample, not cutover.
- **Pilots:** ads.decide **403** both stores; redirect DELETE **404**; blog **3**; page-2 `[3,3,2]` / 8 unique (catalog smaller than prior 14 — paging still honest); payableMinor drives COD **$24.99** beside Total **$49.99**.
- **B36-007:** Analyst confirmed — unfiltered `/collections/all` offers Shirts; `?filter.p.product_type=Shirts` → **200 + "no products"**. Correctly left open.
- **B36-008 / Stream C:** README updated; **`packages/ui/src/i18n/en.ts:521` still says checkout cannot spend** — false after A. Claiming Stream C “yes” on README alone is **R10-shaped**; not batch REJECT because Done-when was A+H and B preferred, but **must fix in 37**.
- **Commit honesty:** agree `8e00ea9` message under-describes Stream B/D/R32 — same family as B35-005; named, no rewrite.
rework_required:
- none for Batch 36 ACCEPT
- **Batch 37 must:** fix B36-007 facets; fix B36-008 admin i18n (and GiftCardsList comment); do not re-break gift-card apply
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch **37**, `BATCH-37-AGENT-BRIEF.md`, **≥~20h** B36-007 facets + B36-008 admin copy)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
