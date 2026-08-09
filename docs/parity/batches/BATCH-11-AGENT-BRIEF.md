# Batch 11 — Agent brief (Store Settings tree depth — B01-007 debt)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§3.6.1**, **§4.4 / §4.4.1**, §4.6, §5.14, §5–§6 · ADR 0006  
**Sized for:** ~**4.5–6 hours** continuous coding-agent work — **binding**.  
**Recent miss:** Batches 05–10 first passes often closed in ~20–90m. This pack must **consume the window** with Settings product depth — not a polish of one section.  
**Gaps:** `B01-007` Settings tree + list internals debt; deep-linkable settings sections vs SC Online Store / Settings.  
**Depends on:** Batch 07 store chrome ACCEPT; existing `/store/{h}/settings/[[...section]]` overlay.

**Out of scope:** Fake Discounts/Markets products, App ads campaigns, npm `@shopify/*`, rich-text page editor (Batch 10 debt), Partner Catalog items

---

## Hour budget (binding — do not skip streams)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC Settings walk** | 0.75–1.0 | Walk SC Settings index + ≥4 sections (General, Checkout, Shipping/Taxes or Payments, Domains/Online Store). Capture or cite shots; checklist of section ids vs DF. Ask human for SC login if needed — **do not** early-exit claiming “no capture”. |
| **B · Settings IA / deep links** | 1.0–1.25 | Settings index + section nav: every declared section deep-links (`/settings/{section}`), selected state correct, honest “not part of this install” for unsupported sections (R5). No dead nav rows. |
| **C · General + store identity writes** | 1.0–1.25 | General (or equivalent): name, contact, address/currency fields that already exist — **save → reload persists**. Domain tests + browser proof on `acme-us`. |
| **D · Checkout / customer accounts slice** | 0.75–1.0 | One commerce-adjacent settings surface with real persist (or honest omit if module absent). No toggles that no-op (R5). |
| **E · Domains / Online Store settings** | 0.5–0.75 | Domains screen (`/settings/domains` or contracted path): list/add honesty or real DNS status already modeled; visual family vs store chrome (R16). |
| **F · If wall &lt; ~4.5h** | remaining | **Mandatory continue:** Users & permissions settings entry, policies/legal pages link, or Notifications honesty + one real write path. Do **not** hand off early. |

**Hand-off rule:** Wall &lt; **3h** with A–E incomplete → **REJECT R9**. “Needs product decision” is not an exit while F items remain implementable.

---

## Why this pack

Batch 10 closed Pages SEO + redirects + Files density. Store **Settings tree** is the remaining B01-007 chrome debt and a Magento/WP admin wedge — merchants live in Settings. Overlay exists; depth vs SC is unproven.

## Requirements / ADR / contracts

| Cite | Why |
|---|---|
| Gap B01-007 | Settings tree debt |
| `storePaths` / settings routes | Deep-link contracts |
| §4.6 / R13 | Settings sections via compose / module contributions where applicable |
| §4.7 / R5 | Real saves; no dead toggles |
| §4.4.1 / R16 | Overlay density via `@deservefirst/ui` |
| ADR 0006 | No `@shopify/polaris*` |

## Required design (detail)

### IA
- Index lists sections SC expects (or honest subset with labels that match jobs).  
- Opening a section updates URL and keeps Settings selected in the rail.  

### Writes
- Prefer wiring existing `platform/settings` / module settings — do not invent parallel stores.  
- Optimistic concurrency / version if already used elsewhere.  

### Visual
- Match Batch 07 admin family; Settings overlay should not look like a sparse card dump.  

## Non-goals

- Full Payments/Shipping product modules  
- App ads / Partner Org admin  
- npm `@shopify/*`  

## Proof required

1. Browser `acme-us`: open Settings → change General field → save → reload → value persists.  
2. Deep link `/store/acme-us/settings/{section}` lands with correct selection.  
3. Unsupported sections honest (R5).  
4. R8/R13; multi-hour wall; streams A–E in `files_changed`.

## Rejection reminders

R5 dead toggles · R9 thin polish / ≪3h with incomplete streams · R10 half-settings · R13 closed Settings · R8 Shopify packages · R16 sparse overlay

## Done when

Settings tree depth slice browser-accepted (IA + ≥1 real persist surface + domains/checkout honesty-or-real); hour budget largely consumed.
