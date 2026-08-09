# Batch 17 — Agent brief (Org invites/roles + Pages revisions + App ads + create IA wedge)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2 dual tracks**, **§3.6.1**, **§3.10**, **§3.11**, **§3.14–§3.20 as applicable**, **§4.4 / §4.4.2–§4.4.3**, §4.6, §5–§6 · ADR 0006 · **§9.11–§9.19**  
**Sized for:** ~**4.5–6 hours** continuous coding-agent work — **binding**.  
**Track labels:** Streams A–F are primarily **`track: A`** (SC-familiar org/pages/ads/create/filters). Do **not** apply R19 to future Track B differentiators.  
**Recent pattern:** Batches 12–16 ACCEPTed on product with ~23–90m walls. This pack **must** consume the window.  
**Gaps:** `B03-003` Org user invites / custom roles remainder; `B02-004` Pages **real revisions** (body snapshots) or schedule product; `B13-003` App ads **first real entity** (no fake campaigns — R5); **`B17-001` create IA**; **`B17-002` list filters**; **`B17-003` exact clone bar**; **`B17-004` i18n + Money**; **`B17-005` store-switch isolation (critical)**.  
**Depends on:** Batch 16 ACCEPT (entities, catalog adoption, Pages history honesty).  
**Human amendment 2026-08-09:** two-step thin create is **not** deferred — §3.11 / R18; list filters/chrome §3.10 / R17; **exact SC clone** (§4.4.2 / R19); **i18n + Money (§4.9 / R20–R21)**; **security / store-switch isolation (§3.5.2 / R22 / B17-005)** — switching stores must not expose the other store’s data. Standing completeness §3.12. Analyst verify with depth + security checklist; concrete coder feedback.

**Analyst REJECT 2026-08-09 (`REWORK`):** Product streams B/C/E/F largely verified. **P0 = B17-005 / R22.** Smoking gun: `AdminShell.onSwitchStore` does `router.push(…/store/${next})` without `/enter` — URL chrome ≠ session store. Fix shell + org links + layout mismatch guard; re-proof S1–S8 (`acme-us` ↔ `acme-in`; US rows **Linen apron** / **Untitled** must not appear under India). Do not regress invitations/revisions/create/filters. Bad-sort 422 is **B17-010** (not B17-005).

**Out of scope:** Fake App ads metrics/campaigns, fake invite Accept without email, Restore over timeline without body snapshots (R5), npm `@shopify/*`

---

## Hour budget (binding)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC Org invites/roles + Pages revisions + App ads walk** | 0.75–1.0 | Walk SC invite/roles; Pages version restore if any; Partner App ads. Field checklist in BLOCK B. |
| **B · Organization invites or roles** | 1.0–1.25 | Invite with real email path **or** custom roles list real/honest — no half-invite (R5). |
| **C · Pages revisions product** | 0.75–1.0 | Body-snapshot revisions table + restore **or** deepen schedule if model exists — History alone is already ACCEPT; this is the next product wedge. |
| **D · App ads first real slice** | 0.75–1.0 | First real entity (campaign draft / placement request) with persist — **or** keep honesty and deepen another stream. **Never** invent impressions/spend (R5). |
| **E · Create IA (§3.11 / B17-001)** | 0.75–1.0 | **Products + Pages** (then collections/blog posts if wall): Add → draft-on-enter → **same** detail editor — no thin stub form. Prove browser: Add product lands on full editor in one hop. |
| **F · List filters chrome (§3.10 / B17-002) + compose** | 0.5–0.75 | Products list: at least **status** (and ideally vendor/type) facet filters via URL tokens + `IndexFilters` chooser; `@deservefirst/ui` only; no merchant leak. |
| **G · If wall &lt; ~4.5h** | remaining | Catalog per-buyer offering, entity tax id/address, or partner search content — real or honest only. |

**Hand-off rule:** Wall &lt; 3h with B–E incomplete → **REJECT R9**. Brief on disk before coding starts. Stream E is mandatory (human amendment).

---

## Why this pack

Batch 16 closed Org **entities**, Catalog **adoption**, and Pages **history honesty**. Remaining: invites/roles; real **revisions** (snapshots); App ads still honesty-only since Batch 13. Human 2026-08-09 also made **create IA** and **list chrome/filters** binding acceptance — not future-plan.

## Proof required

1. Org: invite or roles real/honest.  
2. Pages: revision restore **or** schedule real — not a dead Restore.  
3. App ads: real entity **or** explicit skip with another stream deepened.  
4. **Create:** Add product and Add page → one hop to full editor (B17-001).  
5. **Filters:** Products status (or equivalent) facet works from list chrome (B17-002) — or honest progress + remaining debt named.  
6. **Exact clone:** for every touched screen, BLOCK B lists §4.4.2 PARTIAL/MISSING rows; analyst depth-verifies (R19).  
7. **Security:** store-switch isolation proof (§3.5.2 / B17-005) — no foreign-store data (**R22**).  
8. Multi-hour wall.

## Done when

At least two of B/C/D browser-accepted, **stream E create IA shipped for product+page**, hour budget largely consumed, **no silent looks-like ACCEPT**, and **store-switch isolation proven or filed as REJECT R22 with repro**.
