# Batch 49 — Agent brief (≥20h: HookManager next call site **or** metafield import)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.23**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — platform hooks **or** migration/import depth.  
**Depends on:** Batch 48 **ACCEPT** (B47-002 Image Src SSRF-safe with all seven checks; B48-001/002/003; dialect:check 28/28; debt 0/0/0).  
**Do not regress:** Image Src SSRF fetch + product_images; variant grouping + signature match; tags/collections; soft-delete handle refuse; B47-001 option_values; HookManager `admin.menu` 26/20/4/2; four SEO writers; stale-redirect; header/footer; sitemap; Products facets; gift-card; request R32; allowlist zeros.

**Sizing note:** Batches 31–48 walls all ≪20h (Batch 48 at ~5h40m — eighteenth consecutive). Centerpiece is **one** of: **(1) B45-001** next HookManager call site with an explicit contract and a real caller (lifecycle / form / list contribution — **no undeclared catalogue keys**, **R10** / **R33**; do not open core status enums to filters); **(2) B44-001 metafields** only if definition mapping is explicit (what happens when the definition does not exist yet — refuse vs create vs ignore with report). Prefer (1). Name skips if wall &lt;10h. Do **not** machine-fill French. Do **not** half-weaken the Image Src SSRF checklist.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; machine-translated `fr`; inventing gift-card liability charts; undeclared hook catalogue entries; opening core order/request status filters; durable one-off job theatre (B46-002 stays dated unless measured need returns); weakening SSRF checks.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece (pick one)** | 10.0 | **Either** B45-001 next hook key with contract + call site + tier gate + catalogue honesty **or** metafield import with definition map + honest ignored/refused report. Browser/API proof. |
| **B · Companion slice or dated** | 3.0 | Second hook call site only if first is green — else date. Metafields only with definition map. |
| **C · Import / soft-delete / SSRF regression** | 2.0 | Re-prove Image Src SSRF (at least one refuse + one success); variants; B44-005 refuse; tags+collections; B47-001 SF pickers. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; writes through adapter; satellites stay store-scoped. |
| **E · Pilot regression** | 2.5 | HookManager nav; SEO; stale; header×8 footer×2; sitemap; **acme-us facets 3/3/4** (name the store); Shirts=3; gift-card; request R32; page-2; LIVE_ARTICLE; payableMinor; R22; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | i18n on touched UI (en+fr). |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; gift codes never clear; no R33 hook regressions; Image Src guard still refuses literals + private. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. Undeclared hook keys → **R10**. Opening core status filters → **R33**. Expanding API allowlist → **R30**. Weakening SSRF → **R22**. Silent drop of claimed metafields → **R5**.

---

## Why this pack

Batch 48 closed the last common export column that was a security design. Import remainder is metafields (needs a definition map). HookManager still has only `admin.menu` — the next real call site is the extensibility proof §4.11 asks for. Prefer the hook with a contract over inventing metafield theatre.

## Proof required

1. Chosen centerpiece end-to-end with honest failures.  
2. Image Src SSRF + variants + soft-delete + tags + B47-001 still green.  
3. HookManager catalogue honesty + SEO + stale + pilots still green (**facets = acme-us**).  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with proof; B preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Soft: human revisit §3.6.1; French 161 human-only; B46-002 remains dated.  
- Gift counts: **name the store** (acme-us vs demo). Soft-delete only your probes.  
- Facets **3/3/4** = **acme-us** (`X-Store-Id: seed-store-us`) — do not fail demo/Hydrogen catalogue.  
- Soft-deleted `b47-*` tag satellites may still exist — leave unless blocking; do not invent a cascade delete mid-batch.
