# Batch 13 — Agent brief (Dev Dashboard Apps monitoring + App ads honesty)

**Status:** **ACCEPT** (analyst 2026-08-09).  
**Note:** This file was **missing when the coding agent ran**. Scope was taken from BLOCK A + `ACTIVE-AGENT-ISSUE.md` Current batch table. Retained here so the gap-register link is not fiction, and so the next ACCEPT does not repeat the miss.

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§3.6.1**, **§4.4 / §4.4.1**, §4.6, §5–§6 · ADR 0006  
**Sized for:** ~**4.5–6 hours** (intended; actual wall ~90m — product bar met).  
**Gaps:** `B03-005` Apps logs/webhooks; `B03-003` App ads honesty (no fake campaigns).  
**Out of scope:** Fake App ads campaigns, Catalog items, npm `@shopify/*`, Organization admin (→ Batch 14)

---

## Hour budget (intended)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC Dev Dashboard walk** | 0.75–1.0 | App versions → logs / webhooks; App ads. |
| **B · App API logs** | 1.25–1.5 | Filterable logs at contracted URL — real or honest empty. |
| **C · Webhooks monitoring** | 1.0–1.25 | App endpoints + deliveries across installs. |
| **D · App ads** | 0.75–1.0 | Honest “not sold here” — no fake campaigns (R5). |
| **E · Compose / visual** | 0.5 | R13/R8; no merchant leak. |
| **F · Continue** | remaining | Org admin → deferred to Batch 14. |

## Shipped (accepted)

- `B13-001` filterable app logs (`PartnerModuleController`)  
- `B13-002` app webhook monitoring (install-scoped)  
- `B13-003` App ads honesty at `partnerPaths.ads` (not advertised on the partner rail)
