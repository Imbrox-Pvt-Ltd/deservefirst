/**
 * Parity shuttle helpers — file handoff + status board.
 * Layer: tools.
 */

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
export const issuePath = join(root, 'docs/parity/ACTIVE-AGENT-ISSUE.md');
export const statusPath = join(root, 'docs/parity/STATUS.md');
export const handoffDir = join(root, 'docs/parity/handoff');
export const handoffBPath = join(handoffDir, 'BLOCK-B.md');
export const handoffDPath = join(handoffDir, 'BLOCK-D.md');
export const runLogPath = join(handoffDir, 'LAST-RUN.json');

/** @typedef {'IDLE'|'READY'|'CODING'|'WAITING_ANALYST'|'REWORK'|'ACCEPT'|'REJECT'|'STOPPED'|'ERROR'} Phase */

export function ensureHandoffDir() {
  mkdirSync(handoffDir, { recursive: true });
}

export function readIssue() {
  return readFileSync(issuePath, 'utf8');
}

/** Current batch fields from the issue table. */
export function readBatchMeta(md = readIssue()) {
  const section = md.slice(md.indexOf('## Current batch (source of truth)'));
  const pick = (label) => {
    const m = section.match(new RegExp(`\\| \\*\\*${label}\\*\\* \\| ([^\\n|]+) \\|`));
    if (!m) return '';
    return m[1].trim().replace(/`/g, '');
  };
  return {
    batchId: pick('Batch ID').replace(/`/g, ''),
    title: pick('Title'),
    status: pick('Status'),
    brief: pick('Detail brief'),
  };
}

/** True when coder already handed off and analyst has not accepted/rejected yet. */
export function isWaitingAnalyst(md = readIssue()) {
  const { status } = readBatchMeta(md);
  return /WAITING_ANALYST/i.test(status);
}

/** Valid BLOCK B on disk for the current batch (mid-flight resume). */
export function existingHandoffBForResume() {
  if (!existsSync(handoffBPath)) return null;
  const text = readFileSync(handoffBPath, 'utf8');
  const block = extractTaggedBlock(text, 'B');
  if (!block) return null;
  const batch = block.match(/^batch:\s*(\S+)\s*$/im)?.[1];
  const meta = readBatchMeta();
  if (batch && meta.batchId && batch !== meta.batchId && batch !== 'dry-run') {
    return null; // stale handoff from another batch
  }
  const d = existsSync(handoffDPath) ? readFileSync(handoffDPath, 'utf8') : '';
  const verdict = d.includes('### PARITY_VERDICT') ? parseVerdict(d).verdict : null;
  if (verdict === 'ACCEPT' || verdict === 'REJECT') {
    // Already judged — not mid-flight waiting
    return null;
  }
  return block;
}

/** Extract fenced BLOCK A/B/C/D body from the issue file. */
export function extractIssueBlock(letter, md = readIssue()) {
  const heading = `## BLOCK ${letter} —`;
  const start = md.indexOf(heading);
  if (start === -1) throw new Error(`Missing ${heading} in ACTIVE-AGENT-ISSUE.md`);
  const after = md.slice(start);
  const fence = after.match(/```\n([\s\S]*?)\n```/);
  if (!fence) throw new Error(`No fenced body for BLOCK ${letter}`);
  return fence[1].trimEnd() + '\n';
}

export function extractTaggedBlock(text, kind) {
  const open = kind === 'B' ? '### PARITY_HANDOFF' : '### PARITY_VERDICT';
  const close = kind === 'B' ? '### END_PARITY_HANDOFF' : '### END_PARITY_VERDICT';
  const start = text.lastIndexOf(open);
  const end = text.lastIndexOf(close);
  if (start === -1 || end === -1 || end < start) return null;
  return text.slice(start, end + close.length).trim() + '\n';
}

export function parseVerdict(blockD) {
  const v = blockD.match(/^verdict:\s*(ACCEPT|REJECT)\s*$/im);
  const batch = blockD.match(/^batch:\s*(\S+)\s*$/im);
  const next = blockD.match(/^next_action_for_coding_agent:\s*(.+)$/im);
  return {
    verdict: v ? v[1].toUpperCase() : null,
    batch: batch ? batch[1] : null,
    nextAction: next ? next[1].trim() : null,
  };
}

export function writeHandoffB(text) {
  ensureHandoffDir();
  const body = text.includes('### PARITY_HANDOFF') ? text : `### PARITY_HANDOFF\n${text}\n### END_PARITY_HANDOFF\n`;
  writeFileSync(handoffBPath, ensureTrailingNewline(body), 'utf8');
  return handoffBPath;
}

export function writeHandoffD(text) {
  ensureHandoffDir();
  const body = text.includes('### PARITY_VERDICT') ? text : `### PARITY_VERDICT\n${text}\n### END_PARITY_VERDICT\n`;
  writeFileSync(handoffDPath, ensureTrailingNewline(body), 'utf8');
  return handoffDPath;
}

export function readHandoffB() {
  if (!existsSync(handoffBPath)) return null;
  return readFileSync(handoffBPath, 'utf8');
}

