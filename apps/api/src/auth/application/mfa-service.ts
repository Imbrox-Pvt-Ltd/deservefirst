/**
 * Auth · application/mfa-service.ts
 * Turning two-factor authentication on and off.
 *
 * Enrolment is TWO steps and cannot be one. The secret is generated and shown,
 * and only a correct code from the authenticator turns it on — because the
 * failure being prevented is somebody enabling two-factor against an app that
 * never actually stored the secret, which locks them out of their own account
 * with no way back. Proving the app works before trusting it is the whole
 * design.
 *
 * Recovery codes are issued at the moment it is enabled, not on request later.
 * Somebody who loses their phone cannot ask for them then — the endpoint that
 * would issue them is behind the factor they have lost.
 * Layer: application.
 */

import type { UserId } from '@deservefirst/contracts';

import {
  buildOtpAuthUrl,
  generateRecoveryCodes,
  generateTotpSecret,
  hashToken,
  ownerIsTold,
  totpStepOf,
  verifyPassword,
} from '../domain';
import { codeRefusal, type SecondFactorCode, type SecondFactorOutcome } from './second-factor';

export class MfaError extends Error {
  readonly status = 400;
  constructor(
    detail: string,
    /** The catalogue key the same sentence has. */
    readonly reason: string,
    readonly params?: Readonly<Record<string, string | number>>,
  ) {
    super(detail);
    this.name = 'MfaError';
  }
}

const alreadyOn = () => new MfaError('Two-step authentication is already on.', 'security.error.alreadyOn');
const notOn = () => new MfaError('Two-step authentication is not on.', 'security.error.notOn');

export interface MfaIdentity {
  findUserById(id: UserId): Promise<{ id: UserId; email: string; mfaEnabled: boolean } | null>;
  passwordHashFor(userId: UserId): Promise<string | null>;
  /** False when it was already on, so nobody is shown codes that do not work. */
  enableMfa(
    userId: UserId,
    /** `sessionId`: the session that gave the code, which has proved it from now on. */
    input: { secret: string; recoveryCodeHashes: readonly string[]; usedStep: number; sessionId?: string },
  ): Promise<boolean>;
  /**
   * The secret, the codes and the last step go together, and only when the code
   * is right. `moved` when it was off.
   */
  disableMfa(userId: UserId, given: SecondFactorCode, at: Date): Promise<SecondFactorOutcome>;
  /** `moved` when two-step is off: codes for a factor that is off are a way in. */
  replaceRecoveryCodes(
    userId: UserId,
    hashes: readonly string[],
    given: SecondFactorCode,
    at: Date,
  ): Promise<SecondFactorOutcome>;
}

export interface MfaPorts {
  now(): Date;
  issuer(): string;
  /** Tells the owner that somebody keeps guessing codes. */
  warnOfGuesses(userId: UserId): Promise<void>;
  audit(event: {
    action: string;
    userId: UserId;
    severity: 'info' | 'warning' | 'critical';
    metadata: Record<string, unknown>;
  }): Promise<void>;
}

/** What changing two-step sign-in asks for, whatever the session has shown before. */
export interface BothFactors {
  readonly password: string;
  readonly given: SecondFactorCode;
}

/**
 * Where an in-progress enrolment lives.
 *
 * Deliberately NOT the user row. A secret written there before it is confirmed
 * is a half-configured account: if the process dies between generating and
 * confirming, the row carries a secret nobody's app knows. Holding it here means
 * an abandoned enrolment simply expires.
 */
interface PendingEnrolment {
  readonly secret: string;
  readonly expiresAt: Date;
}

const ENROLMENT_TTL_MS = 10 * 60 * 1000;

export class MfaService {
  private readonly pending = new Map<string, PendingEnrolment>();

  constructor(
    private readonly identity: MfaIdentity,
    private readonly ports: MfaPorts,
  ) {}

  /** Step 1: a secret and the URI a QR code encodes. Nothing is enabled yet. */
  async beginEnrolment(userId: UserId): Promise<{ secret: string; otpauthUrl: string }> {
    const user = await this.identity.findUserById(userId);
    if (!user) throw new MfaError('No such account.', 'error.code.unauthenticated');
    if (user.mfaEnabled) throw alreadyOn();

    const secret = generateTotpSecret();
    this.pending.set(userId, {
      secret,
      expiresAt: new Date(this.ports.now().getTime() + ENROLMENT_TTL_MS),
    });

    return {
      secret,
      otpauthUrl: buildOtpAuthUrl({
        secret,
        accountName: user.email,
        issuer: this.ports.issuer(),
      }),
    };
  }

