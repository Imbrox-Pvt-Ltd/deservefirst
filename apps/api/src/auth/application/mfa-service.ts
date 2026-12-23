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
  verifyPassword,
  verifyTotp,
} from '../domain';

export class MfaError extends Error {
  readonly status = 400;
  constructor(
    detail: string,
    /** The catalogue key the same sentence has. */
    readonly reason: string,
  ) {
    super(detail);
    this.name = 'MfaError';
  }
}

export interface MfaIdentity {
  findUserById(id: UserId): Promise<{ id: UserId; email: string; mfaEnabled: boolean } | null>;
  passwordHashFor(userId: UserId): Promise<string | null>;
  mfaSecretFor(userId: UserId): Promise<string | null>;
  setMfa(userId: UserId, input: { enabled: boolean; secret: string | null }): Promise<void>;
  replaceRecoveryCodes(userId: UserId, hashes: readonly string[]): Promise<void>;
}

export interface MfaPorts {
  now(): Date;
  issuer(): string;
  audit(event: {
    action: string;
    userId: UserId;
    severity: 'info' | 'warning' | 'critical';
    metadata: Record<string, unknown>;
  }): Promise<void>;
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
    if (user.mfaEnabled) throw new MfaError('Two-step authentication is already on.', 'security.error.alreadyOn');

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
  async confirmEnrolment(userId: UserId, code: string): Promise<{ recoveryCodes: readonly string[] }> {
    const enrolment = this.pending.get(userId);
    if (!enrolment || enrolment.expiresAt.getTime() <= this.ports.now().getTime()) {
      this.pending.delete(userId);
      throw new MfaError('That setup expired. Start again.', 'security.error.setupExpired');
    }

    if (!verifyTotp(enrolment.secret, code, this.ports.now().getTime())) {
      // The secret stays pending: a mistyped code should not restart setup and
      // make somebody rescan the QR.
      throw new MfaError('That code is not right. Check your authenticator and try again.', 'security.error.code');
    }

    const codes = generateRecoveryCodes();
    await this.identity.setMfa(userId, { enabled: true, secret: enrolment.secret });
    await this.identity.replaceRecoveryCodes(userId, codes.hashes);
    this.pending.delete(userId);

    await this.ports.audit({
      action: 'auth.mfa.enabled',
      userId,
      severity: 'warning',
      metadata: { recoveryCodes: codes.plaintext.length },
    });

    return { recoveryCodes: codes.plaintext };
  }

  /**
   * Turning it off requires the CURRENT PASSWORD, not a code.
   *
   * Somebody who has walked away from an unlocked laptop is the threat here,
   * and they have the session and often the phone. The password is the thing an
   * attacker at the keyboard does not have. It is also the one factor that
   * still works when the authenticator is what has gone wrong.
   */
  async disable(userId: UserId, password: string): Promise<void> {
    const user = await this.identity.findUserById(userId);
    if (!user) throw new MfaError('No such account.', 'error.code.unauthenticated');
    if (!user.mfaEnabled) throw new MfaError('Two-step authentication is not on.', 'security.error.notOn');

    const hash = await this.identity.passwordHashFor(userId);
    if (!hash || !(await verifyPassword(password, hash))) {
      throw new MfaError('That password is not right.', 'security.error.password');
    }

    await this.identity.setMfa(userId, { enabled: false, secret: null });
    // Cleared with it: codes for a factor that is off are a standing bypass.
    await this.identity.replaceRecoveryCodes(userId, []);

    await this.ports.audit({
      action: 'auth.mfa.disabled',
      userId,
      severity: 'critical',
      metadata: {},
    });
  }

  /** Fresh codes, invalidating the old set. Requires the password too. */
  async regenerateRecoveryCodes(
    userId: UserId,
    password: string,
  ): Promise<{ recoveryCodes: readonly string[] }> {
    const hash = await this.identity.passwordHashFor(userId);
    if (!hash || !(await verifyPassword(password, hash))) {
      throw new MfaError('That password is not right.', 'security.error.password');
    }

    const codes = generateRecoveryCodes();
    await this.identity.replaceRecoveryCodes(userId, codes.hashes);

    await this.ports.audit({
      action: 'auth.mfa.recovery_codes_regenerated',
      userId,
      severity: 'warning',
      metadata: {},
    });

    return { recoveryCodes: codes.plaintext };
  }

  /** Used by tests and by the enrolment screen to hash a code for comparison. */
  static hashRecoveryCode(code: string): string {
    return hashToken(code);
  }
}
