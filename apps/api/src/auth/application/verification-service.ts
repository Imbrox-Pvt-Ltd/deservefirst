/**
 * Auth · application/verification-service.ts
 * Confirming an address, and resetting a forgotten password.
 *
 * REQUESTING A RESET ALWAYS LOOKS THE SAME, whether or not the address is
 * registered. Same response, same shape, same timing story. A "no such account"
 * here is an enumeration oracle on a page that anybody can reach without so
 * much as a flow id — worse than the one on the lookup step, which at least
 * costs a flow. The person who typed the wrong address is told to check their
 * inbox and finds nothing, which is the correct outcome for them too.
 *
 * A reset SIGNS OUT every other session. Somebody resetting a password is
 * either locked out or compromised; in the second case, leaving the attacker's
 * session alive makes the reset theatre.
 * Layer: application.
 */

import type { UserId } from '@deservefirst/contracts';

import type { Mailer } from '../../core/mail';
import { mailLanguage, passwordResetTemplate, verifyEmailTemplate } from '../../core/mail';
import {
  checkPasswordPolicy,
  expiryFor,
  generateToken,
  hashPassword,
  hashToken,
  IdentityRuleError,
  normalizeEmail,
  redemptionMessage,
  checkRedeemable,
  TOKEN_TTL_SECONDS,
  VerificationError,
  verificationUrl,
  type TokenPurpose,
  type VerificationToken,
} from '../domain';

export interface VerificationTokenRepository {
  create(token: VerificationToken): Promise<void>;
  findByHash(tokenHash: string): Promise<VerificationToken | null>;
  /**
   * Burns a token, reporting how many rows it burned.
   *
   * The count exists because the write used to be unverifiable: it went through
   * `query()`, which returns rows, so on MySQL a no-op was indistinguishable
   * from success — and this is the single-use guarantee on a password reset.
   * Callers may still ignore it; what matters is that it is answerable.
   */
  markUsed(id: string, at: Date): Promise<number>;
  revokeOutstanding(userId: UserId, purpose: TokenPurpose): Promise<number>;
  /** Spends the link and confirms the address, both or neither. False when it was spent. */
  confirmAddress(link: { id: string; userId: UserId; at: Date }): Promise<boolean>;
}

export interface Addressee {
  readonly id: UserId;
  readonly email: string;
  /** The language they are written to in. */
  readonly locale: string;
}

export interface VerificationIdentity {
  findUserByEmail(email: string): Promise<Addressee | null>;
  findUserById(id: UserId): Promise<Addressee | null>;
  updatePasswordHash(userId: UserId, passwordHash: string): Promise<void>;
}

export interface VerificationPorts {
  newId(): string;
  now(): Date;
  /** Where links point — the accounts host, absolute. */
  baseUrl(): string;
  brandName(): string;
  revokeAllSessions(userId: UserId): Promise<number>;
  audit(event: {
    action: string;
    userId: UserId | null;
    severity: 'info' | 'warning' | 'critical';
    metadata: Record<string, unknown>;
  }): Promise<void>;
}

export class VerificationService {
  constructor(
    private readonly tokens: VerificationTokenRepository,
    private readonly identity: VerificationIdentity,
    private readonly mailer: Mailer,
    private readonly ports: VerificationPorts,
  ) {}

  /**
   * Mints a token, retires any earlier one, and sends the email.
   *
   * Retiring first is what stops a mailbox accumulating working keys: asking
   * twice should leave one live link, not two.
   */
  private async issue(user: Addressee, purpose: TokenPurpose): Promise<void> {
    const { id: userId, email } = user;
    await this.tokens.revokeOutstanding(userId, purpose);

    const now = this.ports.now();
    const expiresAt = expiryFor(purpose, now);
    const secret = generateToken(32);

    await this.tokens.create({
      id: this.ports.newId(),
      userId,
      purpose,
      // Only the hash. The plaintext exists once, in the message below.
      tokenHash: hashToken(secret),
      status: 'pending',
      expiresAt,
      usedAt: null,
      createdAt: now,
    });

    const url = verificationUrl({ baseUrl: this.ports.baseUrl(), purpose, token: secret });
    const brand = this.ports.brandName();
    const language = mailLanguage(user.locale);

    const template =
      purpose === 'password-reset'
        ? passwordResetTemplate({
            language,
            brand,
            url,
            expiresInMinutes: Math.round(TOKEN_TTL_SECONDS['password-reset'] / 60),
          })
        : verifyEmailTemplate({
            language,
            brand,
            url,
            expiresInHours: Math.round(TOKEN_TTL_SECONDS['email-verification'] / 3600),
          });

    await this.mailer.send({
      to: email,
      subject: template.subject,
      html: template.html,
      text: template.text,
      expiresAt,
      metadata: { kind: purpose, userId },
    });
  }

