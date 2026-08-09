# Parity handoff (file shuttle)

Agents write here so you do **not** need to copy-paste between chats.

| File | Writer | Reader |
|---|---|---|
| `BLOCK-B.md` | Coding agent (end of batch) | Analyst / `pnpm parity:loop` |
| `BLOCK-D.md` | Analyst (verdict) | Coding agent on REWORK / you |
| `LAST-RUN.json` | `pnpm parity:loop` | Status tooling |

Human tracker: [`../STATUS.md`](../STATUS.md)

```bash
pnpm parity:status

# ONE terminal — auto handoff (default: Claude CLI coder + Claude CLI analyst)
pnpm parity:loop --max-loops 2

# Pause for a human Analyst in Cursor chat (does NOT auto-open Cursor)
pnpm parity:loop --analyst wait

pnpm parity:loop --coder cursor --analyst cursor   # needs CURSOR_API_KEY
```

**Why Cursor chat stayed idle:** IDE/Agent chats are not listeners. The terminal can only spawn `claude -p` or Cursor SDK agents — it cannot “ping” this chat.

**Claude CLI:** your normal `claude` login. `PARITY_CLAUDE_PERMISSIONS=acceptEdits` (default).

`--dry-run` does **not** overwrite `BLOCK-B.md` / `BLOCK-D.md`.

### Mid-flight resume

If status is `WAITING_ANALYST_VERIFY` and `BLOCK-B.md` exists (no verdict in `BLOCK-D.md` yet), the loop **skips coder** and runs analyst (Claude by default). Force re-code: `--force-coder`.
