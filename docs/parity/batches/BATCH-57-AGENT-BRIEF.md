# Batch 57 — Agent brief (≥20h: policy translations on existing editor **or** handle URL decision)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, **§4.9.4 / R32 / §9.24**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.24**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — remaining translatable surfaces that already have a merchant route.  
**Depends on:** Batch 56 **ACCEPT** (blogs screen + title translations; **B56-004** policies / handles / metaobject-handle dated).  
**Do not regress:** blogs list+detail+overlay; four entity panels; AJAX locale; path locale; Core translations + reason/params; Timeline; Metafields; import; SSRF; HookManager; pilots; allowlist zeros.

**Sizing note:** Batches 31–56 walls ≪20h (Batch 56 ~1h25m). Prefer **B56-004 policies**: the policy editor already exists at Settings → Policies (`/store/{handle}/settings/policies`) — wire the shared Translations panel + write path + storefront overlay so a French shopper reads a French refund policy. Do **not** ship API-only. Alternate: a documented §37.6 **handle-translation** decision with the thinnest safe first slice (router + redirects + canonicals together, or none). Metaobject entries declare only `handle` translatable — they collapse into the handle decision. Do **not** invent HookManager keys. **§9.24** on any new/touched refusal.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; half handle-translation; undeclared hooks; machine-fill French UI; invisible table-name params; a Blogs nav section (already decided: secondary action on Blog posts).

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece (pick one)** | 10.0 | Policy translations on existing editor end-to-end **or** handle URL decision + first safe slice. |
| **B · Companion or dated** | 3.0 | If policies: FR `/policies/refund-policy` (or equivalent). Date handles/metaobjects if still waiting. |
| **C · Locale / panel / import / SSRF regression** | 2.0 | Re-prove blogs screen + FR `/fr-ca/blogs/news` + four panels + AJAX + path model + open-redirect + Timeline + Metafields + import + SSRF. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; debt 0/0/0; literal table names. |
| **E · Pilot regression** | 2.5 | HookManager; SEO; stale; header/footer; sitemap; acme-us facets 3/3/4; Shirts; gift if seat; request R32; page-2; LIVE_ARTICLE; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | **§9.24**; en+fr keys; no API-only capabilities. Prefer migrate remaining `ContentInvariantError` throws if touched. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; localization `return_to`; gift codes never clear; SSRF intact. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. New English-only refusals → **R32**. API-only policy translations → **R5**. Undeclared hooks → **R10**. Allowlist expand → **R30**. Half handle-translation → **R5**.

---

## Why this pack

Batch 56 made blogs merchant-reachable and translated. Policies already have an admin screen and a storefront page; they are the next honest overlay. Handles remain a URL decision — do not take half of it.

## Proof required

1. Chosen centerpiece end-to-end (merchant saves FR policy; storefront shows it — **or** handle plan with routing+redirects+canonicals).  
2. Blogs screen + FR blog title + four panels + AJAX still green.  
3. Pilots + HookManager catalogue honesty.  
4. Wall honesty vs ≥20h; R32 same-batch if any new refusal.

## Concrete coder notes

- Seed: `dev@acme.test`; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Facets **3/3/4** = **acme-us**.  
- Gift E2E may stay seat-blocked (**B52-004**).  
- Do not add a Blogs nav item.  
- `policies_translations` is provisioned; keep table names literal for the tenancy guard (**B54-004**).
