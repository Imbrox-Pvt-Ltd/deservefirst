/**
 * Contracts · password.ts
 * What a password has to be, in one place.
 *
 * The browser and the server both say it, and they had drifted: sign-up and
 * password reset promised 8 characters and the server refused fewer than 12.
 * Only the server's answer counts. The browser asks the same question first,
 * so nobody waits for a refusal the screen could have given.
 *
 * Length first, composition rules not at all. Mandatory symbols and digits push
 * people toward "Password1!", which is measurably worse than a longer phrase.
 * Layer: contracts.
 */

export const PASSWORD_MIN_LENGTH = 12;
/** Unbounded input into a deliberately slow hash is a cheap denial of service. */
export const PASSWORD_MAX_LENGTH = 200;

/** Why a password is refused. Each has a sentence at `password.error.<this>`. */
export type PasswordProblem = 'tooShort' | 'tooLong' | 'common' | 'email';

/**
 * The words the most used passwords are made of. Built in, so no password is
 * ever sent anywhere to be looked up.
 */
const COMMON_WORDS = new Set(
  (
    'password passwort passe motdepasse contrasena senha passphrase secret letmein welcome bienvenue ' +
    'admin administrator administrateur root user login master changeme default test temp guest ' +
    'qwerty qwertyuiop qwertyuiopasdfghjkl azerty azertyuiop qwertz qwertzuiop asdf asdfgh asdfghjkl zxcvbn zxcvbnm qazwsx qazwsxedc ' +
    'abc abcd abcdef abcdefgh abcdefghijkl abcdefghijklmnopqrstuvwxyz iloveyou jetaime ' +
    'monkey dragon football baseball basketball soccer hockey superman batman starwars pokemon ' +
    'sunshine princess shadow michael jordan ashley daniel charlie jessica trustno freedom whatever ' +
    'computer internet summer winter spring autumn hello bonjour google facebook'
  ).split(' '),
);
/** Digits in the order of the keyboard, forward and back. */
const DIGIT_RUNS = ['12345678901234567890', '01234567890123456789'].flatMap((run) => [run, [...run].reverse().join('')]);
const KEYBOARD_WALKS = new Set(['1q2w3e4r5t6y', '1qaz2wsx3edc', 'qwerty123456', '1q2w3e4r5t6y7u', '1qaz2wsx3edc4rfv', 'q1w2e3r4t5y6']);

const LOOKALIKES: Readonly<Record<string, string>> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };

/** `abcabcabc` as `abc`, so a word typed twice is still that word. */
const once = (text: string): string => text.slice(0, (text + text).indexOf(text, 1));

/**
 * One of the most used passwords, or one with the usual additions: digits or
 * punctuation around it, letters written as digits, the same thing twice.
 * A phrase of several words is not, whichever words they are.
 */
export function isCommonPassword(password: string): boolean {
  const text = password.toLowerCase().trim();
  if (KEYBOARD_WALKS.has(text)) return true;
  if (once(text).length <= 2) return true;
  if (/^\d+$/.test(text) && DIGIT_RUNS.some((run) => run.includes(once(text)))) return true;

  const bare = (from: string) => from.replace(/^[^a-z]+|[^a-z]+$/g, '');
  const read = (from: string) => from.replace(/[013457@$!]/g, (sign) => LOOKALIKES[sign]!);
  // The additions are taken off before the digits are read as letters and
  // after: `p4ssw0rd1234` needs the first and `p455w0rd!` the second.
  return [bare(text), read(bare(text)), bare(read(text))].some((word) => COMMON_WORDS.has(once(word)));
}

/** The first thing wrong with it, or null. */
export function passwordProblem(password: string, context: { readonly email?: string } = {}): PasswordProblem | null {
  if (password.length < PASSWORD_MIN_LENGTH) return 'tooShort';
  if (password.length > PASSWORD_MAX_LENGTH) return 'tooLong';
  if (isCommonPassword(password)) return 'common';

  const localPart = context.email?.split('@')[0]?.toLowerCase();
  if (localPart && localPart.length >= 3 && password.toLowerCase().includes(localPart)) return 'email';
  return null;
}

/** What each sentence may name. */
export const PASSWORD_LIMITS = { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH } as const;
