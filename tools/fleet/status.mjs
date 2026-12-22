#!/usr/bin/env node
/**
 * Print the fleet board — every agent, what it owns, what git says it did.
 * Usage: pnpm fleet:status [--base main-v2] [--write]
 *
 * `--write` persists the board to docs/parity/fleet/BOARD.md so a human who is
 * not in a terminal can read the same thing. The board is DERIVED; nobody edits
 * it by hand, which is why STATUS.md went stale and sat four batches behind.
 *
 * Layer: tools.
 */

import { writeFileSync } from 'node:fs';
import { fleetState, boardPath, ensureFleetDirs } from './lib/fleet.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
};

const PHASE_MARK = {
  NOT_STARTED: '·',
  BRANCHED_NO_WORK: '○',
  IN_PROGRESS: '▶',
  WAITING_QA: '◆',
  REWORK: '✗',
  ACCEPTED: '✓',
};

function render({ registry, rows, collisions, base }) {
  const L = [];
  const t = registry.target;
  L.push('# Fleet board');
  L.push('');
  L.push(`Derived from git against \`${base}\` — do not hand-edit. Regenerate: \`pnpm fleet:status --write\``);
  L.push('');
  L.push(`**Target on file:** go live in ${t.goLiveDays} days · ${t.stores.toLocaleString('en-US')} stores · ${t.concurrentUsers.toLocaleString('en-US')} concurrent · Stage ${t.stage}`);
  L.push('');

  const byPhase = rows.reduce((a, r) => ({ ...a, [r.phase]: (a[r.phase] ?? 0) + 1 }), {});
  L.push(`**${rows.length} pods:** ` + Object.entries(byPhase).map(([p, n]) => `${PHASE_MARK[p]} ${n} ${p.toLowerCase().replace(/_/g, ' ')}`).join(' · '));
  L.push('');

  L.push('## Orchestrators');
  L.push('');
  L.push('| Agent | Role | Duty |');
  L.push('|---|---|---|');
  for (const o of registry.orchestrators) L.push(`| \`${o.id}\` | ${o.role} | ${o.duty} |`);
  L.push('');

  L.push('## Pods');
  L.push('');
  L.push('| | Pod | W | Dev | QA | Phase | Files | Last commit | Stray |');
  L.push('|---|---|---:|---|---|---|---:|---|---:|');
  for (const r of rows.sort((a, b) => a.wave - b.wave || a.pod.localeCompare(b.pod))) {
    const c = r.commit ? `\`${r.commit.sha}\` ${r.commit.when}` : '—';
    L.push(`| ${PHASE_MARK[r.phase]} | \`${r.pod}\` | ${r.wave} | ${r.dev} | ${r.qa} | ${r.phase} | ${r.files} | ${c} | ${r.stray.length || ''} |`);
  }
  L.push('');

  const stray = rows.filter((r) => r.stray.length);
  if (stray.length) {
    L.push('## Stray writes — outside owned territory');
    L.push('');
    for (const r of stray) {
      L.push(`- **\`${r.pod}\`** wrote ${r.stray.length} file(s) it does not own:`);
      for (const f of r.stray.slice(0, 8)) L.push(`  - \`${f}\``);
      if (r.stray.length > 8) L.push(`  - …and ${r.stray.length - 8} more`);
    }
    L.push('');
  }

  if (collisions.length) {
    L.push('## Collisions — two pods, one file');
    L.push('');
    L.push('| File | Pods |');
    L.push('|---|---|');
    for (const c of collisions) L.push(`| \`${c.file}\` | ${c.pods.join(', ')} |`);
    L.push('');
    L.push('**The integrator does not merge through a collision.** Give the file one owner, then rebase.');
    L.push('');
  } else {
    L.push('No collisions. Single-writer rule holding.');
    L.push('');
  }

  L.push('## Territory');
  L.push('');
  L.push('| Pod | Goal | Owns (exclusive write) | Blocked by |');
  L.push('|---|---|---|---|');
  for (const r of rows) {
    const owns = r.owns.map((o) => `\`${o}\``).join(' · ');
    const blocks = r.blocks.length ? r.blocks.join(', ') : '—';
    L.push(`| \`${r.pod}\` | ${r.goal} | ${owns} | ${blocks} |`);
  }
  L.push('');
  return L.join('\n');
}

ensureFleetDirs();
const state = fleetState({ base: arg('base', 'main-v2') });
const board = render(state);
if (process.argv.includes('--write')) {
  writeFileSync(boardPath, `${board}\n`);
  process.stderr.write(`wrote ${boardPath}\n`);
}
process.stdout.write(`${board}\n`);

// A collision or a stray write is a merge-blocking condition, so exit non-zero
// and let CI or the integrator's own script stop on it.
if (state.collisions.length || state.rows.some((r) => r.stray.length)) process.exit(1);
