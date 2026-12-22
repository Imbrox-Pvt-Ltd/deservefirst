/**
 * Fleet state: who is working, on what, and whether they have strayed outside
 * their own territory.
 *
 * The parity shuttle (tools/parity) runs ONE batch at a time by design. A fleet
 * runs many, so the thing that has to be mechanical is no longer "is the batch
 * accepted" but "are two agents writing the same file". That question is
 * answered from git, not from what an agent reports about itself.
 *
 * Layer: tools.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
export const registryPath = join(root, 'docs/parity/fleet/POD-REGISTRY.json');
export const boardPath = join(root, 'docs/parity/fleet/BOARD.md');
export const fleetHandoffDir = join(root, 'docs/parity/fleet/handoff');

export function readRegistry() {
  if (!existsSync(registryPath)) throw new Error(`no pod registry at ${registryPath}`);
  return JSON.parse(readFileSync(registryPath, 'utf8'));
}

function git(args, cwd = root) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

/** Every worktree git knows about, keyed by the branch checked out in it. */
export function worktrees() {
  const out = git(['worktree', 'list', '--porcelain']);
  const trees = [];
  let current = {};
  for (const line of out.split('\n')) {
    if (line.startsWith('worktree ')) current = { path: line.slice(9) };
    else if (line.startsWith('branch ')) current.branch = line.slice(7).replace('refs/heads/', '');
    else if (line === '') { if (current.path) trees.push(current); current = {}; }
  }
  if (current.path) trees.push(current);
  return trees;
}

/**
 * A pod's branch is `fleet/<pod-id>`. Absent branch means the pod has not
 * started — which is a real status, not an error.
 */
export function podBranch(podId) {
  return `fleet/${podId}`;
}

function branchExists(branch) {
  return git(['rev-parse', '--verify', '--quiet', branch]) !== '';
}

/** Files a pod's branch changes relative to the integration branch. */
export function changedFiles(branch, base) {
  if (!branchExists(branch)) return null;
  const out = git(['diff', '--name-only', `${base}...${branch}`]);
  return out === '' ? [] : out.split('\n');
}

function ownsPath(owned, file) {
  return owned.some((prefix) => prefix !== '<merge>' && (file === prefix || file.startsWith(`${prefix}/`)));
}

/**
 * The single-writer rule, machine-checked. A write outside a pod's `owns` list
 * is not automatically wrong — docs and the pod's own handoff are expected —
 * but it is the only place two pods can collide, so it must be visible.
 */
export function strayWrites(pod, files) {
  const allowedEverywhere = ['docs/parity/fleet/handoff/', 'docs/parity/batches/'];
  return files.filter(
    (f) => !ownsPath(pod.owns, f) && !allowedEverywhere.some((p) => f.startsWith(p)),
  );
}

/** Two pods touching one file is the collision the board exists to surface. */
export function collisions(podFiles) {
  const byFile = new Map();
  for (const [podId, files] of Object.entries(podFiles)) {
    for (const f of files ?? []) {
      if (!byFile.has(f)) byFile.set(f, []);
      byFile.get(f).push(podId);
    }
  }
  return [...byFile.entries()]
    .filter(([, pods]) => pods.length > 1)
    .map(([file, pods]) => ({ file, pods }));
}

/** What a pod last reported, read from its own handoff file. */
export function podReport(podId) {
  const p = join(fleetHandoffDir, `${podId}.md`);
  if (!existsSync(p)) return null;
  const text = readFileSync(p, 'utf8');
  const field = (name) => (text.match(new RegExp(`^${name}:\\s*(.+)$`, 'm')) ?? [])[1]?.trim() ?? null;
  return {
    status: field('status'),
    gapsClaimed: field('gaps_claimed_fixed'),
    blockedBy: field('blocked_by'),
    updated: field('updated'),
  };
}

export function lastCommit(branch) {
  if (!branchExists(branch)) return null;
  const out = git(['log', '-1', '--format=%h|%cr|%s', branch]);
  if (!out) return null;
  const [sha, when, subject] = out.split('|');
  return { sha, when, subject };
}

/**
 * One row per agent. Phase is derived in this order: what git shows beats what
 * the agent says about itself, because a pod that reports DONE with no commits
 * is the failure mode this board is for.
 */
export function fleetState({ base = 'main-v2' } = {}) {
  const reg = readRegistry();
  const podFiles = {};
  const rows = [];

  for (const pod of reg.pods) {
    const branch = podBranch(pod.id);
    const files = changedFiles(branch, base);
    podFiles[pod.id] = files;
    const report = podReport(pod.id);
    const commit = lastCommit(branch);

    let phase;
    if (files === null) phase = 'NOT_STARTED';
    else if (files.length === 0) phase = 'BRANCHED_NO_WORK';
    else if (report?.status?.includes('WAITING')) phase = 'WAITING_QA';
    else if (report?.status?.includes('REWORK')) phase = 'REWORK';
    else if (report?.status?.includes('ACCEPT')) phase = 'ACCEPTED';
    else phase = 'IN_PROGRESS';

    rows.push({
      pod: pod.id,
      wave: pod.wave,
      dev: pod.dev,
      qa: pod.qa,
      phase,
      files: files?.length ?? 0,
      stray: files ? strayWrites(pod, files) : [],
      blockedBy: report?.blockedBy ?? null,
      blocks: pod.blocks,
      commit,
      goal: pod.goal,
      owns: pod.owns,
    });
  }

  return { registry: reg, rows, collisions: collisions(podFiles), base };
}

export function ensureFleetDirs() {
  mkdirSync(fleetHandoffDir, { recursive: true });
}
