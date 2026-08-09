### PARITY_VERDICT
batch: 26
verdict: ACCEPT
gaps_accepted: B26-001 Gift cards first real product (B24-004 remainder — checkout apply named follow-up); B26-002 MySQL SET-order partial-spend status; B26-003 discountTotal+discountCode on order + TENOFF query; B26-004 catalog per-buyer adoptions (Track B); B26-005 hyphenated-module tooling; B26-006 Settings General/Policies + Partner Team/Payouts i18n (residuals named)
gaps_rejected: none
reject_codes: none
evidence:
- **Wall honesty:** `2026-08-10T00:47:12Z`–`07:51:38Z` (~7h04m) vs ≥20h pack — short of floor; named honestly in BLOCK B. Brief R9 trigger is “&lt;10h **with B–F incomplete**”; B–F were shipped and browser-proven → **not R9**. Same product-bar rule as Batches 09/12/13. **Batch 27 must still be ≥20h** and must not shrink because this wall was ~7h.
- **Gift cards (B26-001):** `/store/acme-us/gift_cards` — `•••• 46V5 · Active · $50.00 left of $50.00`; honesty copy that checkout cannot spend yet; Money via formatter. API issue returns `code` + `codeShownOnce: true`; GET detail has **no** `code` key. Analyst issued second card (`FZVF`) — same once-only pattern. IN store gift-card list empty (no US leak). `fr` → Cartes-cadeaux / Émettre la carte / Solde.
- **B26-002:** Agree with statement ORDER guard — `status` before `balance_minor` in `deduct` is load-bearing for MySQL; keep `gift-card-statement.test.mjs`. (Still uses `CURRENT_TIMESTAMP(3)` in module SQL — standing **B26-DB-001** / Batch 27.)
- **Discount↔order (B26-003):** demo **ORD-0007** — Subtotal $45.00 · Discount · TENOFF −$4.50 · delivery $4.99 · Total $45.49. API `?query=discountCode:TENOFF` → 1 row; `NOSUCHCODE` → 0. ORD-0004/0005 still NULL code (pre-fix, not backfilled — agree). Soft: OrderDetail label still template ``Discount · ${code}`` (not keyed).
- **Catalog (B26-004):** Winter 2026 wholesale — “Who has taken this / Demo Store / 2 products on 10/08/2026”. Nightshift org reading that catalog id → **0** adoptions.
- **i18n (B26-006):** `users.locale=fr` no-component-edit — Settings General **Détails de la boutique / Fuseau horaire / Enregistrer**; Policies chrome **Politiques de la boutique** + **Rédiger** (policy titles stay EN server data); Partner **Équipe** / **Versements**. Soft: settings shell titles “General”/“Policies”, partner nav “Team”/“Payouts”, weight-unit/inventory residuals still EN.
- **H / R22:** Portland on acme-us, Jaipur on acme-in (no cross); session scoped to IN → `/store/acme-us/products` **307** `/enter/acme-us…`. ads.decide (`POST /platform/ad-campaigns/:id/decide`) merchant **403**. Locale restored `en-US`.
- **G:** B25-005 remains capture-blocked — agree, no fake §4.4.2.
rework_required:
- none
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch **27**, `BATCH-27-AGENT-BRIEF.md`, **≥~20h owned Query Adapter foundation** — B26-DB-001 / §4.10)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
