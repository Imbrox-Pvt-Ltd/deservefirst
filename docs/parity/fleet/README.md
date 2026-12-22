# The fleet — 16 dev pods, 10 QA, 3 orchestrators

The parity shuttle (`docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md`) runs **one** batch at a time.
That rule is what kept 292 of 350 gaps honest, and it is also the throughput ceiling. The fleet
keeps every acceptance rule and removes only the serialisation, by giving each pod territory no
other pod may write.

| | Where |
|---|---|
| Who owns what | `POD-REGISTRY.json` — the single source of truth |
| Live status | `pnpm fleet:status` · persisted to `BOARD.md` by `pnpm fleet:board` |
| What the board diffs against | **`HEAD`, the integration tip** — not `conventions.integrationBranch`, which is only where the work eventually lands. Diffing against that branch counted the integrator's own commits as each pod's and buried a genuinely unmerged lane under fifteen false alarms (**B82-047**). |
| A pod's own report | `handoff/<pod-id>.md` |
| What each pod is for | `CHARTERS.md` — all sixteen, one page |
| Navigation in detail | `charters/NAVIGATION.md` |
| Is the public doc still true? | `pnpm fleet:navdoc` — reads the model, not the doc's word for it |

## The four rules

1. **One pod, one territory.** `owns` in the registry is exclusive *write*. Read anything.
   A write outside it shows on the board as a stray and **exits non-zero** — the integrator
   does not merge through it.
2. **Branch is `fleet/<pod-id>`.** One worktree per pod. Never two pods in one checkout.
3. **Nobody self-accepts.** Dev writes `handoff/<pod>.md`, QA verifies in a browser and sets
   the verdict. Unchanged from the shuttle, and the reason there are 10 QA agents.
4. **Only `orch-integrator` writes `main-v2`,** in wave order, re-running
   `pnpm ci` + `pnpm platform smoke` + `pnpm dialect:check` after each merge.

## Waves

Wave order exists because contracts and the database cutover block everyone. Running all 15
pods on day 1 means 13 of them rebase onto a moving schema.

- **Wave 1** — `contracts-fitness`, `db-postgres`, `tenant-shard`, `load-observability`,
  `design-system`. Interfaces and the Postgres flip. Nothing else starts.
- **Wave 2** — the surfaces that build on them.
- **Wave 3** — modules with no blocker, scheduled last so wave-1 churn is already absorbed.

## Handoff format

A pod reports by writing `handoff/<pod-id>.md`. The board reads these fields; everything else
in the file is for the QA agent to read.

```
pod: db-postgres
status: WAITING_QA          # IN_PROGRESS | WAITING_QA | REWORK | ACCEPTED
updated: 2026-12-22T14:02:00Z
blocked_by:                 # pod-id, or empty
gaps_claimed_fixed: B31-002, B33-001
files_changed: 14
tests_run: pnpm ci -> 2475 pass 0 fail; dialect:check 28/28
proof: <HTTP/browser evidence — green CI is not proof (R9)>
not_fixed: <what was left, with the reason, named>
```

**`status` is what the pod claims. `files` and `last commit` on the board come from git.**
A pod reporting `ACCEPTED` with zero commits is the failure this board exists to catch.
