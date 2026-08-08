# Batch 09 — Agent brief (Partner Catalogs product — B03-003)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§3.6.1**, **§4.4 / §4.4.1**, §4.6, §5.14, §5–§6 · ADR 0006  
**Sized for:** ~**4.5–6 hours** continuous coding-agent work — **binding**.  
**Recent miss:** Batches 05–08 finished in ~18–45 minutes. That is an **undersized brief**, not a win (§3.6.1). This pack must **consume the window** with real Catalogs product depth.  
**Gaps:** `B03-003` Catalogs **product** (URL exists; module does not).  
**Depends on:** Batch 08 Dev Dashboard + Catalogs honesty ACCEPT.

**Out of scope:** Fake App ads campaigns (R5), npm `@shopify/*`, store Discounts/Markets, Settings tree, rebuilding Apps versions

---

## Hour budget (binding — do not skip streams)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC walk + domain model** | 0.75–1.0 | Notes/screenshots of SC Partner Catalogs; entity fields, statuses, permissions named in contracts/manifest |
| **B · Module skeleton + persistence** | 1.0–1.25 | First-party `catalogs` module (tier A): manifest, resource, migrations/table, repository, permissions; boot via registry |
| **C · Application + API** | 1.0–1.25 | Create / list / get / update (or archive) use-cases; tenant-scoped; domain tests; HTTP under partner/org context |
| **D · Dev Dashboard UI** | 1.0–1.25 | Replace honesty page: Index list + create flow + detail (or drawer); empty state only when zero rows; SC-family density (R16) via `@deservefirst/ui` |
| **E · Compose + fitness + smoke** | 0.5–0.75 | `surface: 'developer'` merge-by-id; no merchant leak; fitness/guard if useful; browser create→list reload; `pnpm check` |
| **F · If still under ~4.5h wall** | remaining | **Mandatory continue:** catalog **detail** (title, status, notes), **archive/restore**, or **products-in-catalog** assignment seam — do **not** hand off early |

**Hand-off rule:** If `ended_at − started_at` is under **3 hours**, BLOCK B must list which streams were skipped and why. Analyst will **REJECT R9/undersize** unless product bar is clearly met *and* remaining streams are impossible without new product decisions (document those).

---

## Why this pack

Batch 08 left Catalogs as “not part of this install” (correct R5) and shipped Apps on the Dev Dashboard. SC Partner **Catalogs** is a real B2B surface (product sets for particular buyers/prices). Build the module so `/dashboard/{org}/catalogs` is a **working library**, not a contract stub.

## Requirements / ADR / contracts

| Cite | Why |
|---|---|
| Gap B03-003 | Catalogs product open |
| `developerPaths.catalogs` | URL already contracted |
| §4.6 / R13 | `surface: 'developer'` + `composeDeveloperNavigation` |
| §5.14 | Module DoD |
| §4.7 / R5 / R14 | Real writes; archive ≠ delete; no fake create |
| §4.4.1 / R16 | Match SC Catalogs chrome/density via owned kit |
| ADR 0006 | No `@shopify/polaris*` packages |

## Required design (detail)

### Domain / data
- Catalog aggregate: at least `id`, `organizationId` (or partner scope used elsewhere), `name`, `status` (`draft` \| `active` \| `archived` or SC-equivalent), timestamps.  
- Soft archive preferred over hard delete for list “Archived” parity (§4.7).  
- Permissions: e.g. `catalogs.read` / `catalogs.write` (or reuse existing `catalog.*` if already declared — **do not invent parallel keys**).

### API
- List (org-scoped), create, get, update name/status, archive/restore.  
- Cross-org isolation tests (R7).  
- No generic REST that omits URLs the UI needs (same lesson as Files).

### UI (`/dashboard/{org}/catalogs`)
- Dense list (name, status pill, updated).  
- Primary **Create catalog**.  
- Detail or side panel: edit name, archive.  
- Empty state only when count = 0 — **remove** Batch 08 honesty card once module ships.  
- Visual: Partner/Dev chrome family already ACCEPT; page body must match SC Catalogs density (not a thin single Card).

### Injectability
- Manifest nav claims existing Catalogs id; merge-by-id.  
- Merchant admin must stay free of developer/partner leak.

## Stretch (only after A–E green, still inside the hour window)

1. Products ↔ catalog membership (add/remove product ids) if domain allows without inventing a full B2B price book.  
2. App ads **honest** Dev Dashboard row (R5) — no fake campaigns.  
3. Capture SC Catalogs into `docs/parity/shots/` for analyst R16.

## Non-goals

- Rebuilding Apps versions/monitoring  
- Fake App ads metrics  
- npm `@shopify/*`  
- Full Markets/B2B checkout  

## Proof required

1. Seed partner → Dev Dashboard Catalogs: **create → appears after reload**; archive path works if built.  
2. Merchant `/store/{h}`: no Catalogs/Sales/Themes leak.  
3. R8/R13; visual family vs SC.  
4. `started_at` / `ended_at` show **multi-hour** wall time; streams A–E reflected in files_changed.

## Rejection reminders

| Code | Fail |
|---|---|
| R5 | Create that writes nowhere |
| R9 | Still honesty-only / 30-minute stub while claiming product |
| R10 | Module without persistence or UI half-wired |
| R13 | Closed developer rail / merchant leak |
| R8 | `@shopify/polaris*` |
| R16 | Sparse list vs SC Catalogs |
| Undersize | Wall ≪ 3h with streams A–E incomplete (§3.6.1) |

## Done when

B03-003 Catalogs **product** slice is browser-acceptable; honesty placeholder gone for installs that load the module; hour budget largely consumed or early-exit justified in BLOCK B.
