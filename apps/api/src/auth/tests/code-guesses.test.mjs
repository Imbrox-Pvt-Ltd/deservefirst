/**
 * Auth · tests/code-guesses.test.mjs
 * How many authenticator codes somebody who knows the password can try.
 *
 * Counted by trying as soon as it is allowed, and by every plan of pausing in
 * between that could gain something. The numbers here are the promise.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  afterNewPassword, afterRightCode, afterWrongCode, codesPausedUntil, NO_WRONG_CODES, ownerIsTold,
} from '../../../dist/auth/domain/index.js';

const START = Date.parse('2026-08-08T02:00:00Z');
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const at = (ms) => new Date(START + ms);

/** Guesses made by somebody who tries the moment it is allowed. `also` runs first at each try. */
function guess(until, { stopAt = Infinity, ownerEvery = 0 } = {}) {
  let wrong = NO_WRONG_CODES;
  let made = 0;
  let owner = ownerEvery;
  let now = 0;
  while (now < until) {
    const paused = codesPausedUntil(wrong, at(now));
    if (paused) {
      now = paused.getTime() - START;
      continue;
    }
    // The owner, right between the end of a pause and the next guess.
    if (ownerEvery && now >= owner) {
      wrong = afterRightCode(wrong, at(now));
      owner += ownerEvery;
      continue;
    }
    if (wrong.count >= stopAt) {
      now = wrong.lastAt.getTime() - START + 3 * DAY;
    }
    wrong = afterWrongCode(wrong, at(now));
    made += 1;
  }
  return made;
}

test('17 guesses on the first day, 6 on every day after it', () => {
  assert.equal(guess(DAY), 17);
  assert.equal(guess(31 * DAY) - guess(30 * DAY), 6);
  // Three codes of a million are right at any moment.
  const inAYear = 1 - (1 - 3e-6) ** guess(365 * DAY);
  assert.ok(inAYear < 0.007, String(inAYear));
});

test('waiting until the count is forgotten gains nothing', () => {
  const steady = guess(365 * DAY);
  for (let stopAt = 1; stopAt <= 30; stopAt += 1) {
    assert.ok(guess(365 * DAY, { stopAt }) <= steady, `stopping at ${stopAt}: ${guess(365 * DAY, { stopAt })} of ${steady}`);
  }
});

test('the owner signing in leaves somebody guessing beside them no new series', () => {
  const alone = guess(30 * DAY);
  assert.equal(alone, 191);
  assert.equal(guess(30 * DAY, { ownerEvery: DAY }), alone, 'one sign-in a day gives nothing');
  // However often the owner signs in: three guesses for each, where a whole series is 13.
  for (const hours of [1, 2, 5, 8]) {
    const signIns = (30 * 24) / hours;
    const beside = guess(30 * DAY, { ownerEvery: hours * 60 * MINUTE });
    assert.ok(beside <= alone + 3 * signIns, `every ${hours} h: ${beside}`);
  }
});

test('four wrong codes cost nothing, the fifth a minute, and no pause is longer than four hours', () => {
  let wrong = NO_WRONG_CODES;
  const pauses = [];
  let now = 0;
  for (let n = 0; n < 16; n += 1) {
    wrong = afterWrongCode(wrong, at(now));
    const until = codesPausedUntil(wrong, at(now));
    pauses.push(until ? (until.getTime() - START - now) / MINUTE : 0);
    if (until) now = until.getTime() - START;
  }
  assert.deepEqual(pauses, [0, 0, 0, 0, 1, 2, 4, 8, 15, 30, 60, 120, 240, 240, 240, 240]);
});

test('somebody who mistypes now and then never meets a pause', () => {
  let wrong = NO_WRONG_CODES;
  for (let day = 0; day < 60; day += 1) {
    for (let typo = 0; typo < 3; typo += 1) wrong = afterWrongCode(wrong, at(day * DAY + typo));
    assert.equal(codesPausedUntil(wrong, at(day * DAY + 5)), null);
    wrong = afterRightCode(wrong, at(day * DAY + 10));
  }
  assert.deepEqual(wrong, NO_WRONG_CODES);
});

test('a new password ends the pause and gives one try, not a new series', () => {
  let wrong = { count: 13, lastAt: at(0) };
  assert.ok(codesPausedUntil(wrong, at(1)));
  wrong = afterNewPassword(wrong, at(1));
  assert.equal(codesPausedUntil(wrong, at(1)), null);
  wrong = afterWrongCode(wrong, at(2));
  assert.equal(wrong.count, 14);
  assert.equal(codesPausedUntil(wrong, at(2)).getTime(), at(2).getTime() + 240 * MINUTE);
});

test('the owner hears of the first pause, and now and then after it', () => {
  assert.deepEqual(Array.from({ length: 31 }, (_, count) => count).filter(ownerIsTold), [5, 10, 20, 30]);
});
