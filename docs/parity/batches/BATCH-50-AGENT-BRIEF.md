# Batch 50 — Agent brief (≥20h: product Metafields panel **or** HookManager next call site)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.23**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — admin honesty **or** platform hooks.  
**Depends on:** Batch 49 **ACCEPT** (B44-001 metafield import against store definitions; B49-001/002/004; B49-003 dated; dialect:check 28/28).  
**Do not regress:** metafield import (no invent definitions; reader-shaped values); Image Src SSRF; variant grouping; tags/collections; soft-delete refuse; B47-001 option_values; HookManager `admin.menu` 26/20/4/2; four SEO writers; stale-redirect; header/footer; sitemap; Products facets; gift-card; request R32; allowlist zeros.

**Sizing note:** Batches 31–49 walls all ≪20h (Batch 49 at ~5h20m — nineteenth consecutive). Centerpiece is **one** of: **(1) B49-003** replace the product Metafields panel’s hardcoded dead controls with the store’s real definitions + values + a save path (same honesty class as B41-005 SEO — half a panel is **REJECT R5**); **(2) B45-001** next HookManager call site with an explicit contract and a real caller (lifecycle / form / list — **no undeclared catalogue keys**, **R10** / **R33**; do not open core status enums). Prefer **(1)** — Batch 49’s import now writes data the screen still lies about. Name skips if wall &lt;10h. Do **not** machine-fill French. Do **not** weaken SSRF.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; machine-translated `fr`; inventing gift-card liability charts; undeclared hook catalogue entries; opening core order/request status filters; inventing metafield definitions from CSV; durable one-off job theatre (B46-002 stays dated).

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece (pick one)** | 10.0 | **Either** B49-003 live Metafields panel (definitions read + values read + save; remove hardcoded taxonomy.color/fabric stubs) **or** B45-001 next hook key with contract + call site + tier gate + catalogue honesty. Browser/API proof. |
| **B · Companion slice or dated** | 3.0 | If panel: empty-state when store has no defs. If hooks: second call site only if first green — else date. |
| **C · Import / SSRF regression** | 2.0 | Re-prove metafield import + Image Src SSRF + variants + soft-delete + B47-001. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; writes through adapter; satellites stay store-scoped. |
| **E · Pilot regression** | 2.5 | HookManager nav; SEO; stale; header×8 footer×2; sitemap; **acme-us facets 3/3/4** (name the store); Shirts=3; gift-card; request R32; page-2; LIVE_ARTICLE; payableMinor; R22; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | i18n on touched UI (en+fr). |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; gift codes never clear; no R33 hook regressions; SSRF intact. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. Hardcoded/fake panel half-fix → **R5**. Undeclared hook keys → **R10**. Opening core status filters → **R33**. Expanding API allowlist → **R30**. Weakening SSRF → **R22**.

---

## Why this pack

Batch 49 made imported metafields real in the database. The product screen still shows two invented fields that save nowhere. Close that lie, or advance HookManager with a real second call site — not both half-done.

## Proof required

1. Chosen centerpiece end-to-end with honest empty/error states.  
2. Metafield import + Image Src SSRF + variants + soft-delete + B47-001 still green.  
3. HookManager catalogue honesty + SEO + stale + pilots still green (**facets = acme-us**).  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with proof; B preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Soft: human revisit §3.6.1; French 161 human-only; B46-002 / B45-001 remain dated if not chosen.  
- Gift counts: **name the store** (acme-us vs demo). Soft-delete only your probes.  
- Facets **3/3/4** = **acme-us** (`X-Store-Id: seed-store-us`). acme-us storefront theme may be missing — prove facets via API if SF 404.  
- Leftovers from prior verifies (b47 tags, b48 images, B48 SEO probe) — leave unless blocking.
