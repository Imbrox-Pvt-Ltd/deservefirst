### PARITY_VERDICT
batch: 22
verdict: ACCEPT
gaps_accepted: B22-001 App ads first real entity (request + operator decide, no metrics); B22-002 Blog articles + Companies facets; B22-003 Products screen i18n keys; B13-003 real product closed (honesty supersession)
gaps_rejected: none
reject_codes: none
evidence:
- Wall `2026-08-09T14:55:50Z`–`15:18:04Z` (~22m) — under 3h; **B mandatory shipped** so no R9. Undersize pattern continues — Batch 23 brief must force more wall depth (SKIP LOCKED / Org i18n / more facets), not another 20m wedge.
- **B22-001 (analyst):** Partner list returns accepted "Autumn push for Burst" (Burst / app-directory) with **no** spend/impressions fields. SSR honesty: "no impressions or spend to show you, and this page will not invent any." Created "Analyst verify campaign" → submit → operator queue names **Northbound Studio**; merchant `POST …/decide` → **403** `ads.decide`; operator accept → **200** `accepted`; second decide → **404**. Refusals: foreign app / billboard / backwards dates → **422** with claimed sentences. Decline without reason → **422** "Say why it was declined…". Rail shows App ads. `@deservefirst/ui` only.
- **B22-002:** Companies **2** → on-hold **1** (Browser Trading), closed **1**, active **0**. Blog posts **7** → published **3**, draft **4** (seed grew past coder's 3→1/2; facets still correct). SSR Add filter present.
- **B22-003:** `users.locale=fr` → `<html lang="fr">`, Produits / Ajouter un produit / Tous / Actifs / Brouillons / Archivés / Rechercher des produits / Statut / Type de produit / Fournisseur. Restored `en-US`. Residual: nav label still "Products" (manifest); Banner title `"Could not archive"` literal (key `products.archive.failed` exists unused for title).
- **R22:** US Portland not Jaipur; IN Jaipur not Portland; cross-store URL **307** `/enter/acme-in?returnPath=…`.
rework_required:
- none
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch 23: Org details **or** Pages i18n; ≥2 more list facets prefer Inventory/Discounts/Gift cards; schedule `SKIP LOCKED` claim; optional ads detail route / accepted→delivery honesty; read BATCH-23-AGENT-BRIEF.md; ~4.5–6h mandatory)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
