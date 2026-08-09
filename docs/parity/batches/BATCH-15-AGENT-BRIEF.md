# Batch 15 — Agent brief (Org writes/users + Pages editor toolbar + Catalog items)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§3.6.1**, **§4.4 / §4.4.1**, §4.6, §5–§6 · ADR 0006  
**Sized for:** ~**4.5–6 hours** continuous coding-agent work — **binding**.  
**Recent pattern:** Batches 12–14 ACCEPTed on product with ~22–90m walls. This pack **must** consume the window — do not hand off after one surface.  
**Gaps:** `B03-003` Organization writes / users / roles remainder; `B02-004` Pages rich-text **editing surface** (toolbar that saves what it shows); Catalog **items/membership** (B03-003 Catalogs product depth).  
**Depends on:** Batch 14 ACCEPT (Org details read, partner search, body sanitiser).

**Out of scope:** Fake App ads campaigns, npm `@shopify/*`, inventing org users that are not stored, dead formatting toolbar (R5)

---

## Hour budget (binding)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC Org users + Pages editor + Catalog items walk** | 0.75–1.0 | Walk SC organization users/roles and Pages body toolbar; Catalog product membership if present. Field checklist in BLOCK B. |
| **B · Organization writes / users** | 1.25–1.5 | At least one real write on Org details (rename **or** add business entity) **and/or** org users list real-or-honest at `organizationPaths.users` — no fake staff grid. |
| **C · Pages rich-text toolbar** | 1.0–1.25 | Owned-kit body editor that inserts allow-listed markup the sanitiser accepts; Save → reload → storefront round-trip. No dead buttons. |
| **D · Catalog items / membership** | 1.0–1.25 | First real slice: add/remove products (or honest empty with model) on a catalog detail — no fake membership table. |
| **E · Compose / R13 / visual** | 0.5 | Org + Content via `@deservefirst/ui`; merchant rail clean; R8. |
| **F · If wall &lt; ~4.5h** | remaining | Org roles/security honesty, partner search content index, or Pages revisions honesty — real or honest only. |

**Hand-off rule:** Wall &lt; 3h with B–D incomplete → **REJECT R9**. Brief is on disk before coding starts.

---

## Why this pack

Batch 14 closed Org **read**, partner **search**, and body **sanitise-on-write**. Remaining: Org **writes/users**, a real **editing surface** (textarea + HTML is not the SC job), and Catalog **items** after the Catalogs module landed empty of membership.

## Proof required

1. Org: a write persists **or** users screen is honest/real.  
2. Pages: toolbar inserts markup → save → storefront shows it (sanitised).  
3. Catalog: membership change persists **or** honest empty.  
4. Multi-hour wall.

## Done when

At least two of B/C/D browser-accepted and hour budget largely consumed.
