# Batch 16 — Agent brief (Org entities/invites + Catalog adoption + Pages revisions honesty)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§3.6.1**, **§4.4 / §4.4.1**, §4.6, §5–§6 · ADR 0006  
**Sized for:** ~**4.5–6 hours** continuous coding-agent work — **binding**.  
**Recent pattern:** Batches 12–15 ACCEPTed on product with ~23–90m walls. This pack **must** consume the window.  
**Gaps:** `B03-003` Org business entities / user invites / roles remainder; Catalog **merchant adoption** (lines → store products); `B02-004` Pages revisions / schedule honesty or first real slice.  
**Depends on:** Batch 15 ACCEPT (org rename+users, Pages toolbar, catalog items).

**Out of scope:** Fake App ads campaigns, npm `@shopify/*`, fake invites that send no email, dead revision UI (R5)

---

## Hour budget (binding)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC Org entities/users + Catalog adoption + Pages revisions walk** | 0.75–1.0 | Walk SC org entities / invite / roles; catalog→product adoption if any; Pages revisions/schedule. Field checklist in BLOCK B. |
| **B · Organization entities or invites** | 1.25–1.5 | Add/edit business entity **or** invite flow with real email path / honest “not part of this install” — no fake Accept buttons. |
| **C · Catalog merchant adoption** | 1.0–1.25 | First real import: partner catalog lines → products in a store the seat can write — **or** honest empty with declared model. Tenant boundary preserved (R7). |
| **D · Pages revisions / schedule honesty** | 1.0–1.25 | Real revision list **or** honest “not part of this install”; if schedule exists in model, wire it — no dead schedule picker. |
| **E · Compose / R13 / visual** | 0.5 | `@deservefirst/ui` only; no merchant/partner leak. |
| **F · If wall &lt; ~4.5h** | remaining | Org roles/security honesty, App ads first real entity (no fake campaigns), or Pages table/image toolbar — real or honest only. |

**Hand-off rule:** Wall &lt; 3h with B–D incomplete → **REJECT R9**. Brief on disk before coding starts.

---

## Why this pack

Batch 15 closed Org **rename/users**, Pages **toolbar**, and Catalog **partner-owned lines**. Remaining Org depth is entities/invites/roles; Catalog needs **adoption** (the model Batch 15 chose); Pages still lack revisions/schedule (§9.3).

## Proof required

1. Org: entity write **or** invite honesty/real.  
2. Catalog: adoption creates store products **or** honest empty.  
3. Pages: revisions/schedule real or honest.  
4. Multi-hour wall.

## Done when

At least two of B/C/D browser-accepted and hour budget largely consumed.
