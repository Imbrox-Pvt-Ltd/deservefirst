# Batch 52 — Agent brief (≥20h: product Translations panel **or** HookManager next call site)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.23**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — admin honesty **or** platform hooks.  
**Depends on:** Batch 51 **ACCEPT** (B51-001 live Timeline; B51-002 toolkit-kind test; B51-003/004 dated; dialect:check 28/28).  
**Do not regress:** Timeline history + comments; Metafields panel; metafield import; Image Src SSRF; variant grouping; tags/collections; soft-delete refuse; B47-001 option_values; HookManager `admin.menu` 26/20/4/2; four SEO writers; stale-redirect; header/footer; sitemap; Products facets; gift-card; request R32; allowlist zeros.

**Sizing note:** Batches 31–51 walls all ≪20h (Batch 51 at ~5h15m — twenty-first consecutive). Centerpiece is **one** of: **(1) B51-004** replace the product Translations panel’s hardcoded dead controls with a real feature — store locales + read/write on `products_translations` + honest empty when no locales / no rows (half a panel that still saves nowhere is **REJECT R5** — this is a missing feature, not a reconnect); **(2) B45-001** next HookManager call site with an explicit contract and a **genuine** caller only. Prefer **(1)**. Do **not** invent a hook consumer. Do **not** machine-fill French absent keys as a substitute for product translations. Name skips if wall &lt;10h.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; machine-translated `fr` UI keys as the centerpiece; inventing gift-card liability charts; undeclared hook catalogue entries; opening core status filters; sweeping B51-003’s 7,554 orphan timeline rows without a hard-delete product decision; weakening SSRF.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece (pick one)** | 10.0 | **Either** B51-004 live Translations (locales from store settings + write path + panel) **or** B45-001 next hook with genuine caller + contract + catalogue honesty. Browser/API proof. |
| **B · Companion slice or dated** | 3.0 | Empty states; validation. Second hook only if first green. |
| **C · Timeline / panel / import / SSRF regression** | 2.0 | Re-prove Timeline history+comment; Metafields panel; metafield import; Image Src SSRF; variants; soft-delete; B47-001. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; writes through adapter; satellites stay store-scoped. |
| **E · Pilot regression** | 2.5 | HookManager nav; SEO; stale; header×8 footer×2; sitemap; **acme-us facets 3/3/4**; Shirts=3; gift-card; request R32; page-2; LIVE_ARTICLE; payableMinor; R22; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | i18n on touched UI (en+fr). |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; gift codes never clear; no R33 hook regressions; SSRF intact. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. Half-fake Translations panel → **R5**. Undeclared hook keys → **R10**. Opening core status filters → **R33**. Expanding API allowlist → **R30**. Weakening SSRF → **R22**.

---

## Why this pack

Batch 51 closed the Timeline lie. The last invented panel on the product screen is Translations — and unlike Timeline/Metafields there is **no data behind it**. Close it as a real feature or advance HookManager with a real caller — not a dressed emptiness.

## Proof required

1. Chosen centerpiece end-to-end with honest empty/error states.  
2. Timeline + Metafields panel + import + Image Src SSRF + variants + soft-delete + B47-001 still green.  
3. HookManager catalogue honesty + SEO + stale + pilots still green (**facets = acme-us**).  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with proof; B preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`. Admin switch-store for demo (`store_sf_demo`).  
- Soft: human revisit §3.6.1; French 161 UI keys human-only (not this panel’s data); B46-002 / B45-001 / B51-003 remain dated if not chosen.  
- Gift counts: **name the store** (acme-us vs demo). Soft-delete only your probes.  
- Facets **3/3/4** = **acme-us** (`X-Store-Id: seed-store-us`).  
- Restore `prd_sf_demo` metafields if PATCHed. Clean timeline rows for products you create.  
- Leftovers (b47/b48/b50, B48 SEO probe, orphan timeline mass) — leave unless blocking.
