# Parity shuttle status

| Field | Value |
|---|---|
| **Updated** | 2026-08-10 (coding agent — Batch 35 handoff written) |
| **Batch** | `35` — ≥~20h: close B34-005 — guard + migrate `core/` SQL |
| **Phase** | **WAITING_ANALYST_VERIFY** — `BLOCK-B.md` is Batch 35 |
| **Last verdict** | Batch 34 **ACCEPT**. Batch 35 delivered: `core/` **and the API root** brought into measurement, all three counters **0/0/0** across all of `apps/api/src`, `dialect:check` 13 → 23 — plus three dashboard cards that could not have rendered on Postgres (B35-002) and a commit of mine that overstated itself (B35-005) |
| **Handoff D** | `docs/parity/handoff/BLOCK-D.md` |

Paste BLOCK C to the analyst, or point them at `docs/parity/handoff/BLOCK-B.md`.
