/**
 * UI · kit/password-strength.ts
 * How strong a password is, as pure logic.
 *
 * Separate from the component because it has no dependencies and therefore no
 * import graph — which is what lets a plain Node test import it directly, and
 * what lets the server reuse the same judgement later if it ever wants to.
 *
 * LENGTH DOMINATES, deliberately. It is what actually resists a guess: a long
 * ordinary phrase beats a short one with a symbol bolted on, and a meter that
 * rewards punctuation teaches people to write `P@ssw0rd!` and feel safe.
 * Variety counts, but it cannot lift a short password past "weak".
 *
 * This is GUIDANCE, never a gate. The rule that decides whether a password is
 * accepted lives on the server; a meter that refuses would be a second,
 * divergent policy sitting in a browser where it can be ignored anyway.
 * Layer: ui.
 */

export type StrengthLevel = 'weak' | 'fair' | 'good' | 'strong';

export interface Assessment {
  readonly level: StrengthLevel;
  readonly advice: string;
}

export function assessPassword(value: string, minimum = 8): Assessment {
  if (value.length === 0) return { level: 'weak', advice: '' };

  if (value.length < minimum) {
    return { level: 'weak', advice: `Must be at least ${minimum} characters.` };
  }

  const variety = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((set) =>
    set.test(value),
  ).length;

  /**
   * Length thresholds first. A 20-character phrase of plain words is strong
   * however few character classes it uses — which is the honest advice, and the
   * opposite of what most meters say.
   */
  if (value.length >= 20) return { level: 'strong', advice: 'Long enough to be hard to guess.' };
  if (value.length >= 14) {
    return variety >= 2
      ? { level: 'strong', advice: 'Long enough to be hard to guess.' }
      : { level: 'good', advice: 'A few more characters would make this stronger.' };
  }
  if (value.length >= 11) {
    return { level: 'good', advice: 'Longer is better than more symbols.' };
  }
  return {
    level: 'fair',
    advice: 'Longer is better than more symbols — try a phrase you will remember.',
  };
}
