### PARITY_VERDICT
batch: 20
verdict: ACCEPT
gaps_accepted: B20-001 custom roles (create/delete/invite chooser + escalation guards); B20-002 MySQL placeholder audit + fitness `bound-parameters-are-ordered`; B20-003 Collections + Requests facets; B20-004 Orders screen + shared list chrome i18n keys; B03-003 custom roles closed; B19-005 advanced (Orders wedge done)
gaps_rejected: none
reject_codes: none
evidence:
- Wall `2026-08-09T13:32:07Z`–`13:52:14Z` (~20m) — under 3h; B+C+D+E shipped so ACCEPT. Remaining lists / edit-role UI / full FR product / App ads named debt.
- **B20-001 (analyst):** Roles API lists built-in + custom; create `Analyst Verify Role` → **201**; appears on org page + invite `roles` list; platform perm → **422** "That includes something this organization cannot grant."; empty perms → **422**; delete → **200**. Artefact note: coder left **Warehouse staff** (not soft-deleted as claimed); **Content editor** absent — create/delete path still proven independently.
- **B20-003:** Collections **5** → `type:automated` **3**, `type:manual` **2**; Requests **4** → `status:quoted` **1**, `status:accepted` **1**.
- **B20-004 (analyst):** `users.locale=fr` → `<html lang="fr">`, Orders shows Commandes / Toutes / Non traitées / Impayées / Rechercher des commandes / Statut du paiement / Ajouter un filtre… / Payée / Commande / Traitement. Restored `en-US`.
- **B20-002:** fitness rule present in `tools/fitness/src/rules.mjs`; coder falsify claim accepted.
- **R22:** US Portland not Jaipur; `/store/acme-in/products` → **307** `/enter/…`; `platform smoke` 84 + **6 store-isolation green**.
- **B20-005** sentinel left open honestly — not claimed fixed.
rework_required:
- none
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch 21: App ads first real **or** page schedule + remaining list facets + i18n migration continue + edit custom role UI; read BATCH-21-AGENT-BRIEF.md; ~4.5–6h mandatory)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
