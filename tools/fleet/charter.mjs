#!/usr/bin/env node
/**
 * Print one pod's full brief: the registry's facts plus the charter's prose.
 * Usage: pnpm fleet:charter <pod-id>
 *
 * The charter file holds only what is unique to a pod — the job, the proof, the
 * reject conditions. Territory, wave, dev, QA, goal and blockers live once, in
 * POD-REGISTRY.json, and are attached here at read time. That is the whole
 * reason this command exists: a brief a human can paste, with no fact written
 * down twice.
 *
 * Layer: tools.
 */

import { readFileSync } from 'node:fs';
import { readRegistry, conventions, resolve } from './lib/fleet.mjs';

const podId = process.argv[2];
const registry = readRegistry();

if (!podId) {
  process.stderr.write('usage: pnpm fleet:charter <pod-id>\n\n');
  for (const p of registry.pods) process.stderr.write(`  ${p.id}\n`);
  process.exit(2);
}

const pod = registry.pods.find((p) => p.id === podId);
if (!pod) {
  process.stderr.write(`no pod "${podId}" in the registry\n`);
  process.exit(2);
}

const charters = readFileSync(resolve(conventions().chartersPath), 'utf8');

/** The prose for one pod: its heading to the next heading of any level. */
function prose(id) {
  const heading = `### \`${id}\``;
  const start = charters.indexOf(heading);
  if (start === -1) return null;
  const after = start + heading.length;
  const next = charters.slice(after).search(/\n#{2,3} /);
  return charters.slice(after, next === -1 ? undefined : after + next).trim();
}

const body = prose(pod.id);
const qaPods = registry.pods.filter((p) => p.qa === pod.qa && p.id !== pod.id).map((p) => p.id);

const out = [
  `# BLOCK A · ${pod.id}`,
  '',
  `| | |`,
  `|---|---|`,
  `| Wave | ${pod.wave} |`,
  `| Implementer | ${pod.dev} |`,
  `| Verifier | ${pod.qa}${qaPods.length ? ` (also verifies ${qaPods.join(', ')})` : ''} |`,
  `| Branch | \`${conventions().branchPrefix}${pod.id}\` off \`${conventions().integrationBranch}\` |`,
  `| Report to | \`${conventions().handoffDir}/${pod.id}.md\` |`,
  `| Blocked by | ${pod.blocks.length ? pod.blocks.join(', ') : 'nothing — may start immediately'} |`,
  '',
  `**Goal** ${pod.goal}`,
  '',
  '**Territory — exclusive write. A write outside this list blocks the merge.**',
  ...pod.owns.map((o) => `- \`${o}\``),
  '',
];

if (body) out.push('---', '', body, '');
else out.push(`_No prose charter yet in ${conventions().chartersPath} — add a \`### \\\`${pod.id}\\\`\` section._`, '');

process.stdout.write(`${out.join('\n')}\n`);
