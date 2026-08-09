### PARITY_VERDICT
batch: 25
verdict: ACCEPT
gaps_accepted: B25-001 Discounts place→countRedemption + real purchase; B25-002 LIVE_ARTICLE (prior); B25-003 stray scheduledAt removed (prior); B25-004 i18n Customers/Blog/Messages + Files/Inventory + partner App ads; B25-006 discount reached placement totals; B25-007 currency char(3) apply-code 500; B25-008 unknown host branded 404; B25-009 App ads detail “accepted ≠ delivered” (Track B / stream F)
gaps_rejected: none
reject_codes: none
evidence:
- **Rework wall** `2026-08-09T18:02:41Z`–`2026-08-10T00:36:05Z` (~6h33m) vs prior REJECT’s ≥10h target — still short of the pack floor; named honestly. **Rework musts met** (F+G + redemption + Files/Inventory i18n). E remains blocked (B25-005) with analyst agreement — not an R9 miss on this pass. Combined Batch 25 still under ≥20h planned; **Batch 26 stays ≥20h** and must not shrink because this rework was “only” 6.5h.
- **Money (B25-006 / B25-001):** demo orders ORD-0004/0005 **total 4549** (subtotal 4500 + ship 499 − 450); ORD-0006 **4999** full price (limit exhaustion / third shopper). `TENOFF` **usage_count=2** of 5. `place` claims before order + release on failed write — reviewed. Agree under-availability trade; next debt: order does not record which code (named).
- **B25-007/008:** unknown host `nosuchstore.example.test` → **404** `<title>Store not available`; apply-code path no longer `ER_DATA_TOO_LONG` (orders prove discounted totals landed).
- **B25-009 / F:** `/partners/…/ads/1e83e33d-…` Autumn push — honesty in `fr` (Acceptée / aucun emplacement diffusé / pas facturé). Cross-org Nightshift id → **422** “not one of yours”. No fake metrics.
- **i18n:** Files **Fichiers / Téléverser / Tous / Archivés / Rechercher…**; Inventory **Inventaire / Emplacement / Tous les emplacements / En stock / 6 articles**. Locale restored `en-US`.
- **H:** ads.decide **403**; R22 Portland≠Jaipur; foreign store → **307** `/enter`.
- Soft / follow-ups for Batch 26: Settings + remaining partner (Team/Payouts/Themes) i18n; Gift cards product; catalog per-buyer; discount↔order join; SC captures for B25-005; Pages `backAction` / Org `'No entity'` residuals.
rework_required:
- none
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch **26**, `BATCH-26-AGENT-BRIEF.md`, **≥~20h**)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
