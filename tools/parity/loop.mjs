#!/usr/bin/env node
/**
 * Parity shuttle loop — coding agent → analyst → (rework|next).
 *
 * Defaults = full auto handoff (nothing listens inside Cursor chat):
 *   coder   = Claude CLI  (`claude -p`)
 *   analyst = Claude CLI  (`claude -p` with Analyst prompt)
 *
 * Cursor IDE / Agent chats do NOT receive events from this terminal.
 * Use --analyst wait only if YOU will run Analyst in Cursor and write BLOCK-D.md.
 *
 *   pnpm parity:loop                         # both on Claude CLI (auto)
 *   pnpm parity:loop --max-loops 2
 *   pnpm parity:loop --analyst wait          # pause for human/Cursor Analyst
 *   pnpm parity:loop --coder cursor --analyst cursor   # needs CURSOR_API_KEY
 *
 * Layer: tools.
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  buildAnalystPrompt,
  buildCoderPrompt,
  extractTaggedBlock,
  handoffBPath,
  handoffDPath,
  parseVerdict,
  existingHandoffBForResume,
  isWaitingAnalyst,
  readHandoffD,
  readIssue,
  root,
  writeHandoffB,
  writeHandoffD,
  writeStatus,
} from './lib/shuttle.mjs';

function argValue(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i === -1 || i + 1 >= process.argv.length) return fallback;
  return process.argv[i + 1];
}

const dryRun = process.argv.includes('--dry-run');
/** Force coder even if BATCH is already WAITING_ANALYST with BLOCK-B.md */
const forceCoder = process.argv.includes('--force-coder');
const maxLoops = Math.max(1, Number(argValue('--max-loops', '2')) || 2);
const coderBackend = argValue('--coder', process.env.PARITY_CODER ?? 'claude');
// Default analyst=claude so one terminal runs both roles. `wait` never notifies Cursor chat.
const analystBackend = argValue('--analyst', process.env.PARITY_ANALYST ?? 'claude');
const cursorModel = argValue('--model', process.env.PARITY_MODEL ?? 'composer-2.5');
const claudeBin = argValue('--claude-bin', process.env.PARITY_CLAUDE_BIN ?? 'claude');
const claudeModel = argValue('--claude-model', process.env.PARITY_CLAUDE_MODEL ?? '');
const claudePerms = argValue(
  '--claude-permissions',
  process.env.PARITY_CLAUDE_PERMISSIONS ?? 'acceptEdits',
);
const waitTimeoutMs =
  Number(argValue('--wait-timeout-ms', String(8 * 60 * 60 * 1000))) || 8 * 60 * 60 * 1000;
const cursorApiKey = process.env.CURSOR_API_KEY?.trim();

function log(msg) {
  console.log(`[parity:loop ${new Date().toISOString()}] ${msg}`);
}