  /**
   * Step 2: a code from the app proves it holds the secret.
   *
   * Returns the recovery codes ONCE, in plaintext. They are stored hashed, so
   * this is the only moment they can be shown — which the screen has to say.
   */
  async confirmEnrolment(userId: UserId, code: string, sessionId?: string): Promise<{ recoveryCodes: readonly string[] }> {
    const enrolment = this.pending.get(userId);
    if (!enrolment || enrolment.expiresAt.getTime() <= this.ports.now().getTime()) {
      this.pending.delete(userId);
      throw new MfaError('That setup expired. Start again.', 'security.error.setupExpired');
    }

    const usedStep = totpStepOf(enrolment.secret, code, this.ports.now().getTime());
    if (usedStep === null) {
      // The secret stays pending: a mistyped code should not restart setup and
      // make somebody rescan the QR.
      throw new MfaError('That code is not right. Check your authenticator and try again.', 'security.error.code');
    }

    const codes = generateRecoveryCodes();
    // This code is used too: it does not open a session after this.
    const enabled = await this.identity.enableMfa(userId, {
      secret: enrolment.secret,
      recoveryCodeHashes: codes.hashes,
      usedStep,
      ...(sessionId ? { sessionId } : {}),
    });
    this.pending.delete(userId);
    if (!enabled) throw alreadyOn();

    await this.ports.audit({
      action: 'auth.mfa.enabled',
      userId,
      severity: 'warning',
      metadata: { recoveryCodes: codes.plaintext.length },
    });

    return { recoveryCodes: codes.plaintext };
  }

  /**
   * Turning it off asks for both: the password, and a code or a recovery code.
   *
   * Either alone is what one thief has. The password would let whoever knows it
   * swap the authenticator for their own, and that is all the second step is
   * there to prevent; a code is on the phone that lies beside the open laptop.
   * It holds for a session that gave a code at sign-in as well, which may be hours old.
   *
   * Replacing an authenticator is this and then a new enrolment. Without the
   * phone a recovery code does it.
   */
  async disable(userId: UserId, by: BothFactors): Promise<void> {
    const user = await this.identity.findUserById(userId);
    if (!user) throw new MfaError('No such account.', 'error.code.unauthenticated');
    if (!user.mfaEnabled) throw notOn();

    await this.checkPassword(userId, by.password);
    const at = this.ports.now();
    await this.accept(userId, await this.identity.disableMfa(userId, by.given, at), at);

    await this.ports.audit({
      action: 'auth.mfa.disabled',
      userId,
      severity: 'critical',
      metadata: {},
    });
  }

  /** Fresh codes, invalidating the old set. Each one opens the account, so it asks for the same. */
  async regenerateRecoveryCodes(userId: UserId, by: BothFactors): Promise<{ recoveryCodes: readonly string[] }> {
    await this.checkPassword(userId, by.password);
    const codes = generateRecoveryCodes();
    const at = this.ports.now();
    await this.accept(userId, await this.identity.replaceRecoveryCodes(userId, codes.hashes, by.given, at), at);

    await this.ports.audit({
      action: 'auth.mfa.recovery_codes_regenerated',
      userId,
      severity: 'warning',
      metadata: {},
    });

    return { recoveryCodes: codes.plaintext };
  }

  /** Before the code, so that nobody without the password can try codes here. */
  private async checkPassword(userId: UserId, password: string): Promise<void> {
    const hash = await this.identity.passwordHashFor(userId);
    if (!hash || !(await verifyPassword(password, hash))) {
      throw new MfaError('That password is not right.', 'security.error.password');
    }
  }

  private async accept(userId: UserId, result: SecondFactorOutcome, at: Date): Promise<void> {
    if (result.outcome === 'passed') return;
    if (result.outcome === 'moved') throw notOn();
    await this.ports.audit({
      action: result.outcome === 'paused' ? 'auth.mfa.paused' : 'auth.mfa.failed',
      userId,
      severity: 'warning',
      metadata: {},
    });
    if (result.outcome !== 'paused' && result.wrongCodes !== null && ownerIsTold(result.wrongCodes)) {
      await this.ports.warnOfGuesses(userId);
    }
    const { detail, reason, params } = codeRefusal(result, at);
    throw new MfaError(detail, reason, params);
  }

  /** Used by tests and by the enrolment screen to hash a code for comparison. */
  static hashRecoveryCode(code: string): string {
    return hashToken(code);
  }
}
