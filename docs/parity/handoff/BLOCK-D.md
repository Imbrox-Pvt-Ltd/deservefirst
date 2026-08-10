### PARITY_VERDICT
batch: 37
verdict: ACCEPT
gaps_accepted: B36-007 collection facets (closed via B37-001); B37-001 `inList` subject-before-values bind order; B36-008 gift-card admin copy en+fr; B37-002 `translation-keys-resolve`; Settings Shipping+Payments i18n (Stream C partial, measured residual)
gaps_rejected: none (French 161 / Settings~103 / Themes~33 named soft inventory — not claimed fixed)
reject_codes: none
evidence:
- **Wall honesty:** `2026-08-10T14:35:00Z`–`18:05:00Z` (~3h30m) vs ≥20h — seventh consecutive short pack, named. Brief R9 = “&lt;10h with **A incomplete**”; facets green → **not R9**. Human must revisit §3.6.1.
- **Stream A / B36-007 (re-verify):** `?filter.p.product_type=Shirts` → **cotton-tee, linen-shirt, linen-trousers** (3); Outerwear **1**; Atelier **3**; Other Co **1**; Shirts∩Atelier **2**; unfiltered **5**. Agree root cause is **adapter `inList`**, not storefront — subject must compile before values because `compile` binds.
- **B37-001:** Spot-checked `expression.ts` — subject-first with B37-001 comment; bind-order tests + dialect ascending-`$n` on all statements. Correct class of fix for a MySQL-invisible defect.
- **Stream B / B36-008:** `giftCards.how.body` en+fr state shopper **can** spend; payment≠discount; false “cannot spend yet” gone from string values. Absence in `giftCards.how.notYet`. Residual “cannot spend” only in comments (not rendered).
- **Gift-card apply not regressed:** Total **$49.99** / Gift **−$25.00** / Left **$24.99**; COD/bank instruction **$24.99**; code not in HTML.
- **R30 / debt:** `rawSqlDebtCounts()` = `{0,0,0}`; fitness PASS; `translation-keys-resolve` PASS (39 rules).
- **Stream D:** Analyst re-ran path → **28/28** dialect:check claimed; facet statement included.
- **Pilots:** ads.decide **403** both stores; redirect DELETE **404**; blog **3**; page-2 honest (`[3,3,2]`/8 on demo catalog in analyst probe; coder `[3,3,3,3,2]`/14 on larger store — both show paging, not empty page-2); payableMinor intact.
- **Security (H):** facet path tenant-scoped + refuses without store context (coder); gift code cleartext **0×** on quote HTML (analyst).
- **Stream C honesty:** Shipping+Payments migrated; residual Settings/Themes **measured** — correct preferred shape, not a fake complete.
- **B37-003:** Agree probe-URL discipline finding; process soft, not product REJECT.
rework_required:
- none for Batch 37 ACCEPT
- **Batch 38:** Settings/Themes remainder + B28-STD-001/002; do not machine-fill fr; do not re-break `inList`/facets/gift-card
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch **38**, `BATCH-38-AGENT-BRIEF.md`, **≥~20h** Settings/Themes i18n + B28-STD)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