function runProcess(bin, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      const s = d.toString();
      stdout += s;
      process.stdout.write(s);
    });
    child.stderr.on('data', (d) => {
      const s = d.toString();
      stderr += s;
      process.stderr.write(s);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        reject(
          Object.assign(new Error(`${bin} exited ${code}: ${stderr.slice(-800)}`), {
            code: 2,
            stdout,
            stderr,
          }),
        );
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

async function runClaude({ role, prompt, agentIds }) {
  const promptDir = join(root, 'docs/parity/handoff');
  mkdirSync(promptDir, { recursive: true });
  writeFileSync(join(promptDir, `.prompt-${role}.txt`), prompt, 'utf8');

  const args = ['-p', '--output-format', 'text', '--permission-mode', claudePerms];
  if (claudeModel) args.push('--model', claudeModel);
  args.push(prompt);

  log(`${role} via Claude CLI (${claudeBin}, permission-mode=${claudePerms})`);
  agentIds[role] = `claude-${role}`;
  const { stdout } = await runProcess(claudeBin, args);
  return { text: stdout, agentId: agentIds[role], runId: `claude-${role}-${Date.now()}` };
}

async function runCursor({ role, prompt, agentIds }) {
  if (!cursorApiKey) {
    throw new Error(
      'CURSOR_API_KEY required for cursor backend. Prefer: --coder claude --analyst wait',
    );
  }
  const { Agent } = await import('@cursor/sdk');
  const agent = await Agent.create({
    apiKey: cursorApiKey,
    model: { id: cursorModel },
    local: { cwd: root },
  });
  try {
    agentIds[role] = agent.agentId;
    log(`${role} Cursor agentId=${agent.agentId}`);
    const run = await agent.send(prompt);
    log(`${role} runId=${run.id}`);
    try {
      for await (const event of run.stream()) {
        if (event.type === 'assistant') {
          for (const block of event.message.content) {
            if (block.type === 'text') process.stdout.write(block.text);
          }
        }
      }
    } catch {
      /* ignore stream errors */
    }
    const result = await run.wait();
    if (result.status === 'error') {
      throw Object.assign(new Error(`${role} Cursor run failed: ${result.id}`), { code: 2 });
    }
    let full =
      typeof result.result === 'string' ? result.result : result.result?.toString?.() ?? '';
    if ((!full || full.length < 40) && run.supports?.('conversation')) {
      try {
        const conv = await run.conversation();
        const parts = [];
        for (const m of conv.messages ?? []) {
          if (m.type === 'assistant') {
            for (const b of m.message?.content ?? []) {
              if (b.type === 'text') parts.push(b.text);
            }
          }
        }
        if (parts.length) full = parts.join('\n');
      } catch {
        /* ignore */
      }
    }
    return { text: full, agentId: agent.agentId, runId: result.id };
  } finally {
    if (typeof agent[Symbol.asyncDispose] === 'function') await agent[Symbol.asyncDispose]();
    else if (typeof agent.close === 'function') await agent.close();
  }
}

async function waitForAnalystVerdict({ loop, maxLoops, agentIds, lastVerdict }) {
  writeStatus({
    phase: 'WAITING_ANALYST',
    loop,
    maxLoops,
    lastVerdict,
    coderAgentId: agentIds.coder,
    analystAgentId: 'cursor-analyst-or-human',
    note:
      `Claude coder finished → ${handoffBPath}\n` +
      `Open **Cursor Analyst** chat with BLOCK C (file handoff is enough).\n` +
      `Write BLOCK D to ${handoffDPath} — this loop is waiting.`,
  });

  log(`WAITING for Analyst → ${handoffDPath}`);
  log('Tip: In Cursor, run Analyst with BLOCK C; it should write BLOCK-D.md.');

  const started = Date.now();
  let lastLog = '';

  while (Date.now() - started < waitTimeoutMs) {
    const d = readHandoffD();
    if (d?.includes('### PARITY_VERDICT') && d.includes('### END_PARITY_VERDICT')) {
      const parsed = parseVerdict(d);
      if (parsed.verdict === 'ACCEPT' || parsed.verdict === 'REJECT') {
        log(`analyst file verdict=${parsed.verdict}`);
        return { text: d, agentId: 'cursor-analyst-or-human', runId: `wait-${Date.now()}` };
      }
    }
    const hint = `still waiting for BLOCK-D.md… ${Math.floor((Date.now() - started) / 60000)}m`;
    if (hint !== lastLog) {
      lastLog = hint;
      log(hint);
    }
    await sleep(5000);
  }

  throw Object.assign(new Error(`Timed out waiting for ${handoffDPath}`), { code: 2 });
}

async function runAgent({ role, prompt, agentIds, backend, loop, maxLoops, lastVerdict }) {
  if (dryRun) {
    log(`[dry-run] would start ${role} via ${backend} (${prompt.length} chars)`);
    return {
      text:
        role === 'coder'
          ? `### PARITY_HANDOFF\nbatch: dry-run\nstatus: WAITING_ANALYST_VERIFY\ngaps_claimed_fixed: dry-run only\n### END_PARITY_HANDOFF\n`
          : `### PARITY_VERDICT\nbatch: dry-run\nverdict: ACCEPT\nnext_action_for_coding_agent: IDLE\n### END_PARITY_VERDICT\n`,
      agentId: `dry-${role}`,
      runId: `dry-${role}`,
      dry: true,
    };
  }

  if (role === 'analyst' && backend === 'wait') {
    return waitForAnalystVerdict({ loop, maxLoops, agentIds, lastVerdict });
  }
  if (backend === 'claude') return runClaude({ role, prompt, agentIds });
  if (backend === 'cursor') return runCursor({ role, prompt, agentIds });
  throw new Error(`Unknown backend for ${role}: ${backend}`);
}

function resolveBlockB(coderText) {
  const fromChat = extractTaggedBlock(coderText, 'B');
  if (fromChat) return fromChat;
  if (existsSync(handoffBPath)) {
    const fromFile = extractTaggedBlock(readFileSync(handoffBPath, 'utf8'), 'B');
    if (fromFile) return fromFile;
  }
  return null;
}

async function main() {
  if (!['claude', 'cursor'].includes(coderBackend)) {
    throw new Error(`--coder must be claude|cursor (got ${coderBackend})`);
  }
  if (!['claude', 'cursor', 'wait'].includes(analystBackend)) {
    throw new Error(`--analyst must be claude|cursor|wait (got ${analystBackend})`);
  }

  log(
    `start max-loops=${maxLoops} coder=${coderBackend} analyst=${analystBackend} dryRun=${dryRun} forceCoder=${forceCoder}`,
  );

  const agentIds = { coder: null, analyst: null };
  let lastVerdict = null;
  let reworkD = null;
  const priorD = readHandoffD();
  if (priorD && parseVerdict(priorD).verdict === 'REJECT') {
    reworkD = priorD;
    log('resuming with prior REJECT from BLOCK-D.md');
  }

  /** Mid-flight: coder already done for this batch → skip Claude, go to analyst. */
  let resumeBlockB =
    !forceCoder && !reworkD && isWaitingAnalyst() ? existingHandoffBForResume() : null;
  if (resumeBlockB) {
    log(
      `RESUME mid-batch: issue is WAITING_ANALYST and ${handoffBPath} is present — skipping coder`,
    );
  }

  writeStatus({
    phase: resumeBlockB ? 'WAITING_ANALYST' : 'READY',
    loop: 0,
    maxLoops,
    lastVerdict: reworkD ? 'REJECT' : null,
    note: resumeBlockB
      ? `Resuming Batch mid-flight (coder already done). Waiting for Analyst → BLOCK-D.md. coder=${coderBackend} analyst=${analystBackend}`
      : `coder=${coderBackend} analyst=${analystBackend}. Starting…`,
  });

  for (let loop = 1; loop <= maxLoops; loop++) {
    const md = readIssue();
    let blockB = null;
    let coderOut = { agentId: null, dry: false, text: '' };

    if (resumeBlockB && loop === 1) {
      blockB = resumeBlockB;
      coderOut = { agentId: 'resumed-from-handoff', dry: false, text: blockB };
      agentIds.coder = 'resumed-from-handoff';
      log(`session ${loop}/${maxLoops} — SKIP CODING (resume from BLOCK-B.md)`);
      resumeBlockB = null; // only skip once
    } else {
      const coderPrompt = buildCoderPrompt({ reworkD, md });

      writeStatus({
        phase: 'CODING',
        loop,
        maxLoops,
        lastVerdict,
        coderAgentId: agentIds.coder,
        analystAgentId: agentIds.analyst,
        note: `Session ${loop}: coding via ${coderBackend}${reworkD ? ' (REWORK)' : ''}`,
      });

      log(`session ${loop}/${maxLoops} — CODING (${coderBackend})`);
      try {
        coderOut = await runAgent({
          role: 'coder',
          prompt: coderPrompt,
          agentIds,
          backend: coderBackend,
          loop,
          maxLoops,
          lastVerdict,
        });
      } catch (err) {
        writeStatus({
          phase: 'ERROR',
          loop,
          maxLoops,
          lastVerdict,
          note: String(err.message ?? err),
        });
        console.error(err);
        process.exit(err.code === 2 ? 2 : 1);
      }

      blockB = resolveBlockB(coderOut.text);
      if (!blockB) {
        writeStatus({
          phase: 'ERROR',
          loop,
          maxLoops,
          lastVerdict,
          coderAgentId: coderOut.agentId,
          note: 'No PARITY_HANDOFF in Claude output or BLOCK-B.md',
        });
        console.error('No BLOCK B. Tail:\n', coderOut.text.slice(-800));
        process.exit(2);
      }
      if (!coderOut.dry) {
        writeHandoffB(blockB);
        log(`handoff BLOCK-B.md ready (${blockB.length} chars)`);
      } else {
        log('[dry-run] skip writing BLOCK-B.md');
      }
    }

    writeStatus({
      phase: 'WAITING_ANALYST',
      loop,
      maxLoops,
      lastVerdict,
      coderAgentId: coderOut.agentId,
      note: `Session ${loop}: analyst via ${analystBackend}`,
    });

    log(`session ${loop}/${maxLoops} — ANALYST (${analystBackend})`);
    const analystPrompt = buildAnalystPrompt(blockB, readIssue());
    let analystOut;
    try {
      analystOut = await runAgent({
        role: 'analyst',
        prompt: analystPrompt,
        agentIds,
        backend: analystBackend,
        loop,
        maxLoops,
        lastVerdict,
      });
    } catch (err) {
      writeStatus({
        phase: 'ERROR',
        loop,
        maxLoops,
        lastVerdict,
        coderAgentId: coderOut.agentId,
        note: String(err.message ?? err),
      });
      console.error(err);
      process.exit(err.code === 2 ? 2 : 1);
    }

    let blockD = extractTaggedBlock(analystOut.text, 'D');
    if (!blockD && existsSync(handoffDPath)) {
      blockD = extractTaggedBlock(readFileSync(handoffDPath, 'utf8'), 'D');
    }
    if (!blockD) {
      writeStatus({
        phase: 'ERROR',
        loop,
        maxLoops,
        lastVerdict,
        note: 'No PARITY_VERDICT in analyst output or BLOCK-D.md',
      });
      console.error('No BLOCK D. Tail:\n', analystOut.text.slice(-800));
      process.exit(2);
    }
    if (!analystOut.dry && analystBackend !== 'wait') {
      writeHandoffD(blockD);
    }
    // wait backend already has file written by analyst

    const parsed = parseVerdict(blockD);
    lastVerdict = parsed.verdict;
    log(`verdict=${parsed.verdict} next=${parsed.nextAction}`);

    if (parsed.verdict === 'ACCEPT') {
      writeStatus({
        phase: 'ACCEPT',
        loop,
        maxLoops,
        lastVerdict,
        coderAgentId: coderOut.agentId,
        analystAgentId: analystOut.agentId,
        note:
          loop < maxLoops
            ? `ACCEPT session ${loop}. Next session if issue is READY…`
            : `ACCEPT session ${loop}. max-loops reached.`,
      });
      reworkD = null;
      if (loop >= maxLoops) {
        log('done — ACCEPT and max-loops reached');
        process.exit(0);
      }
      continue;
    }

    if (parsed.verdict === 'REJECT') {
      writeStatus({
        phase: 'REWORK',
        loop,
        maxLoops,
        lastVerdict,
        coderAgentId: coderOut.agentId,
        analystAgentId: analystOut.agentId,
        note: `REJECT session ${loop}. Next session feeds BLOCK D to Claude coder.`,
      });
      reworkD = blockD;
      if (loop >= maxLoops) {
        writeStatus({
          phase: 'STOPPED',
          loop,
          maxLoops,
          lastVerdict: 'REJECT',
          note: 'Stopped with REJECT after max-loops. Re-run `pnpm parity:loop` to continue rework.',
        });
        log('stopped — REJECT and max-loops reached');
        process.exit(0);
      }
      continue;
    }

    writeStatus({
      phase: 'ERROR',
      loop,
      maxLoops,
      note: 'Could not parse ACCEPT|REJECT from BLOCK D',
    });
    process.exit(2);
  }

  writeStatus({
    phase: 'STOPPED',
    loop: maxLoops,
    maxLoops,
    lastVerdict,
    note: 'max-loops reached.',
  });
  log('done — max-loops reached');
}

main().catch((err) => {
  console.error(err);
  writeStatus({ phase: 'ERROR', note: String(err.message ?? err) });
  process.exit(1);
});
