# Batch 48 — Agent brief (≥20h: Image Src SSRF-safe **or** HookManager next call site)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.23**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — migration/import depth **or** platform hooks.  
**Depends on:** Batch 47 **ACCEPT** (multi-row variants + inventory; B47-001 storefront option_values; B47-002 images dated with SSRF design; dialect:check 28/28; debt 0/0/0).  
**Do not regress:** variant grouping + signature match; tags/collections; soft-delete handle refuse; HookManager `admin.menu` 26/20/4/2; four SEO writers; stale-redirect; header/footer; sitemap; Products facets; gift-card; request R32; allowlist zeros; storefront object+array `option_values`.

**Sizing note:** Batches 31–47 walls all ≪20h (Batch 47 at ~5h15m — seventeenth consecutive). Centerpiece is **one** of: **(1) B47-002** Image Src → files with the **full** SSRF checklist (http/https; post-DNS private/loopback refuse; redirect hop checks; stream byte cap; content-type allowlist; timeout; per-row dead-link decision) — half of that list is **REJECT**; **(2) B45-001** next HookManager call site with an explicit contract and a real caller (no undeclared catalogue keys — **R10** / **R33**). Prefer (1) if the security design can be completed end-to-end; otherwise (2). Name skips if wall &lt;10h. Do **not** machine-fill French. Do **not** open core status filters (**R33**).

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; machine-translated `fr`; inventing gift-card liability charts; undeclared hook catalogue entries; half-built remote fetch; metafields without definition mapping; durable one-off job theatre (B46-002 stays dated unless measured need returns).

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece (pick one)** | 10.0 | **Either** B47-002 Image Src SSRF-safe end-to-end (attach via files module; honest per-row failures; remove from silent drop / update ignoredColumns) **or** B45-001 next hook key with contract + call site + tier gate + catalogue honesty. Browser/API proof. |
| **B · Companion slice or dated** | 3.0 | If images: attach + report counters. If hooks: second call site only if first is green — else date. Metafields only with definition map. |
| **C · Import / soft-delete regression** | 1.5 | Re-prove variants + B44-005 refuse; tags+collections; B47-001 SF pickers still work. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; writes through adapter; satellites stay store-scoped. |
| **E · Pilot regression** | 2.5 | HookManager nav; SEO; stale paper-notebook; header×8 footer×2; sitemap; acme facets 3/3/4; Shirts=3; gift-card; request R32; page-2; LIVE_ARTICLE; payableMinor; R22; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | i18n on touched UI (en+fr). |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 1.0 | If images: every SSRF check proved (incl. DNS rebinding / private after resolve). Isolation; gift codes never clear; no R33 hook regressions. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (neither safe Image Src nor a real next hook call site) → **REJECT R9**. Half-built remote fetch → **REJECT R22**. Expanding API allowlist → **R30**. Undeclared hook keys → **R10**. Silent drop of claimed Image Src after claiming import → **R5**.

---

## Why this pack

Batch 47 closed variants and the storefront option-values contract. Images remain the last common export column and are deliberately dated with a security design — close that design **fully**, or advance HookManager with a real second call site. Do not invent a third half-feature.

## Proof required

1. Chosen centerpiece end-to-end with honest failures.  
2. Variants + soft-delete + tags/collections + B47-001 still green.  
3. HookManager catalogue honesty + SEO + stale + pilots still green.  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with proof; B preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Soft: human revisit §3.6.1; French 161 human-only; B46-002 remains dated.  
- Gift counts: **name the store** (acme-us vs demo). Soft-delete only your probes; leave no live gift leftovers (acme may still hold analyst leftovers — clean before measuring).  
- Facets **3/3/4** = acme-us.  
- Image Src: prefer files module attach; never log fetched URL credentials; never follow redirects to private space.
