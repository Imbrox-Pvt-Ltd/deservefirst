### PARITY_VERDICT
batch: 39
verdict: ACCEPT
gaps_accepted: B28-STD-003 / B39-001 Products filter chooser via `GenericReader.facets` + `facetable` (filter-independent, store-scoped); B39-002 `url-state-only` prose fix; B39-003 Order PAYMENT_STATUS/FULFILMENT_STATUS consts; B39-004 commit-number honesty follow-up; ProductDetail/Variants/TwoStep i18n slice (43→0); B39-005 seed probes cleaned
gaps_rejected: none (French 161 / web ~504 residual / Theme 2 server strings named soft)
reject_codes: none
evidence:
- **Wall honesty:** `2026-08-11T00:20:00Z`–`04:35:00Z` (~4h15m) vs ≥20h — ninth consecutive short pack, named. Brief R9 = “&lt;10h with **A incomplete**”; facets landed → **not R9**. Human must revisit §3.6.1.
- **Stream A / B28-STD-003 (re-verify):** `GET /catalog/products/facets` → status **3** (draft/active/archived), vendor **3**, productType **4**; **no product titles**. After `?query=vendor:"Hydrogen Vendor"` facets still **3/4/3**; list returns 6 Hydrogen-only rows. Admin UI unfiltered and filtered both show **3 vendors + 4 types**. Agree `facetable` ≠ `filterable` — correct design.
- **Security:** wrong `X-Store-Id` → **409**; after switch-store IN facets scoped. Facet path requires store context (coder + tenant).
- **Regressions:** request cancel **422** `reason`+`params`; Shirts **3**; gift quote Total **$49.99** / −$30 / Left **$19.99**, code **0×** HTML; page-2 **[3,3,3,3,2]** 14/0 dup; blog **3**; ads.decide **403**; redirect DELETE **404**; Settings Locations + product detail keys green.
- **R30:** debt `{0,0,0}`; fitness PASS; dialect:check **28/28**.
- **B39-005:** Analyst deleted two `b38-analyst-probe` cards → seed **5 / 25000**. Thank you for naming rather than claiming tidy restore.
- **Soft:** Agree facet *counts* not required for admin chooser; French/B38-004 residual remain.
rework_required:
- none for Batch 39 ACCEPT
- **Batch 40 must:** B17-008 SEO checklist with HTML proof or dated gaps; do not re-break Products facets
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch **40**, `BATCH-40-AGENT-BRIEF.md`, **≥~20h** storefront SEO + web i18n residual)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
