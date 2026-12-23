/**
 * Core · tests/jobs.test.mjs
 * The central scheduler, and the four ways schedulers go wrong.
 *
 * `JobDeclaration.schedule` has said "cron expression run by the central
 * scheduler" since the manifest contract was written, and there was no central
 * scheduler — which is why page scheduling could not be built honestly: a
 * "publish on Friday" picker with nothing to publish it is the dead control R5
 * exists to refuse.
 *
 * The rules pinned here are the ones whose absence produces a bug you only see
 * in production: a job overlapping itself publishes everything twice, a failing
 * job that propagates takes every other module's schedule with it, a minute
 * that fires twice does the work twice, and a cron expression this scheduler
 * cannot evaluate must be REFUSED rather than silently never run.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { CronError, JobRunner, parseCron, runInStores } from '../../../dist/core/jobs/index.js';

const ports = () => {
  const warnings = [];
  return { warnings, now: () => new Date('2026-08-09T09:00:00Z'), warn: (m) => warnings.push(m), info: () => {} };
};

const at = (iso) => new Date(iso);

// ------------------------------------------------------------------ the cron

test('every minute matches every minute', () => {
  const schedule = parseCron('* * * * *');
  assert.ok(schedule.matches(at('2026-08-09T09:00:00Z')));
  assert.ok(schedule.matches(at('2026-08-09T09:37:00Z')));
});

test('an exact minute matches only that minute', () => {
  const schedule = parseCron('30 * * * *');
  assert.ok(schedule.matches(at('2026-08-09T09:30:00Z')));
  assert.ok(!schedule.matches(at('2026-08-09T09:31:00Z')));
});

test('a step matches its multiples', () => {
  const schedule = parseCron('*/15 * * * *');
  for (const minute of [0, 15, 30, 45]) {
    assert.ok(schedule.matches(at(`2026-08-09T09:${String(minute).padStart(2, '0')}:00Z`)));
  }
  assert.ok(!schedule.matches(at('2026-08-09T09:16:00Z')));
});

test('an hour and a list are both honoured', () => {
  const schedule = parseCron('0 9,17 * * *');
  assert.ok(schedule.matches(at('2026-08-09T09:00:00Z')));
  assert.ok(schedule.matches(at('2026-08-09T17:00:00Z')));
  assert.ok(!schedule.matches(at('2026-08-09T10:00:00Z')));
});

test('an expression this scheduler cannot evaluate is REFUSED, not ignored', () => {
  /**
   * The decision this file exists to defend. A partial cron that accepts
   * `0 9 * * MON` and quietly never fires is indistinguishable from a broken
   * platform — so it throws at registration, where a deploy can see it.
   */
  assert.throws(() => parseCron('0 9 * * MON'), CronError);
  assert.throws(() => parseCron('0 9 1-5 * *'), CronError);
  assert.throws(() => parseCron('* * * *'), CronError);
});

// ---------------------------------------------------------------- the runner

test('a due job runs', async () => {
  const runner = new JobRunner(ports());
  let runs = 0;
  runner.register({ key: 'a', label: 'A', schedule: '* * * * *', maxAttempts: 1, run: async () => { runs += 1; } });

  await runner.tick(at('2026-08-09T09:00:00Z'));
  assert.equal(runs, 1);
});

test('a job that is not due does not run', async () => {
  const runner = new JobRunner(ports());
  let runs = 0;
  runner.register({ key: 'a', label: 'A', schedule: '30 * * * *', maxAttempts: 1, run: async () => { runs += 1; } });

  await runner.tick(at('2026-08-09T09:00:00Z'));
  assert.equal(runs, 0);
});

test('one minute fires once, however many times the scheduler ticks', async () => {
  /**
   * The tick is faster than a minute on purpose, so a slow event loop cannot
   * skip one. That only works if the runner remembers the minute it ran in.
   */
  const runner = new JobRunner(ports());
  let runs = 0;
  runner.register({ key: 'a', label: 'A', schedule: '* * * * *', maxAttempts: 1, run: async () => { runs += 1; } });

  await runner.tick(at('2026-08-09T09:00:00Z'));
  await runner.tick(at('2026-08-09T09:00:20Z'));
  await runner.tick(at('2026-08-09T09:00:40Z'));
  assert.equal(runs, 1, 'three ticks in one minute is one run');

  await runner.tick(at('2026-08-09T09:01:00Z'));
  assert.equal(runs, 2, 'the next minute runs again');
});

test('a job never overlaps itself', async () => {
  /**
   * A run slower than the interval must not be started again alongside the
   * first — a "publish what is due" job overlapping itself publishes each page
   * twice.
   */
  const runner = new JobRunner(ports());
  let started = 0;
  // Every resolver is kept, so the test can finish even when the rule is broken
  // and the job HAS been started twice — a falsification must fail loudly, not
  // hang the suite and report fewer tests.
  const releases = [];
  runner.register({
    key: 'slow',
    label: 'Slow',
    schedule: '* * * * *',
    maxAttempts: 1,
    run: () => {
      started += 1;
      return new Promise((resolve) => releases.push(resolve));
    },
  });

  const first = runner.tick(at('2026-08-09T09:00:00Z'));
  const second = runner.tick(at('2026-08-09T09:01:00Z'));

  const startedTwice = started;
  for (const release of releases) release();
  await Promise.all([first, second]);

  assert.equal(startedTwice, 1, 'the second minute must not start it again while it is running');
});

test('a failing job is logged and does not stop the others', async () => {
  const p = ports();
  const runner = new JobRunner(p);
  let good = 0;
  runner.register({
    key: 'bad',
    label: 'Bad',
    schedule: '* * * * *',
    maxAttempts: 1,
    run: async () => {
      throw new Error('the pages table is gone');
    },
  });
  runner.register({ key: 'good', label: 'Good', schedule: '* * * * *', maxAttempts: 1, run: async () => { good += 1; } });

  await runner.tick(at('2026-08-09T09:00:00Z'));

  assert.equal(good, 1, 'one broken job must not take the schedule down with it');
  assert.match(p.warnings.join(' '), /bad failed/);
});

test('a job that failed is tried again next minute', async () => {
  const runner = new JobRunner(ports());
  let attempts = 0;
  runner.register({
    key: 'flaky',
    label: 'Flaky',
    schedule: '* * * * *',
    maxAttempts: 3,
    run: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('transient');
    },
  });

  await runner.tick(at('2026-08-09T09:00:00Z'));
  await runner.tick(at('2026-08-09T09:01:00Z'));
  assert.equal(attempts, 2, 'a failure must not disable a job forever');
});

// ------------------------------------------------------------- store by store

test('a store that is suspended or lacks the module is passed over, and its work is still due when it returns', async () => {
  const waiting = new Set(['a', 'b', 'c']);
  const suspended = new Set(['b']);
  const without = new Set(['c']);
  let inside = null;
  const work = {
    due: async () => [...waiting].map((store_id) => ({ store_id })),
    run: async () => waiting.delete(inside),
  };
  const run = () =>
    runInStores(work, {
      isSuspended: async (storeId) => suspended.has(storeId),
      isAvailable: async (storeId) => !without.has(storeId),
      acrossStores: (task) => task(),
      within: async (storeId, task) => {
        inside = storeId;
        await task();
      },
    });

  await run();
  assert.deepEqual([...waiting], ['b', 'c']);
  suspended.clear();
  await run();
  assert.deepEqual([...waiting], ['c']);
  without.clear();
  await run();
  assert.deepEqual([...waiting], []);
});
