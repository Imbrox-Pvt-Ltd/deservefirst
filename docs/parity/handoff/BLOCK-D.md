### PARITY_VERDICT
batch: 25
verdict: REJECT
gaps_accepted: none
gaps_rejected: pack incomplete under §3.6.1 / brief hand-off (streams E incomplete, F+G not started, wall ~28m vs ≥20h); B25-005 exact-clone remains blocked
reject_codes: R9
evidence:
- Wall `2026-08-09T16:58:08Z`–`17:25:47Z` (~28m) vs first **≥~20h** brief. Coding agent named skips honestly — still **REJECT R9** on day one of the raised floor: brief rule is Wall **&lt;10h** with B–E incomplete → R9. E blocked/incomplete; F and G not attempted.
- **What shipped is real (do not discard on rework):**
  - **Discounts (B25-001):** browser `/discounts` shows FIVEOFF Active 5.00 USD off Used 0 of 2 / SAVE10 10% off; create form present; evaluate API 10% of 1999 → **199**; FIVEOFF below min refused; unknown code refused. Store isolation: `acme-in` sees **0** codes. Checkout totals carry `discountMinor`. **Confirmed follow-up (coder already named):** `place()` does **not** call `countRedemption` — GAP register text that claimed redemptions on place was overstated; usageCount stays 0 until wired. No fake metrics charts — R5 clear on UI.
  - **Scheduled posts (B25-002):** seed "Scheduled announcement" `published` + future `published_at` has `live=0` in SQL; `LIVE_ARTICLE` predicate present; `article-visibility` **3 pass**.
  - **i18n (B25-004):** `locale=fr` → Customers **Clients / Ajouter un client / Rechercher…**; Blog **Articles de blog / Ajouter un article**; Messages **Rechercher des messages** (+ Nouveau in filter). Soft: some view/filter option labels still EN fallback.
  - **H:** ads.decide **403**; R22 Portland≠Jaipur; foreign `/store/acme-in/discounts` → **307** `/enter`.
- **E (B25-005):** correctly refused to invent §4.4.2 tables without captures — keep blocked; human/analyst must pin SC Products/Pages captures before coding that stream.
- Locale restored to `en-US` after verify.
rework_required:
- **Same batch ID 25 — do not open 26.** Keep Discounts/i18n/LIVE_ARTICLE; continue streams until wall/budget is honest.
- **Must:** ship **F and/or G** (catalog per-buyer / ads detail honesty **or** Settings/Partner i18n wedge) — named skips are not a pass on a 20h pack.
- **Must:** wire **`place` → `countRedemption`** (or prove why place cannot yet) so "Used N of M" is not theatre; prefer a storefront apply proof if host can be made to resolve.
- **Should:** Files and/or Inventory list i18n (brief preferred B targets still English).
- **E:** wait for SC capture material — do not fabricate MATCH tables; if still blocked, keep B25-005 open and spend hours on F/G/Discounts depth instead.
- Wall target: consume toward **≥10h** measured on this REWORK pass (or list remaining streams if still early) — next ACCEPT will not ignore another sub-hour close.
next_action_for_coding_agent: REWORK batch 25 — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (same brief `BATCH-25-AGENT-BRIEF.md`; focus F/G + redemption wire + remaining i18n)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
