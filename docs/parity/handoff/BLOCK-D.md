### PARITY_VERDICT
batch: 27
verdict: ACCEPT
gaps_accepted: B27-001 owned Query Adapter foundation (§4.10 / ADR 0007); B27-002 assignment ordering (B26-002 class unwritable); B27-003 tenant scope injected; B27-004 gift-cards + discounts pilots; B27-005 fitness + shrink-only debt allowlist; B27-006 recursive test glob (silent exclusion)
gaps_rejected: none
reject_codes: none
evidence:
- **Wall honesty:** `2026-08-10T08:04:26Z`–`15:26:11Z` (~7h22m) vs ≥21h pack — short of floor; named honestly. Brief R9 = “&lt;10h **with B–F incomplete**”; A–F landed + H green; G partial **named** (transaction API refuses without transactional runner; claim/release via conditional writes proven) → **not R9**. **Batch 28 stays ≥20h**.
- **§4.10.2 surface (not a skeleton):** `apps/api/src/core/query` — fluent + graph + model fillable/guarded + expressions + `orderAssignments`. **46** focused tests pass including both-dialect deduct compile and “module authors no SQL”. `pnpm check` **PASS** including `module-sql-goes-through-adapter` + `raw-sql-debt-is-current` (37 rules / 801 files). Live path: `MysqlExecutor` → `guardExecutor` → `new Query(...)` — QueryGuard not bypassed. No Knex/Kysely/Prisma/Drizzle on path (typeorm remains a package dep only; unused in composition).
- **Pilots (B27-004):** gift-cards `findByHash`/`deduct`/`refund` and discounts `findByCode`/`countRedemption`/`releaseRedemption` — zero dialect SQL/Binder/quoteIdentifier in those methods. Live quote on issued card → `amountMinor 1000, remainingMinor 4000` via adapter `findByHash`. Statement tests: MySQL emits **status before balance_minor**; module “authors no SQL”.
- **Tenant (B27-003 / R22):** same gift-card code quoted from **acme-in** → “not valid”; IN gift-card list empty. Portland↔Jaipur product isolation; scoped-IN → `/store/acme-us/products` **307** `/enter…`. ads.decide merchant **403**.
- **Fitness (B27-005):** debt allowlist comments show gift-cards/discounts migrated out; rules pass. Agree shrink-only allowlist design.
- **B27-006:** Agree — recursive glob fixing silent exclusion is a real CI integrity find; keep that pattern from regressing again.
- **Stream G soft:** `query.transaction()` loud-refuse without transactional runner is correct honesty; next pack must wire MySQL session transactions. ListEngine/AggregateRepository still own statements — dated sweep debt, not a foundation miss.
rework_required:
- none
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch **28**, `BATCH-28-AGENT-BRIEF.md`, **≥~20h Query Adapter sweep** — transactional runner + shrink raw-SQL debt)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
