# Batch 14 — Agent brief (Organization admin + partner search + Pages rich-text slice)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§3.6.1**, **§4.4 / §4.4.1**, §4.6, §5–§6 · ADR 0006  
**Sized for:** ~**4.5–6 hours** continuous coding-agent work — **binding**.  
**Recent miss:** Batch 13 ACCEPTed on product (~90m wall) but **`BATCH-13-AGENT-BRIEF.md` was never written** after Batch 12 ACCEPT — instruction-loop failure. This brief **must exist before** the coding agent starts; do not invent streams.  
**Gaps:** `B03-003` Organization admin remainder; `B10-004` partner top-bar search; `B02-004` Pages rich-text / body depth (first real slice — no fake WYSIWYG).  
**Depends on:** Batch 13 Apps monitoring + App ads honesty ACCEPT; Batch 10 Pages SEO slice.

**Out of scope:** Fake App ads campaigns, Catalog membership/items, npm `@shopify/*`, full SC Org admin pixel twin, inventing a search that queries nothing (R5)

---

## Hour budget (binding)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC Org + partner search + Pages editor walk** | 0.75–1.0 | Walk SC organization settings (details / users) and partner top-bar search behaviour; Pages body editor. Capture or ask human; field checklist in BLOCK B. |
| **B · Organization admin surface** | 1.25–1.5 | Serve contracted `organizationPaths` (at least `root` + `details`, preferably `users` honesty or real list): real org-scoped data **or** honest “not part of this install” — **no** merchant-rail leak; compose/nav only if destinations resolve (R5/R13). |
| **C · Partner top-bar search (B10-004)** | 1.0–1.25 | Wire `PartnerFrame` search for partner + Dev Dashboard shells to a **real** query (stores / apps / catalogs the seat can see) with results UI — or keep absent and document why if no index exists yet (but then close a different stream F item). Prefer real: `parity:visual` mismatch exists until something searchable is wired. |
| **D · Pages rich-text / body slice** | 1.0–1.25 | First real editor slice for page body: sanitised HTML persist + storefront render **or** owned kit editor that saves what it shows. No dead toolbar. Domain tests for XSS refusal / round-trip. |
| **E · Compose / R13 / visual** | 0.5 | Org + partner search chrome via `@deservefirst/ui`; no `@shopify/*`; merchant admin free of partner/org leak. |
| **F · If wall &lt; ~4.5h** | remaining | Deepen Org users/roles honesty→real, or partner API-client search results, or Pages revision honesty — real or honest only. |

**Hand-off rule:** Wall &lt; 3h with B–D incomplete → **REJECT R9**. Do not invent Org dashboards or fake search hits.

---

## Why this pack

Batch 13 closed Dev Dashboard **logs/webhooks** and **App ads honesty**. Remaining B03-003 is **Organization admin** (`organizationPaths` declared, nothing served). Partner chrome still fails `parity:visual` on **B10-004** search. Pages SEO is ACCEPT; **rich text** is the next WordPress-grade content wedge (§9.3).

## Proof required

1. Seed org: open `organizationPaths.details` (or documented honesty URL) — real fields or honest empty; no fake users grid.  
2. Partner (or Dev) top bar: search finds at least one real entity the seat owns, **or** explicit debt with no dead control.  
3. Pages: body edit → save → reload → storefront shows the same content (sanitised).  
4. Merchant `/store/acme-us` rail unchanged (no Org/partner leak).  
5. Multi-hour wall.

## Done when

B03-003 Org slice and/or B10-004 and/or Pages rich-text browser-accepted; hour budget largely consumed; this brief was on disk before coding started.
