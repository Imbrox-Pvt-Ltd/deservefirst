/**
 * Core · jobs/tests/runner.test.mjs
 * The attempt ceiling, and the two ways a ceiling is still a defect.
 *
 * `JobDefinition.maxAttempts` was declared, written in SEVEN places across the
 * existing job tests, and compared to nothing: the runner incremented
 * `job.failures` and interpolated it into a log string. A job declared
 * `* * * * *` that threw every minute threw every minute for the life of the
 * process. The seven settings made the suite read as coverage for a ceiling
 * that did not exist, which is why these live in their own file next to the
 * runner rather than as another line in the file that was already green.
 *
 * Two failure modes are pinned here, not one. A job that retries forever is the
 * defect being fixed; a job that silently STOPS is the defect it is easy to
 * swap it for, and `states` is why the second is not what landed. The third is
 * a ceiling that cannot be undone without a deploy, which is `revive`.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { JobDefinitionError, JobRunner } from '../../../../dist/core/jobs/index.js';

const at = (iso) => new Date(iso);

const ports = () => {
  const warnings = [];
  const infos = [];
  return {
    warnings,
    infos,
    now: () => at('2026-08-09T09:00:00Z'),
    warn: (m) => warnings.push(m),
    info: (m) => infos.push(m),
  };
};

/** A job that always throws, with the message a reader would want recorded. */
const alwaysFails = (maxAttempts, message = 'the pages table is gone') => ({
  key: 'doomed',
  label: 'Doomed',
  schedule: '* * * * *',
  maxAttempts,
  run: async () => {
    throw new Error(message);
  },
});

/** Ticks `count` consecutive minutes from 09:00, returning how many ran. */
const minutes = async (runner, count) => {
  const ran = [];
  for (let i = 0; i < count; i += 1) {
    const minute = String(i).padStart(2, '0');
    ran.push(...(await runner.tick(at(`2026-08-09T09:${minute}:00Z`))));
  }
  return ran;
};

test('a job stops at its declared attempt ceiling instead of retrying forever', async () => {
  const runner = new JobRunner(ports());
  let attempts = 0;
  runner.register({
    ...alwaysFails(3),
    run: async () => {
      attempts += 1;
      throw new Error('still broken');
    },
  });

  // Ten due minutes. Before the ceiling was read, this was ten attempts.
  await minutes(runner, 10);
  assert.equal(attempts, 3, 'maxAttempts: 3 means three attempts, not one per due minute forever');
});

test('the ceiling is the declared number, whatever that number is', async () => {
  // Pinned separately so a hard-coded constant somewhere cannot pass the test
  // above by accident — the point of the gap was that the FIELD was not read.
  for (const ceiling of [1, 2, 5]) {
    const runner = new JobRunner(ports());
    let attempts = 0;
    runner.register({
      ...alwaysFails(ceiling),
      run: async () => {
        attempts += 1;
        throw new Error('still broken');
      },
    });
    await minutes(runner, 12);
    assert.equal(attempts, ceiling, `maxAttempts: ${ceiling} must permit exactly ${ceiling}`);
  }
});

test('giving up is its own log line, naming the ceiling', async () => {
  /**
   * A job that silently stops is a different defect from one that silently
   * retries. The per-failure warning already existed; this asserts the SECOND
   * line, because an operator grepping for a job that gave up must not have to
   * know it was spelled as an ordinary failure.
   */
  const p = ports();
  const runner = new JobRunner(p);
  runner.register(alwaysFails(2));

  await minutes(runner, 5);

  const dead = p.warnings.filter((line) => line.includes('DEAD'));
  assert.equal(dead.length, 1, 'exactly one line, at the moment it gave up');
  assert.match(dead[0], /doomed/, 'names the job');
  assert.match(dead[0], /2 of 2 attempts/, 'names the count and the ceiling it was measured against');
  assert.match(dead[0], /the pages table is gone/, 'carries the reason');
});

test('a dead job is observable, with the reason that killed it', async () => {
  const runner = new JobRunner(ports());
  runner.register(alwaysFails(2, 'connect ECONNREFUSED'));

  const before = runner.states[0];
  assert.equal(before.health, 'ok', 'a job that has not run is healthy, not dead');
  assert.equal(before.maxAttempts, 2, 'the ceiling is reported, so it can be read against the count');

  await runner.tick(at('2026-08-09T09:00:00Z'));
  const failing = runner.states[0];
  assert.equal(failing.health, 'failing', 'the window before the ceiling is the one worth seeing');
  assert.equal(failing.failures, 1);

  await runner.tick(at('2026-08-09T09:01:00Z'));
  const dead = runner.states[0];
  assert.equal(dead.health, 'dead');
  assert.equal(dead.failures, 2);
  assert.equal(dead.lastError, 'connect ECONNREFUSED', 'the state answers "why", not just "no"');
  assert.equal(dead.deadAt, '2026-08-09T09:01:00.000Z', 'and when');
});

