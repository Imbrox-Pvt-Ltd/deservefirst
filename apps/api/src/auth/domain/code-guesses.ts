/**
 * Auth · domain/code-guesses.ts
 * How many wrong authenticator codes an account takes.
 *
 * Whoever is asked for a code has given the right password, so wrong codes are
 * counted for the ACCOUNT, over all sign-ins and addresses. A code has six
 * digits and three of them are right at any moment. From the fifth wrong one on
 * there is a pause after each, up to four hours. That leaves 17 guesses on the
 * first day and 6 on every day after it: 0.7 % in a year of guessing.
 *
 * Recovery codes are not counted here. They cannot be guessed, about 50 bits
 * each, and must open the door while this keeps it shut.
 * Layer: domain (pure).
 */

const MINUTE = 60_000;
/** After the fifth, the sixth and so on; the last one repeats. */
const PAUSES = [1, 2, 4, 8, 15, 30, 60, 120, 240].map((minutes) => minutes * MINUTE);
const WITHOUT_PAUSE = 4;
const LONGEST = PAUSES.at(-1)!;
/** Longer than waiting could gain: starting afresh every day would give more than 6. */
const FORGOTTEN_AFTER = 3 * 24 * 60 * MINUTE;
/**
 * What a right code takes off. Not everything: somebody guessing beside the
 * owner would get a new series with each of the owner's sign-ins.
 */
const EASED_BY = 3;

export interface WrongCodes {
  readonly count: number;
  readonly lastAt: Date | null;
}

export const NO_WRONG_CODES: WrongCodes = { count: 0, lastAt: null };

/** What still counts now. */
function standing(wrong: WrongCodes, now: Date): WrongCodes {
  if (!wrong.lastAt || now.getTime() - wrong.lastAt.getTime() >= FORGOTTEN_AFTER) return NO_WRONG_CODES;
  return wrong;
}

/** Until when no code is looked at, or null. */
export function codesPausedUntil(wrong: WrongCodes, now: Date): Date | null {
  const { count, lastAt } = standing(wrong, now);
  if (!lastAt || count <= WITHOUT_PAUSE) return null;
  const until = lastAt.getTime() + PAUSES[Math.min(count - WITHOUT_PAUSE, PAUSES.length) - 1]!;
  return until > now.getTime() ? new Date(until) : null;
}

export const afterWrongCode = (wrong: WrongCodes, now: Date): WrongCodes => ({
  count: standing(wrong, now).count + 1,
  lastAt: now,
});

export function afterRightCode(wrong: WrongCodes, now: Date): WrongCodes {
  const { count, lastAt } = standing(wrong, now);
  return count <= EASED_BY ? NO_WRONG_CODES : { count: count - EASED_BY, lastAt };
}

/**
 * A new password ends the pause and not the count: whoever guesses needs the
 * new password first, and somebody who also reads the mail gets one code per
 * letter and not a new series.
 */
export function afterNewPassword(wrong: WrongCodes, now: Date): WrongCodes {
  if (!codesPausedUntil(wrong, now)) return wrong;
  return { count: wrong.count, lastAt: new Date(now.getTime() - LONGEST) };
}

/** When the owner hears of it: at the first pause, and now and then while it goes on. */
export const ownerIsTold = (count: number): boolean => count === WITHOUT_PAUSE + 1 || (count > 5 && count % 10 === 0);
