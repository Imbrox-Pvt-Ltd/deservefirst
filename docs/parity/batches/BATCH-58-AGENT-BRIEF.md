# Batch 58 — Agent brief (≥20h: handle URL translation — written plan + first complete slice **or** none)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, **§4.9.4 / R32 / §9.24**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.24**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — §37.6 translated addresses.  
**Depends on:** Batch 57 **ACCEPT** (policies translated on existing editor; **B57-004** handles are all that remain).  
**Do not regress:** policy panel + FR `/policies/…`; blogs screen; six entity panels; AJAX locale; path locale; Core translations + reason/params; Timeline; Metafields; import; SSRF; HookManager; pilots; allowlist zeros.

**Sizing note:** Batches 31–57 walls ≪20h (Batch 57 ~25m). Centerpiece is **B57-004**: translated **handles** are a second URL per record per language. The three parts **must land together or not at all**: (1) a router that resolves both the source handle and the translated one, (2) redirects when a merchant edits either, (3) canonicals / hreflang that pick one address. Any two of three → 404s or duplicate content. **Write the plan in BLOCK B before or with the code.** Do **not** enable handle in the translation panel without (1)–(3). Metaobject entries declare only `handle` — they are this decision, not a side quest. Alternate if human reorders: migrate **B57-005** (`policy.notWritten` params should be a kind key, not English `POLICY_SHAPES.label`) — that is **not** enough for Stream A. Do **not** invent HookManager keys. **§9.24** on any new/touched refusal.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; half handle-translation; undeclared hooks; machine-fill French UI; invisible table-name params; Blogs nav section.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece** | 10.0 | Written §37.6 handle plan + first complete slice (router+redirects+canonicals for **one** entity) **or** date why none shipped. |
| **B · Companion or dated** | 3.0 | If slice: product handle FR URL 200 + 301 from old/source as designed. Metaobjects dated if still waiting. |
| **C · Locale / panel / import / SSRF regression** | 2.0 | Re-prove FR policy + blogs + six panels + AJAX + path model + open-redirect + Timeline + Metafields + import + SSRF. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; debt 0/0/0; literal table names. |
| **E · Pilot regression** | 2.5 | HookManager; SEO; stale; header/footer; sitemap; acme-us facets 3/3/4; Shirts; gift if seat; request R32; page-2; LIVE_ARTICLE; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | **§9.24**. If policy refusals touched: **B57-005** kind key not English label. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; localization `return_to`; gift codes never clear; SSRF intact. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. Half handle-translation (panel without router/redirects/canonicals) → **R5**. New English-only refusals → **R32**. Undeclared hooks → **R10**. Allowlist expand → **R30**.

---

## Why this pack

Every merchant-text entity now has a screen and a storefront reader. The only remaining translatable field is **handle**, which is an address. Taking half of it is worse than none.

## Proof required

1. Written plan in BLOCK B (router + redirects + canonicals). If a slice shipped: one entity’s translated handle is reachable, old URL redirects, canonicals pick one. If none shipped: dated honestly, not a half-panel.  
2. FR policy + blogs + six panels + AJAX still green.  
3. Pilots + HookManager catalogue honesty.  
4. Wall honesty vs ≥20h; R32 same-batch if any new refusal.

## Concrete coder notes

- Seed: `dev@acme.test`; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Facets **3/3/4** = **acme-us**.  
- Gift E2E may stay seat-blocked (**B52-004**).  
- Policy handles are derived (`refund-policy` etc.) — translating those is still an address change.  
- Do not add a Blogs nav item.