export function readHandoffD() {
  if (!existsSync(handoffDPath)) return null;
  return readFileSync(handoffDPath, 'utf8');
}

function ensureTrailingNewline(s) {
  return s.endsWith('\n') ? s : `${s}\n`;
}

/**
 * Build analyst prompt: BLOCK C with handoff B filled in.
 */
export function buildAnalystPrompt(blockB, md = readIssue()) {
  let c = extractIssueBlock('C', md);
  const marker =
    /---BEGIN_CODING_AGENT_HANDOFF---\n[\s\S]*?---END_CODING_AGENT_HANDOFF---/;
  if (!marker.test(c)) {
    throw new Error('BLOCK C missing handoff markers');
  }
  c = c.replace(
    marker,
    `---BEGIN_CODING_AGENT_HANDOFF---\n${blockB.trim()}\n---END_CODING_AGENT_HANDOFF---`,
  );
  return (
    c +
    `\n\nFile handoff: also read docs/parity/handoff/BLOCK-B.md if the paste above is empty.\n` +
    `When done: write EXACTLY BLOCK D to docs/parity/handoff/BLOCK-D.md AND reply with BLOCK D.\n`
  );
}

/**
 * Build coding-agent prompt: BLOCK A, plus prior BLOCK D on rework.
 */
export function buildCoderPrompt({ reworkD = null, md = readIssue() } = {}) {
  let a = extractIssueBlock('A', md);
  a +=
    `\n\nFile handoff (binding):\n` +
    `- When finished, write EXACTLY BLOCK B to docs/parity/handoff/BLOCK-B.md\n` +
    `- Also reply with EXACTLY BLOCK B in chat.\n` +
    `- Update docs/parity/ACTIVE-AGENT-ISSUE.md status → WAITING_ANALYST_VERIFY + filled fields.\n`;
  if (reworkD) {
    a =
      `REWORK — prior analyst verdict (obey this; stay on the same batch):\n\n` +
      `${reworkD.trim()}\n\n---\n\n` +
      a;
  }
  return a;
}

/**
 * @param {{
 *   phase: Phase,
 *   batchId?: string,
 *   title?: string,
 *   loop?: number,
 *   maxLoops?: number,
 *   lastVerdict?: string|null,
 *   note?: string,
 *   coderAgentId?: string|null,
 *   analystAgentId?: string|null,
 *   updatedAt?: string,
 * }} s
 */
export function writeStatus(s) {
  ensureHandoffDir();
  const meta = readBatchMeta();
  const batchId = s.batchId ?? meta.batchId;
  const title = s.title ?? meta.title;
  const updatedAt = s.updatedAt ?? new Date().toISOString();
  const loop = s.loop ?? 0;
  const maxLoops = s.maxLoops ?? 2;
  const lastVerdict = s.lastVerdict ?? '—';
  const note = s.note ?? '';

  const md = `# Parity shuttle status

Auto-updated by \`pnpm parity:status\` / \`pnpm parity:loop\`.  
Source of truth for the batch brief remains \`ACTIVE-AGENT-ISSUE.md\`.

| Field | Value |
|---|---|
| **Updated** | \`${updatedAt}\` |
| **Batch** | \`${batchId}\` — ${title} |
| **Phase** | **${s.phase}** |
| **Loop** | ${loop} / ${maxLoops} (coder↔analyst sessions this run) |
| **Last verdict** | ${lastVerdict} |
| **Issue status** | ${meta.status} |
| **Handoff B** | \`${existsSync(handoffBPath) ? 'docs/parity/handoff/BLOCK-B.md' : '(none yet)'}\` |
| **Handoff D** | \`${existsSync(handoffDPath) ? 'docs/parity/handoff/BLOCK-D.md' : '(none yet)'}\` |
| **Coder agent** | ${s.coderAgentId ? `\`${s.coderAgentId}\`` : '—'} |
| **Analyst agent** | ${s.analystAgentId ? `\`${s.analystAgentId}\`` : '—'} |

${note ? `### Note\n\n${note}\n` : ''}
### How to watch

\`\`\`bash
pnpm parity:status
# Default: BOTH roles on Claude CLI (auto handoff in ONE terminal)
pnpm parity:loop --max-loops 2
# Optional: pause for human Analyst in Cursor chat
pnpm parity:loop --analyst wait
pnpm parity:loop --coder cursor --analyst cursor   # CURSOR_API_KEY
\`\`\`

Cursor chat does **not** listen to this process — only Claude CLI / Cursor SDK agents spawned by the loop do.
`;

  writeFileSync(statusPath, md, 'utf8');

  const run = {
    updatedAt,
    phase: s.phase,
    batchId,
    title,
    loop,
    maxLoops,
    lastVerdict,
    coderAgentId: s.coderAgentId ?? null,
    analystAgentId: s.analystAgentId ?? null,
    note,
  };
  writeFileSync(runLogPath, JSON.stringify(run, null, 2) + '\n', 'utf8');
  return run;
}

export function printStatus() {
  if (!existsSync(statusPath)) {
    writeStatus({ phase: 'IDLE', note: 'Board created; run `pnpm parity:loop` or start a batch.' });
  }
  process.stdout.write(readFileSync(statusPath, 'utf8'));
}
