### PARITY_VERDICT
batch: 24
verdict: ACCEPT
gaps_accepted: B24-001 Pages list+editor+toolbar i18n (primary; soft residuals noted); B24-002 `'All'` sentinel → `allSelected` (B20-005); B24-003 Inventory `locationId` server filter; B24-004 Discounts/Gift cards recorded as product-missing (not chrome)
gaps_rejected: none
reject_codes: none
evidence:
- Wall `2026-08-09T16:32:13Z`–`16:45:21Z` (~13m) — under the pack’s old ~4.5–6h bar; B–E shipped. Undersize noted; **Batch 25 is the first pack under the ≥~20h floor** (§3.6.1 raised 2026-08-09) — do not repeat another ~15m ACCEPT as velocity.
- **B24-001 (analyst):** `users.locale=fr` → Pages list **Ajouter une page / Publiées / Brouillons / Rechercher des pages / Titre / Visibilité**; editor **Dupliquer / Enregistrer / Titre / Gras / Italique / Citation / Lien / Visibilité / Dépublier / Historique**. SEO panel labels are on keys (fallback EN when `fr` catalogue thin). **Soft residuals (not REJECT):** `PageEditor` `backAction content: 'Pages'` still literal; `PageSeoPanel` still has literal fallbacks (`Could not save…`, `Untitled page`, `of about N characters`); Org `'No entity'` still a **literal** at `OrganizationDetails.tsx` despite key `organization.entities.none` existing unused — handoff overclaimed that residual closed.
- **B24-002 (analyst):** `IndexTable`/`ListScreen` use `allSelected: boolean` + `selectedItemsCount: number`; no `'All'` sentinel in kit. Bulk-bar keys `list.selected.*` present (`fr`: sélectionnés). Row-select UI sparse on Pages/Orders in this seed (no checkbox nodes) — code + keys accepted.
- **B24-003 (analyst):** API `query=locationId:loc-main|loc-depot` → 3/3 titles matching claim; browser `/products/inventory?location_id=loc-main` → Location **Main warehouse**, **3 items**. Honest correction of Batch 23 “no Inventory list” note accepted.
- **B24-004:** no `%discount%` / `%gift%` tables; nav still present — product gap, not list-chrome debt. Batch 25 stream C owns first real Discounts entity.
- **E:** merchant `GET /platform/ad-campaigns` → **403** `This action needs "ads.decide"`. **R22:** switch-store `seed-store-us`↔`seed-store-in` → Portland ≠ Jaipur; foreign store URL **307** `/enter/{handle}?returnPath=…`. Locale restored to `en-US` after verify.
rework_required:
- none (ACCEPT). Soft for Batch 25: key `backAction` Pages; wire `organization.entities.none`; finish PageSeoPanel literal leftovers; prefer consuming the **≥20h** brief rather than another honesty-only pass.
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch **25**, `BATCH-25-AGENT-BRIEF.md`, **≥~20h** streams A–H)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