test('a dead job is skipped, not reported as having run', async () => {
  // `tick` returns the keys it ran. A dead job must leave that list, or every
  // caller that counts runs would count the ones that did not happen.
  const runner = new JobRunner(ports());
  runner.register(alwaysFails(1));

  const ran = await minutes(runner, 4);
  assert.deepEqual(ran, ['doomed'], 'one run, then nothing');
});

test('a job that recovers before the ceiling keeps its budget', async () => {
  /**
   * The legitimate direction, and the one a ceiling breaks if it counts total
   * failures rather than consecutive ones: two failures a week apart on a
   * `maxAttempts: 2` job must not kill it.
   */
  const runner = new JobRunner(ports());
  let attempts = 0;
  runner.register({
    key: 'flaky',
    label: 'Flaky',
    schedule: '* * * * *',
    maxAttempts: 2,
    run: async () => {
      attempts += 1;
      // Fails on every odd attempt: 1 fails, 2 succeeds, 3 fails, 4 succeeds.
      if (attempts % 2 === 1) throw new Error('transient');
    },
  });

  await minutes(runner, 8);
  assert.equal(attempts, 8, 'a success must reset the count, or an intermittent job dies');
  assert.equal(runner.states[0].health, 'ok');
  assert.equal(runner.states[0].lastError, null, 'a success clears the reason too');
});

test('a dead job can be revived without a deploy', async () => {
  const p = ports();
  const runner = new JobRunner(p);
  let attempts = 0;
  runner.register({
    ...alwaysFails(2),
    run: async () => {
      attempts += 1;
      if (attempts <= 2) throw new Error('the database was down');
    },
  });

  await minutes(runner, 4);
  assert.equal(runner.states[0].health, 'dead');
  assert.equal(attempts, 2);

  assert.equal(runner.revive('doomed'), true);
  const revived = runner.states[0];
  assert.equal(revived.health, 'ok');
  assert.equal(revived.failures, 0);
  assert.equal(revived.lastError, null);
  assert.equal(revived.deadAt, null);

  await runner.tick(at('2026-08-09T09:10:00Z'));
  assert.equal(attempts, 3, 'a revived job runs again');
  assert.match(p.infos.join(' '), /doomed revived/);
});

test('reviving a key nothing registered says so rather than succeeding', async () => {
  const runner = new JobRunner(ports());
  assert.equal(runner.revive('no-such-job'), false);
});

test('an attempt ceiling this scheduler cannot honour is REFUSED at registration', async () => {
  /**
   * The same decision `parseCron` makes, for the same reason. Now that the
   * field is read, `maxAttempts: 0` means "dead before the first run" and a
   * fraction means a ceiling no integer count reaches — both present as a job
   * that silently never ran, which is the failure registration-time refusal
   * exists to prevent.
   */
  const runner = new JobRunner(ports());
  for (const ceiling of [0, -1, 1.5, Number.NaN]) {
    assert.throws(
      () => runner.register({ ...alwaysFails(ceiling), key: `bad-${String(ceiling)}` }),
      JobDefinitionError,
      `maxAttempts ${String(ceiling)} must stop a deploy, not quietly mean never`,
    );
  }
  assert.deepEqual(runner.registered, [], 'nothing was registered');
});

test('stopping waits for the job under way, and begins no other', { timeout: 10_000 }, async () => {
  const runner = new JobRunner(ports());
  const ran = [];
  let finish;
  const long = new Promise((resolve) => { finish = resolve; });
  const job = (key, run) => ({ key, label: key, schedule: '* * * * *', maxAttempts: 3, run });
  runner.register(job('long', async () => { ran.push('begun'); await long; ran.push('ended'); }));
  runner.register(job('next', async () => { ran.push('next'); }));

  runner.start(5);
  while (ran.length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
  let stopped = false;
  const stopping = runner.stop().then(() => { stopped = true; });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(stopped, false, 'a job is still at work');
  finish();
  await stopping;
  assert.deepEqual(ran, ['begun', 'ended']);
});
