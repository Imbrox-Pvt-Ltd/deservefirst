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
import { codeGuessesTemplate, mailLanguage, passwordChangedTemplate, passwordResetTemplate, verifyEmailTemplate } from '../../core/mail';
import {
  checkPasswordPolicy,
  expiryFor,
  generateToken,
  hashPassword,
  hashToken,
  IdentityRuleError,
  nearestAdminLocale,
  normalizeEmail,
  redemptionMessage,
  checkRedeemable,
  startsAfresh,
  TOKEN_TTL_SECONDS,
  VerificationError,
  verificationUrl,
  verifyPassword,
  type AccountStanding,
  type AddressChoice,
  type HeldThings,
  type TokenPurpose,
  type VerificationToken,
} from '../domain';
import { refuseWait } from '../domain/mail-limit';
import type { ProvenAccount } from './staff-ports';

export interface VerificationTokenRepository {
  create(token: VerificationToken): Promise<void>;
  findByHash(tokenHash: string): Promise<VerificationToken | null>;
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
  passwordHashFor(userId: UserId): Promise<string | null>;
  standingOf(userId: UserId): Promise<AccountStanding | null>;
  /** What an unconfirmed account holds, or null when nothing has to be chosen. */
  heldBy(userId: UserId): Promise<HeldThings | null>;
  /**
   * The new password, the spent link, the ended sessions and, on an address
   * nobody had confirmed, what its owner chose: all of it or nothing. Null when the
   * link was used, or its account settled by another link, a moment earlier.
   */
  resetPassword(link: {
    id: string;
    userId: UserId;
    passwordHash: string;
    locale: string | null;
    choice: AddressChoice | null;
    at: Date;
  }): Promise<(ProvenAccount & { sessionsRevoked: number }) | null>;
}

