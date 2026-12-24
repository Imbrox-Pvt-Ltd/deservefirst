/**
 * Slow patterns · measure.mjs
 * Whether the time a pattern takes grows faster than the text it is given.
 *
 * Measured, not reasoned about: what the engine really does with a pattern is
 * the question, and a rule about shapes is wrong in both directions. Every
 * attack is tried once at one length, and only one that took noticeable time
 * is tried at growing lengths. Processor time is what decides, so a busy
 * machine does not make a pattern look slow.
 * Layer: tooling.
 */

import { Script, createContext } from 'node:vm';

import { attacksOn, textOf } from './attacks.mjs';

const TRY = new Script('text.replace(pattern, "")');
const LENGTH = 6_000;
/** A step for each character takes a fraction of this at that length. */
const NOTICEABLE_MS = 0.25;
const GIVE_UP_MS = 400;

const place = createContext(Object.create(null));

/** All of them at once, because starting the clock for each costs more than the match. */
const TRY_ALL = new Script(`
  for (; next < texts.length; next++) {
    const from = now();
    texts[next].replace(pattern, "");
    if (now() - from > noticeable) slow.push(next);
  }`);

/** The attacks worth a closer look. One that never ends is the last of them. */
function noticeable(pattern, attacks) {
  const texts = attacks.map((attack) => textOf(attack, LENGTH));
  const slow = [];
  Object.assign(place, { pattern, texts, slow, next: 0, noticeable: NOTICEABLE_MS, now: () => performance.now() });
  try {
    TRY_ALL.runInContext(place, { timeout: GIVE_UP_MS * 5 });
  } catch (error) {
    if (error.code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw error;
    slow.push(place.next);
  }
  return slow.map((index) => attacks[index]);
}

function cost(pattern, text) {
  Object.assign(place, { pattern, text });
  pattern.lastIndex = 0;
  const from = process.cpuUsage();
  try {
    TRY.runInContext(place, { timeout: GIVE_UP_MS });
  } catch (error) {
    if (error.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') return Infinity;
    throw error;
  }
  const { user, system } = process.cpuUsage(from);
  return (user + system) / 1000;
}

const least = (pattern, text, times = 3) => {
  let best = Infinity;
  for (let index = 0; index < times; index++) best = Math.min(best, cost(pattern, text));
  return best;
};

/**
 * Null for a pattern whose time grows with its text, or an attack that shows
 * otherwise: `{ attack, power, ms }`, where power 2 means twice the text, four
 * times the time, and ms is what 6,000 characters cost.
 */
export function slownessOf(source, flags = '') {
  const pattern = new RegExp(source, flags);
  // The first few of them say it as well as all of them do.
  for (const attack of noticeable(pattern, attacksOn(source, flags)).slice(0, 60)) {
    const ms = least(pattern, textOf(attack, LENGTH));
    if (ms < NOTICEABLE_MS / 2) continue;
    if (ms === Infinity) return { attack, power: Infinity, ms };
    // Four times the text: sixteen times the time when it is slow, four when not.
    const more = least(pattern, textOf(attack, LENGTH * 4));
    const power = more === Infinity ? Infinity : Math.log2(more / ms) / 2;
    if (power >= 1.5) return { attack, power, ms };
  }
  return null;
}

/**
 * The same for a pattern that may be slow, because what runs it is stopped in
 * time: null unless twice the text takes about eight times as long. Such a one
 * is stopped on a page of ordinary length, and there is always a better way.
 */
export function steepnessOf(source, flags = '') {
  const pattern = new RegExp(source, flags);
  const short = LENGTH / 2;
  const worst = noticeable(pattern, attacksOn(source, flags))
    .map((attack) => ({ attack, ms: cost(pattern, textOf(attack, short)) }))
    .sort((one, two) => two.ms - one.ms)
    .slice(0, 20);
  for (const { attack } of worst) {
    const ms = least(pattern, textOf(attack, short));
    const more = least(pattern, textOf(attack, short * 4));
    const power = more === Infinity ? Infinity : Math.log2(more / ms) / 2;
    if (power >= 2.5) return { attack, power, ms };
  }
  return null;
}

/** What the worst attack costs at one length, for a text known never to be longer. */
export function costAt(source, flags, length) {
  const pattern = new RegExp(source, flags);
  let worst = 0;
  for (const attack of attacksOn(source, flags)) {
    const text = textOf(attack, length);
    if (cost(pattern, text) > worst) worst = Math.max(worst, least(pattern, text));
  }
  return worst;
}
