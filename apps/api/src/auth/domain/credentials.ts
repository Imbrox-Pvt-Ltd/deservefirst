/**
 * Auth · domain/credentials.ts
 * Password hashing, one-time tokens and session-token handling.
 *
 * Ported from the donor codebase with two deliberate changes: scrypt runs
 * asynchronously (the synchronous variant blocks the event loop, which turns a
 * login spike into an availability incident) and the cost parameters are
 * explicit rather than Node's defaults.
 * Layer: domain (pure; Node crypto only, no framework).
 */

import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';

import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, passwordProblem, type PasswordProblem } from '@deservefirst/contracts';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: string,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

/**
 * Cost parameters, stored alongside each hash so they can be raised later
 * without invalidating existing passwords. N=2^16 is roughly 100 ms on modern
 * hardware — expensive enough to matter to an attacker, cheap enough for a login.
 */
const SCRYPT = { N: 65536, r: 8, p: 1, keyLength: 64, maxmem: 128 * 65536 * 8 * 2 };

const HASH_PREFIX = 'scrypt';

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, SCRYPT.keyLength, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    maxmem: SCRYPT.maxmem,
  });
  // Parameters travel with the hash so a future cost increase is a rehash on
  // next login rather than a forced reset for everyone.
  return `${HASH_PREFIX}$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== HASH_PREFIX) return false;

  const [, rawN, rawR, rawP, salt, expected] = parts;
  const N = Number(rawN);
  const r = Number(rawR);
  const p = Number(rawP);
  if (!salt || !expected || !Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p)) {
    return false;
  }

  const expectedBuffer = Buffer.from(expected, 'hex');
  const derived = await scryptAsync(password, salt, expectedBuffer.length, {
    N,
    r,
    p,
    maxmem: 128 * N * r * 2,
  });

  if (derived.length !== expectedBuffer.length) return false;
  // Constant-time: a length-or-content early exit leaks the hash a byte at a time.
  return timingSafeEqual(derived, expectedBuffer);
}

/** True when a stored hash was made with weaker parameters than we now use. */
export function needsRehash(stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== HASH_PREFIX) return true;
  return Number(parts[1]) < SCRYPT.N;
}

// --- password policy --------------------------------------------------------

/** The rule itself is in `@deservefirst/contracts`, which the forms read too. */
const PROBLEMS: Readonly<Record<PasswordProblem, string>> = {
  tooShort: `must be at least ${PASSWORD_MIN_LENGTH} characters`,
  tooLong: `must be ${PASSWORD_MAX_LENGTH} characters or fewer`,
  common: 'is one of the most commonly used passwords',
  email: 'cannot contain your email address',
};

export interface PasswordPolicyResult {
  readonly ok: boolean;
  readonly problem: PasswordProblem | null;
  /** The same in English, for a log and for the command line. */
  readonly problems: readonly string[];
}

export function checkPasswordPolicy(password: string, context: { email?: string } = {}): PasswordPolicyResult {
  const problem = passwordProblem(password, context);
  return { ok: problem === null, problem, problems: problem ? [PROBLEMS[problem]] : [] };
}

/** The catalogue key for what is wrong, by the sentence the rule gave. */
export function passwordReason(detail: string): string {
  const problem = Object.entries(PROBLEMS).find(([, sentence]) => sentence === detail)?.[0];
  return problem ? `password.error.${problem}` : 'identity.error.password';
}

// --- tokens -----------------------------------------------------------------

/**
 * Session and one-time tokens are stored HASHED. A database disclosure then
 * yields no usable credential, which is the whole point of not storing the
 * token itself.
 */
export function generateToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function tokensMatch(candidate: string, storedHash: string): boolean {
  const candidateHash = Buffer.from(hashToken(candidate), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  if (candidateHash.length !== stored.length) return false;
  return timingSafeEqual(candidateHash, stored);
}

/**
 * A short numeric code for email or SMS verification. `randomInt` is
 * cryptographically secure and unbiased — Math.random would be neither.
 */
export function generateNumericCode(digits = 6): string {
  const max = 10 ** digits;
  return String(randomInt(0, max)).padStart(digits, '0');
}

/** The `rid` threading the whole login chain, so every step is correlatable. */
export function generateRequestId(): string {
  return generateToken(16);
}