export interface VerificationPorts {
  newId(): string;
  now(): Date;
  /** Where links point — the accounts host, absolute. */
  baseUrl(): string;
  brandName(): string;
  /** Counts one mail to this address: 0 when it may be sent, else the seconds to wait. */
  mailWait(purpose: TokenPurpose, email: string): Promise<number>;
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
   * Mints a token and sends the email.
   *
   * A newer confirmation retires the earlier ones. A newer reset does not:
   * anybody can ask for one, and could keep ending the link its owner is about
   * to follow. Few can be open at once, because they are few per address and
   * short-lived.
   */
  private async issue(user: Addressee, purpose: TokenPurpose): Promise<void> {
    const { id: userId, email } = user;
    if (purpose !== 'password-reset') await this.tokens.revokeOutstanding(userId, purpose);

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

  /** Tells somebody that their password is known to whoever is guessing their two-step codes. */
  async warnOfGuesses(userId: UserId): Promise<void> {
    const user = await this.identity.findUserById(userId);
    if (!user) return;
    const template = codeGuessesTemplate({
      language: mailLanguage(user.locale),
      brand: this.ports.brandName(),
      // slow-pattern: our own configuration, never a request.
      url: `${this.ports.baseUrl().replace(/\/+$/, '')}/forgot-password`,
    });
    await this.mailer.send({ to: user.email, ...template, metadata: { kind: 'code-guesses', userId } });
  }

  /** Tells somebody that the password of their account was changed by a signed-in person. */
  async tellPasswordChanged(userId: UserId): Promise<void> {
    const user = await this.identity.findUserById(userId);
    if (!user) return;
    const template = passwordChangedTemplate({
      language: mailLanguage(user.locale),
      brand: this.ports.brandName(),
      // slow-pattern: our own configuration, never a request.
      url: `${this.ports.baseUrl().replace(/\/+$/, '')}/forgot-password`,
    });
    await this.mailer.send({ to: user.email, ...template, metadata: { kind: 'password-changed', userId } });
  }

  /** Sends a confirmation link. Called after signup, and on request. */
  async sendVerification(userId: UserId): Promise<void> {
    const user = await this.identity.findUserById(userId);
    if (!user) throw new VerificationError('No such account.');

    refuseWait(await this.ports.mailWait('email-verification', normalizeEmail(user.email)));
    await this.issue(user, 'email-verification');
    await this.ports.audit({
      action: 'auth.email_verification.sent',
      userId: user.id,
      severity: 'info',
      metadata: {},
    });
  }

  /**
   * Whether a reset may be asked for: email is on, and this address was not
   * sent too much already. Counted for unknown addresses too, so the answer
   * says nothing about which exist.
   */
  async admitPasswordReset(rawEmail: string): Promise<void> {
    this.mailer.assertEnabled();
    refuseWait(await this.ports.mailWait('password-reset', normalizeEmail(rawEmail)));
  }

  /**
   * Starts a reset. Says nothing about whether the address exists.
   *
   * Returns void rather than a result, so a caller cannot accidentally branch
   * on something that would leak the answer. Who asked is answered before this
   * is done, because a known address takes longer.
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

  /**
   * Confirms an address for whoever signed up with it.
   *
   * THE LINK ALONE IS NOT ENOUGH. Anybody can sign up with somebody else's
   * address, and the letter then reaches a person who never did: opening it
   * would confirm a stranger's password for them. So the one who follows it has
   * to be the one who signed up, shown by that account's session in this
   * browser or by its password. The mailbox's owner has neither, and a password
   * reset gives them the address without the stranger (`domain/address-proof`).
   */
  async verifyEmail(input: {
    token: string;
    /** Whoever is signed in where the link was opened. */
    signedInAs?: UserId | null;
    password?: string;
  }): Promise<{ userId: UserId }> {
    const found = await this.redeem(input.token, 'email-verification');

    if (input.signedInAs !== found.userId) {
      if (!input.password) {
        throw new ConfirmationNeedsOwnerError(
          'Enter the password you chose when you signed up.',
          'auth.confirm.password',
        );
      }
      const hash = await this.identity.passwordHashFor(found.userId);
      if (!hash || !(await verifyPassword(input.password, hash))) {
        throw new ConfirmationNeedsOwnerError(
          'That is not the password of this account.',
          'auth.confirm.wrongPassword',
        );
      }
    }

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

  /** What a reset link will do, without spending it. Only its holder can ask. */
  async previewReset(token: string): Promise<{ startsAfresh: boolean; holds: HeldThings | null }> {
    const found = await this.redeem(token, 'password-reset');
    const standing = await this.identity.standingOf(found.userId);
    if (!standing) throw notValid();
    return { startsAfresh: startsAfresh(standing), holds: await this.identity.heldBy(found.userId) };
  }

  /**
   * Every session goes, every sign-in left half way, and every app acting as them.
   *
   * Somebody resetting a password is locked out or compromised. In the second
   * case an attacker holds a live session, and leaving it alive makes the
   * whole reset theatre.
   */
  async resetPassword(input: {
    token: string;
    password: string;
    /** The language the page was read in, kept only by an account that starts here. */
    locale?: string | null;
    /** What becomes of an unconfirmed account that holds something. */
    choice?: AddressChoice | null;
  }): Promise<{ userId: UserId; toReview: boolean }> {
    const found = await this.redeem(input.token, 'password-reset');
    const user = await this.identity.findUserById(found.userId);
    if (!user) throw notValid();

    const policy = checkPasswordPolicy(input.password, { email: user.email });
    if (!policy.ok) throw new IdentityRuleError('password', policy.problems.join('; '));

    const settled = await this.identity.resetPassword({
      id: found.id,
      userId: found.userId,
      passwordHash: await hashPassword(input.password),
      locale: nearestAdminLocale(input.locale),
      choice: input.choice ?? null,
      at: this.ports.now(),
    });
    if (!settled) throw new VerificationError(redemptionMessage('used'), 'auth.link.used');

    if (settled.replaced || settled.kept) {
      await this.ports.audit({
        action: settled.kept ? 'auth.account.kept' : 'auth.account.set_aside',
        userId: settled.userId as UserId,
        severity: 'warning',
        metadata: { earlierUserId: found.userId, by: 'password-reset' },
      });
    }
    await this.ports.audit({
      action: 'auth.password_reset.completed',
      userId: settled.userId as UserId,
      severity: 'warning',
      metadata: { sessionsRevoked: settled.sessionsRevoked },
    });

    return { userId: settled.userId as UserId, toReview: settled.toReview };
  }
}

const notValid = () =>
  new VerificationError('That link is not valid. Ask for a new one.', 'auth.link.invalid');

/** The link is good, and whoever holds it has not shown the account is theirs. */
export class ConfirmationNeedsOwnerError extends VerificationError {
  override readonly status = 403;
}
