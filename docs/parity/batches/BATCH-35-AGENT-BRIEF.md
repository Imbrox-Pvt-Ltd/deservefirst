# Batch 35 — Agent brief (≥20h: close B34-005 — guard + migrate `core/` SQL)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (platform).  
**Depends on:** Batch 34 **ACCEPT** (allowlist **0/0**; `runWrite` deleted; `dialect:check` 13/13; B34-005 named).  
**Do not regress:** allowlist modules/outside stay 0 (except deliberate dated debt when widening coverage); refuse-unknown; `forStore`/`forOrganization`; upsert; `payableMinor` withhold; page-2; LIVE_ARTICLE; Guard-on-`begin`; INSERT tenant; pilots; `dialect:check` still runnable.

**Sizing note:** Batches 31–34 walls all ≪20h. This pack’s centerpiece is **`core/webhooks` (~59 constructs claimed)** plus platform-state — do not treat as a 45-minute sweep. Name skips if wall &lt;10h.

**Out of scope:** Knex/Kysely/ORM; claiming MySQL→Postgres cutover complete; fake §4.4.2; admin i18n padding; silently expanding debt without listing pre-existing files.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Widen fitness into `core/` (honest)** | 3.0 | Extend `GUARDED_AREAS` (or a sibling rule) to cover `core/` SQL **except** allowlisted adapter/dialect/executor/guard/list-compiler internals. List pre-existing `core/` debt in `RAW_SQL_DEBT` (or a `CORE_SQL_DEBT` counter) so the number grows only as **coverage**, then shrinks only via migration — same two-counter honesty as B28/B29. Document what stays exempt and why. |
| **B · Migrate `webhook.repository.ts`** | 7.0 | Move webhooks onto the Query Adapter. **Off the new debt list.** Prove webhook CRUD/delivery paths still work. Both-dialect / `dialect:check` extend for touched statements. |
| **C · Migrate platform-state + setup-guide** | 4.5 | `module-state.service.ts`, `settings.service.ts`, `setup-guide.ts`, and clear residual `RETURNING` in `aggregate-repository.ts` if still raw. Shrink core debt. |
| **D · Extend `dialect:check`** | 2.5 | Add statements from A–C migrations; keep BEGIN/ROLLBACK + loud skip; optional note on gating (`DIALECT_CHECK_REQUIRED`). Still not a cutover claim. |
| **E · Pilot + regression** | 1.5 | Gift-cards; discounts; page-2; LIVE_ARTICLE; payableMinor; redirect 404; refuse-unknown; ads.decide; R22; SEO upsert; `dialect:check` green when server present. |
| **F · Standards migrate-on-touch** | 1.0 | If touching request/order or Products filters: §4.7/R31, §4.9.4/R32, §3.10 — else leave. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation smoke; ads.decide 403; no second ORM; QueryGuard not bypassed. |
| **Total** | **≥20.5** | |

**Hand-off rule:** Wall **&lt; 10h** with A–B incomplete (core still unguarded **or** webhooks still raw) → **REJECT R9**. Widening coverage without listing pre-existing files as debt → **REJECT R30**. Claiming allowlist 0 means “no SQL in repo” → **R10**. Claiming Postgres cutover from `dialect:check` alone → **R10**.

---

## Why this pack

Batch 34 zeroed the module/outside allowlist and proved Postgres execution for a sample. B34-005 correctly named that `core/` was never measured. Closing measurement + migrating the largest core island is the next ADR 0007 step.

## Proof required

1. `core/` SQL visible to fitness (coverage widen + debt list); webhooks migrated off debt.  
2. Platform-state/setup-guide progress or cleared.  
3. `dialect:check` still 13/13+ when Postgres up; new statements included where practical.  
4. Pilots + page-2 + LIVE_ARTICLE + B33-002 + R22 + ads.decide green.  
5. Wall honesty vs ≥20h.

## Done when

A + B + H landed with measurable core-debt shrink after the coverage widen; C preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Soft: gift-card checkout apply; Settings/Themes i18n; B28-STD-*; make `DIALECT_CHECK_REQUIRED=1` a human/CI decision.  
- Do not re-break upsert, `runWrite` deletion, or flaky-test timeouts (B34-002).
