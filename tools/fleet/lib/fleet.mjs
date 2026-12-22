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

/**
 * The registry's own location is the only path this file may know. Everything
 * else — the integration branch, the branch prefix, where handoffs live, the
 * phase vocabulary — is read from `conventions` inside it, so changing a
 * convention is one edit in one file rather than a search across the tooling.
 */
export const registryPath = join(root, 'docs/parity/fleet/POD-REGISTRY.json');

let cached = null;
export function readRegistry() {
  if (cached) return cached;
  if (!existsSync(registryPath)) throw new Error(`no pod registry at ${registryPath}`);
  cached = JSON.parse(readFileSync(registryPath, 'utf8'));
  if (!cached.conventions) throw new Error('registry has no `conventions` block');
  return cached;
}

/** Conventions, and the paths derived from them. Read these; define nothing. */
export function conventions() {
  return readRegistry().conventions;
}
export const resolve = (relative) => join(root, relative);
export const boardPath = () => resolve(conventions().boardPath);
export const fleetHandoffDir = () => resolve(conventions().handoffDir);
export const phases = () => conventions().phases;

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
  return `${conventions().branchPrefix}${podId}`;
}

function branchExists(branch) {
  return git(['rev-parse', '--verify', '--quiet', branch]) !== '';
}

/**
 * Has this branch already been merged into the integration tip?
 *
 * Without this a pod that finished and merged still reads IN_PROGRESS forever,
 * because its branch keeps its commits. The board's whole claim is that it
 * reports what git shows rather than what anyone says, so "done" has to be
 * answerable from git too.
 */
function isMerged(branch, base) {
  if (!branchExists(branch)) return false;
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', branch, base], { cwd: root, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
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
  const shared = conventions().sharedWritePaths;
  return files.filter((f) => !ownsPath(pod.owns, f) && !shared.some((p) => f.startsWith(p)));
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
  const p = join(fleetHandoffDir(), `${podId}.md`);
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
export function fleetState({ base } = {}) {
  const reg = readRegistry();
  /**
   * `HEAD`, not the registry's named branch.
   *
   * The named branch is where this work eventually lands, and diffing against
   * it counted every commit the INTEGRATOR had made as the pod's own: each lane
   * showed thirty to ninety changed files and thirty-plus strays, none of them
   * the pod's. A board whose every row cries wolf is worse than no board, and
   * this one was mine.
   */
  const integration = base ?? 'HEAD';
  const podFiles = {};
  const rows = [];

  for (const pod of reg.pods) {
    const branch = podBranch(pod.id);
    const files = changedFiles(branch, integration);
    podFiles[pod.id] = files;
    const report = podReport(pod.id);
    const commit = lastCommit(branch);

    const merged = isMerged(branch, integration);

    let phase;
    if (files === null) phase = 'NOT_STARTED';
    else if (merged) phase = 'MERGED';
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

  return { registry: reg, rows, collisions: collisions(podFiles), base: integration };
}

export function ensureFleetDirs() {
  mkdirSync(fleetHandoffDir(), { recursive: true });
}