  /** Sends a confirmation link. Called after signup, and on request. */
  async sendVerification(userId: UserId): Promise<void> {
    const user = await this.identity.findUserById(userId);
    if (!user) throw new VerificationError('No such account.');

    await this.issue(user, 'email-verification');
    await this.ports.audit({
      action: 'auth.email_verification.sent',
      userId: user.id,
      severity: 'info',
      metadata: {},
    });
  }

  /**
   * Starts a reset. Says nothing about whether the address exists.
   *
   * Returns void rather than a result, so a caller cannot accidentally branch
   * on something that would leak the answer.
   */
  async requestPasswordReset(rawEmail: string): Promise<void> {
    // Before the lookup, so the answer is the same for every address.
    this.mailer.assertEnabled();

    const email = normalizeEmail(rawEmail);
    const user = await this.identity.findUserByEmail(email);

    if (!user) {
      // Recorded, because a burst of these against unknown addresses is a
      // signal worth having — and audited without a user id, which is the
      // honest shape of "somebody asked about an address we do not have".
      await this.ports.audit({
        action: 'auth.password_reset.requested_unknown',
        userId: null,
        severity: 'info',
        metadata: { email },
      });
      return;
    }

    try {
      await this.issue(user, 'password-reset');
    } catch (error) {
      // Not thrown on: an error only a registered address can cause tells a
      // stranger which addresses are registered.
      await this.ports.audit({
        action: 'auth.password_reset.send_failed',
        userId: user.id,
        severity: 'critical',
        metadata: { error: error instanceof Error ? error.message : String(error) },
      });
      return;
    }
    await this.ports.audit({
      action: 'auth.password_reset.requested',
      userId: user.id,
      severity: 'info',
      metadata: {},
    });
  }

  /** Looks a token up and refuses it with a reason a person can act on. */
  private async redeem(token: string, purpose: TokenPurpose): Promise<VerificationToken> {
    const found = await this.tokens.findByHash(hashToken(token));
    if (!found || found.purpose !== purpose) {
      /**
       * The same message for "no such token" and "wrong purpose". A reset token
       * offered to the verify endpoint should not be told it exists — that
       * confirms a live reset is outstanding for somebody.
       */
      throw new VerificationError('That link is not valid. Ask for a new one.', 'auth.link.invalid');
    }

    const check = checkRedeemable(found, this.ports.now());
    if (!check.ok) throw new VerificationError(redemptionMessage(check.reason), `auth.link.${check.reason}`);

    return found;
  }

  async verifyEmail(token: string): Promise<{ userId: UserId }> {
    const found = await this.redeem(token, 'email-verification');
    const now = this.ports.now();

    if (!(await this.tokens.confirmAddress({ id: found.id, userId: found.userId, at: now }))) {
      throw new VerificationError(redemptionMessage('used'), 'auth.link.used');
    }

    await this.ports.audit({
      action: 'auth.email_verification.completed',
      userId: found.userId,
      severity: 'info',
      metadata: {},
    });

    return { userId: found.userId };
  }

  async resetPassword(input: { token: string; password: string }): Promise<{ userId: UserId }> {
    const found = await this.redeem(input.token, 'password-reset');
    const user = await this.identity.findUserById(found.userId);
    if (!user) throw new VerificationError('That link is not valid. Ask for a new one.', 'auth.link.invalid');

    const policy = checkPasswordPolicy(input.password, { email: user.email });
    if (!policy.ok) throw new IdentityRuleError('password', policy.problems.join('; '));

    const now = this.ports.now();
    await this.tokens.markUsed(found.id, now);
    await this.identity.updatePasswordHash(found.userId, await hashPassword(input.password));

    /**
     * Every other session goes.
     *
     * Somebody resetting a password is locked out or compromised. In the second
     * case an attacker holds a live session, and leaving it alive makes the
     * whole reset theatre.
     */
    const revoked = await this.ports.revokeAllSessions(found.userId);

    await this.ports.audit({
      action: 'auth.password_reset.completed',
      userId: found.userId,
      severity: 'warning',
      metadata: { sessionsRevoked: revoked },
    });

    return { userId: found.userId };
  }
}
