#!/usr/bin/env node
/**
 * Print a human shuttle block from docs/parity/ACTIVE-AGENT-ISSUE.md
 * so you can copy-paste without hunting through the file.
 *
 * Usage:
 *   pnpm parity:paste a          # BLOCK A → coding agent
 *   pnpm parity:paste c          # BLOCK C → analyst (insert agent reply)
 *   pnpm parity:paste help
 *   pnpm parity:paste a --copy   # also copy to clipboard (macOS pbcopy)
 *
 * Layer: tools.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const issuePath = join(root, 'docs', 'parity', 'ACTIVE-AGENT-ISSUE.md');

const aliases = {
  a: 'A',
  b: 'B',
  c: 'C',
  d: 'D',
  A: 'A',
  B: 'B',
  C: 'C',
  D: 'D',
  help: 'help',
  '?': 'help',
};

const arg = process.argv[2] ?? 'help';
const wantCopy = process.argv.includes('--copy') || process.argv.includes('-c');
const letter = aliases[arg];

if (!letter || letter === 'help') {
  console.log(`Parity paste — copy blocks from ACTIVE-AGENT-ISSUE.md

  pnpm parity:paste a         BLOCK A  → paste to coding agent (start work)
  pnpm parity:paste c         BLOCK C  → paste to analyst (after agent replies)
  pnpm parity:paste b         BLOCK B  → empty template (rarely needed)
  pnpm parity:paste d         BLOCK D  → empty template (analyst fills this)

  pnpm parity:paste a --copy  also copy to clipboard (macOS)

Human flow:
  1) parity:paste a  → coding agent
  2) wrap their reply in parity:paste c  → analyst
  3) their BLOCK D + parity:paste a again if needed → coding agent
`);
  process.exit(letter === 'help' || !letter ? 0 : 1);
}

const md = readFileSync(issuePath, 'utf8');
const heading = `## BLOCK ${letter} —`;
const start = md.indexOf(heading);
if (start === -1) {
  console.error(`Could not find "${heading}" in ${issuePath}`);
  process.exit(1);
}

const afterHeading = md.slice(start);
// First fenced block after this heading (``` ... ```)
const fence = afterHeading.match(/```\n([\s\S]*?)\n```/);
if (!fence) {
  console.error(`Could not find fenced paste body for BLOCK ${letter}`);
  process.exit(1);
}

const body = fence[1].trimEnd() + '\n';

const tips = {
  A: '→ Paste ALL of the following into the CODING AGENT chat.\n',
  B: '→ Coding agent fills this; you usually copy THEIR reply, not this empty template.\n',
  C: '→ Paste into the ANALYST chat. Replace «paste the coding agent’s full BLOCK B here» with their reply.\n',
  D: '→ Analyst fills this; you copy THEIR reply to the coding agent when needed.\n',
};

process.stdout.write(`\n${tips[letter] ?? ''}\n${'─'.repeat(60)}\n${body}${'─'.repeat(60)}\n`);

if (wantCopy) {
  const r = spawnSync('pbcopy', [], { input: body, encoding: 'utf8' });
  if (r.error) {
    console.error(`Clipboard failed: ${r.error.message}`);
    process.exit(1);
  }
  console.error('Copied to clipboard.');
}
