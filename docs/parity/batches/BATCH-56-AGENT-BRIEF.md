# Batch 56 — Agent brief (≥20h: blogs admin screen for blog-title translations **or** handle URL decision kickoff)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, **§4.9.4 / R32 / §9.24**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.24**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — merchant-reachable blog translations **or** honest URL/handle plan.  
**Depends on:** Batch 55 **ACCEPT** (page+article panels + AJAX section locale; **B55-005** blog title still English because no blogs screen).  
**Do not regress:** path locale; within/rootPath; Core translations + reason/params; four entity panels (product/collection/page/article); section locale wiring; Timeline; Metafields; import; SSRF; HookManager; pilots; allowlist zeros.

**Sizing note:** Batches 31–55 walls ≪20h (Batch 55 ~40m). Prefer **B55-005**: land a minimal merchant **blogs** screen + blog title Translations panel + storefront overlay (do **not** ship API-only). Alternate: documented §37.6 handle-translation decision + thinnest safe first slice — or giftCards.manage seat for **B52-004** if human prioritizes. Do **not** invent HookManager keys. **§9.24** on any new/touched refusal.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; half handle-translation without URL plan; undeclared hooks; machine-fill French UI; invisible table-name params.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece (pick one)** | 10.0 | Blogs screen + blog title translations end-to-end **or** handle URL decision + first safe slice. |
| **B · Companion or dated** | 3.0 | Storefront `/fr-ca/blogs/news` title FR; date policies/metaobjects if still unreachable. |
| **C · Locale / panel / import / SSRF regression** | 2.0 | Re-prove four panels + AJAX sections FR + path model + open-redirect + Timeline + Metafields + import + SSRF. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; debt 0/0/0; literal table names. |
| **E · Pilot regression** | 2.5 | HookManager; SEO; stale; header/footer; sitemap; acme-us facets 3/3/4; Shirts; gift if seat; request R32; page-2; LIVE_ARTICLE; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | **§9.24**; en+fr keys; no API-only capabilities. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; localization `return_to`; gift codes never clear; SSRF intact. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. New English-only refusals → **R32**. API-only blog translations → **R5**. Undeclared hooks → **R10**. Allowlist expand → **R30**.

---

## Why this pack

Batch 55 closed API-only page/article panels and AJAX English fragments. Blog titles remain English because there is still **no blogs screen** (**B55-005**) — shipping the endpoint alone would repeat B55-001.

## Proof required

1. Chosen centerpiece end-to-end (merchant can save FR blog title; storefront shows it).  
2. Four panels + FR suggest/recommendations/pickup still green.  
3. Pilots + HookManager catalogue honesty.  
4. Wall honesty vs ≥20h; R32 same-batch if any new refusal.

## Concrete coder notes

- Seed: `dev@acme.test`; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Facets **3/3/4** = **acme-us**.  
- Section IDs on demo theme: `predictive-search`, `api-product-recommendation`, `api-pickup-availability`.  
- Gift E2E may stay seat-blocked (**B52-004**).
