# Batch 46 — Agent brief (≥20h: catalog import depth + soft-delete handle — B44-001 / B44-005) — **ACCEPT** (analyst 2026-08-13)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.23**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — migration/import depth.  
**Depends on:** Batch 45 **ACCEPT** (HookManager + `admin.menu` call site; dialect:check 28/28; debt 0/0/0; fitness 40).  
**Do not regress:** HookManager tier gate + catalogue honesty; product/redirect import; four SEO writers; stale-redirect; header/footer; sitemap; Products facets; gift-card; request R32; allowlist zeros.

**Sizing note:** Batches 31–45 walls all ≪20h (Batch 45 at ~5h20m — fifteenth consecutive). Centerpiece is **B44-001** import depth (what the foundation still drops) plus **B44-005** soft-deleted handle re-import minting `-2`/`-3`. Prefer real columns with callers+tests over aspirational HookManager lifecycle keys (**B45-001** stays dated until a contract exists). Name skips if wall &lt;10h. Do **not** machine-fill French. Do **not** open core status filters (**R33**).

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; machine-translated `fr`; inventing gift-card liability charts; declaring undeclared hook keys; full matching-on-re-import update semantics unless sized with blank-cell rules.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Import depth slice (B44-001)** | 8.0 | Carry **at least two** of: tags, collection membership, inventory qty, remote image fetch→files, or multi-row variant grouping — with browser/API proof and `ignoredColumns` updated. Name leftovers. |
| **B · Soft-delete handle honesty (B44-005)** | 4.0 | Re-import after soft-delete must **refuse or restore**, not mint `-2`/`-3` ghosts. Tests + live proof. |
| **C · One-off job OR dated (B44-002)** | 3.0 | Prefer one-off job runner so imports can exceed request bounds; else dated why cron-only remains and keep honest row caps. |
| **D · Dialect / adapter regression** | 1.0 | dialect:check 28/28+; import writes through adapter. |
| **E · Pilot regression** | 2.5 | HookManager nav shells 26/20/4/2; import baseline; SEO; stale paper-notebook; header×8 footer×2; sitemap; acme facets 3/3/4; Shirts=3; gift-card; request R32; page-2; LIVE_ARTICLE; payableMinor; R22; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | i18n on touched UI (en+fr). |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; import store-scoped; gift codes never clear; no R33 hook regressions. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A+B incomplete → **REJECT R9**. Silent drop of newly claimed columns → **R5**. Expanding API allowlist → **R30**. New undeclared hook catalogue entries → **R10**.

---

## Why this pack

Batch 45 locked HookManager with one honest call site. Merchant migration still loses tags/variants/images/etc., and soft-delete re-import can duplicate handles (**B44-005**). Close those before inventing more hook surfaces.

## Proof required

1. Import carries newly claimed columns end-to-end; ignored list honest.  
2. Soft-delete then re-import does not mint `-2`.  
3. HookManager nav + SEO + stale + pilots still green.  
4. Wall honesty vs ≥20h.

## Done when

A + B + H landed with proof; C preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Soft: human revisit §3.6.1; French 161 human-only; B45-001 hook lifecycle/form stays dated.  
- Facets **3/3/4** = **acme-us**; gift live count: name the **store** (acme vs demo).  
- Soft-delete only your probe gift cards.
