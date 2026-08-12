# Batch 51 — Agent brief (≥20h: HookManager next call site **or** merchant-visible honesty)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.23**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — platform hooks **or** admin/storefront honesty.  
**Depends on:** Batch 50 **ACCEPT** (B49-003 live Metafields panel; B50-001 shared writer; B50-002 blank-clears; dialect:check 28/28).  
**Do not regress:** Metafields panel (defs+values+save; empty state; no invent defs); metafield import; Image Src SSRF; variant grouping; tags/collections; soft-delete refuse; B47-001 option_values; HookManager `admin.menu` 26/20/4/2; four SEO writers; stale-redirect; header/footer; sitemap; Products facets; gift-card; request R32; allowlist zeros.

**Sizing note:** Batches 31–50 walls all ≪20h (Batch 50 at ~5h15m — twentieth consecutive). Centerpiece is **one** of: **(1) B45-001** next HookManager call site with an explicit contract and a **genuine** caller (lifecycle / form / list — **no undeclared catalogue keys**, **R10** / **R33**; do not open core status enums). Only take this if you can name the caller before writing the key. **(2)** A merchant-visible honesty gap of similar weight (another dead control found by reading, or a storefront/admin mismatch like B47-001 / B49-003). Do **not** invent a hook consumer to have a centerpiece. Name skips if wall &lt;10h. Do **not** machine-fill French. Do **not** weaken SSRF or half-fake the Metafields panel.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; machine-translated `fr`; inventing gift-card liability charts; undeclared hook catalogue entries; opening core order/request status filters; inventing metafield definitions from CSV; durable one-off job theatre (B46-002 stays dated unless measured need returns).

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece (pick one)** | 10.0 | **Either** B45-001 next hook key with contract + real call site + tier gate + catalogue honesty **or** one merchant-visible honesty gap closed end-to-end. Browser/API proof. |
| **B · Companion slice or dated** | 3.0 | Second hook call site only if first green — else date. Do not invent callers. |
| **C · Panel / import / SSRF regression** | 2.0 | Re-prove Metafields panel (GET/PATCH + empty state) + metafield import + Image Src SSRF + variants + soft-delete + B47-001. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; writes through adapter; satellites stay store-scoped. |
| **E · Pilot regression** | 2.5 | HookManager nav; SEO; stale; header×8 footer×2; sitemap; **acme-us facets 3/3/4** (name the store); Shirts=3; gift-card; request R32; page-2; LIVE_ARTICLE; payableMinor; R22; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | i18n on touched UI (en+fr). |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; gift codes never clear; no R33 hook regressions; SSRF intact; panel still refuses unknown keys. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. Undeclared hook keys → **R10**. Opening core status filters → **R33**. Expanding API allowlist → **R30**. Weakening SSRF → **R22**. Half-fake panel regression → **R5**.

---

## Why this pack

Batch 50 closed the Metafields lie. HookManager still has only `admin.menu`. Take a real second call site **or** another honesty gap — not a catalogue entry with no caller.

## Proof required

1. Chosen centerpiece end-to-end with honest empty/error states.  
2. Metafields panel + import + Image Src SSRF + variants + soft-delete + B47-001 still green.  
3. HookManager catalogue honesty + SEO + stale + pilots still green (**facets = acme-us**).  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with proof; B preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`. Admin switch-store for demo (`store_sf_demo`).  
- Soft: human revisit §3.6.1; French 161 human-only; B46-002 remains dated.  
- Gift counts: **name the store** (acme-us vs demo). Soft-delete only your probes.  
- Facets **3/3/4** = **acme-us** (`X-Store-Id: seed-store-us`). acme-us storefront theme may be missing — prove facets via API if SF 404.  
- Restore `prd_sf_demo` metafields if you PATCH them (`Wash cool, dry flat.` / `1200`).  
- Leftovers from prior verifies (b47 tags, b48 images, B48 SEO probe) — leave unless blocking.
