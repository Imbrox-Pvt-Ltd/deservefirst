#!/usr/bin/env node
/**
 * Print / refresh the parity status board.
 * Usage: pnpm parity:status
 * Layer: tools.
 */

import { printStatus, writeStatus, readBatchMeta } from './lib/shuttle.mjs';

const refresh = process.argv.includes('--refresh');
if (refresh) {
  const meta = readBatchMeta();
  writeStatus({
    phase: meta.status.includes('WAITING')
      ? 'WAITING_ANALYST'
      : meta.status.includes('REWORK')
        ? 'REWORK'
        : meta.status.includes('READY')
          ? 'READY'
          : 'IDLE',
    note: 'Refreshed from ACTIVE-AGENT-ISSUE.md (no loop running).',
  });
}
printStatus();
