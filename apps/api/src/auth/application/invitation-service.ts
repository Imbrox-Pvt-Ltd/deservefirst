/**
 * Auth · application/invitation-service.ts
 * Adding a colleague to an organisation.
 *
 * The rule the brief is emphatic about is R5: no half-invite. An invitation
 * that writes a row and shows a Pending badge while no email ever leaves the
 * building is worse than no feature — the merchant believes their colleague was
 * contacted and stops chasing. So this sends through the same `Mailer` every
 * other message uses, and if the send fails the invitation is not left behind
 * looking successful.
 *
 * Two other decisions worth stating.
 *
 * The invitation IS the membership, in `pending`. `memberships` has carried
 * `status` and `invitedBy` columns since the manifest declared them and nothing
 * ever wrote either — this is the flow they were declared for. A separate
 * invitations table would have meant two sources of truth for "is this person
 * in this organisation", which is the kind of split that ends with somebody
 * revoked in one place and active in the other.
 *
 * The link is an ordinary verification token with a new purpose. An invitation
 * link is the same object as a password-reset link — a secret sent to an
 * address, single-use, expiring — and a second implementation would mean a
 * second chance to get hashing, expiry or single-use wrong.
 * Layer: application.
 */

import type { OrganizationId, UserId } from '@deservefirst/contracts';

import { invitationTemplate, mailLanguage, type Mailer } from '../../core/mail';
import {
  checkPasswordPolicy,
  generateToken,
  hashPassword,
  hashToken,
} from '../domain/credentials';
import {
  expiryFor,
  TOKEN_TTL_SECONDS,
  verificationUrl,
  type VerificationToken,
} from '../domain/verification';
import { IdentityRuleError } from '../domain/identity';

export interface InvitationMember {
  readonly membershipId: string;
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  readonly status: 'active' | 'pending' | 'revoked';
  readonly roleName: string | null;
  readonly invitedByName: string | null;
  readonly invitedAt: string;
}

export interface InvitationPorts {
  newId(): string;
  now(): Date;
  baseUrl(): string;
  brandName(): string;
  organizationName(organizationId: OrganizationId): Promise<string>;
  /** The user with this email, whether or not they are in this organisation. */
  findUserByEmail(email: string): Promise<{ id: string; name: string | null } | null>;
  createUser(email: string): Promise<{ id: string }>;
  findMembership(
    organizationId: OrganizationId,
    userId: string,
  ): Promise<{ id: string; status: string } | null>;
  createMembership(input: {
    id: string;
    organizationId: OrganizationId;
    userId: string;
    invitedBy: UserId | null;
    status: 'pending';
  }): Promise<void>;
  setMembershipStatus(membershipId: string, status: 'active' | 'revoked'): Promise<void>;
  assignRole(input: { organizationId: OrganizationId; userId: string; roleId: string }): Promise<void>;
  /** Roles this organisation can hand out. */
  assignableRoles(organizationId: OrganizationId): Promise<readonly { id: string; name: string }[]>;
  listInvitations(organizationId: OrganizationId): Promise<readonly InvitationMember[]>;
  createToken(token: VerificationToken): Promise<void>;
  findToken(tokenHash: string): Promise<VerificationToken | null>;
  markTokenUsed(id: string, at: Date): Promise<void>;
  /** The pending membership a token's user is waiting on. */
  findMembershipByUser(
    userId: string,
  ): Promise<{ id: string; organizationId: OrganizationId; status: string } | null>;
  displayName(userId: UserId): Promise<string | null>;
  /** Whether this account can already sign in. An invited one cannot. */
  hasPassword(userId: string): Promise<boolean>;
  /** Everyone holding a seat right now, with the roles they hold it under. */
  activeMembers(
    organizationId: OrganizationId,
  ): Promise<readonly { membershipId: string; userId: string; email: string; roleIds: readonly string[] }[]>;
  /** Which of these roles can administer the organisation's people. */
  rolesThatManageUsers(organizationId: OrganizationId): Promise<readonly string[]>;
  removeRoleAssignments(organizationId: OrganizationId, userId: string): Promise<void>;
  /**
   * Ends every session this person holds.
   *
   * Removal without this is removal in name only: their cookie keeps working
   * until it expires, which for somebody who was just walked out of the
   * building is precisely the window that matters.
   */
  revokeSessions(userId: string): Promise<number>;
  setPassword(userId: string, passwordHash: string): Promise<void>;
  emailOf(userId: string): Promise<string | null>;
  /** The language they chose, or null: somebody just invited has not chosen one. */
  localeOf(userId: string): Promise<string | null>;
}

/** A refusal a merchant can act on, in the shape the transport already maps. */
export class InvitationError extends Error {
  readonly status = 422;
  constructor(
    readonly field: string,
    detail: string,
    /** The catalogue key, for the refusals an invited person reads. */
    readonly reason?: string,
  ) {
    super(detail);
    this.name = 'InvitationError';
  }
}

export class InvitationService {
  constructor(
    private readonly ports: InvitationPorts,
    private readonly mailer: Mailer,
  ) {}

  async list(organizationId: OrganizationId): Promise<readonly InvitationMember[]> {
    return this.ports.listInvitations(organizationId);
  }

  async assignableRoles(organizationId: OrganizationId) {
    return this.ports.assignableRoles(organizationId);
  }

  /**
   * Invites somebody, or refuses and says why.
   *
   * The account is created here when there is none, in `pending` — that is what
   * makes the link work for somebody who has never heard of this platform. They
   * are not a member of anything until they accept.
   */
  async invite(input: {
    organizationId: OrganizationId;
    email: string;
    roleId: string;
    invitedBy: UserId | null;
  }): Promise<InvitationMember> {
    const email = input.email.trim().toLowerCase();
    if (email === '') throw new InvitationError('email', 'Enter the email address to invite.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new InvitationError('email', 'That does not look like an email address.');
    }

    const roles = await this.ports.assignableRoles(input.organizationId);
    const role = roles.find((entry) => entry.id === input.roleId);
    /**
     * Checked against the organisation's OWN roles, not just "does this id
     * exist". A role id from another organisation would otherwise be assignable
     * by anyone who could guess one.
     */
    if (!role) throw new InvitationError('roleId', 'Choose what this person will be able to do.');

    const existing = await this.ports.findUserByEmail(email);
    if (existing) {
      const membership = await this.ports.findMembership(input.organizationId, existing.id);
      if (membership && membership.status === 'active') {
        throw new InvitationError('email', 'That person is already in this organization.');
      }
      if (membership && membership.status === 'pending') {
        throw new InvitationError(
          'email',
          'That person has already been invited. Revoke the invitation first to send a new one.',
        );
      }
    }

    // Before anything is written, so nobody is left invited by an email that was never sent.
    this.mailer.assertEnabled();

    const userId = existing?.id ?? (await this.ports.createUser(email)).id;
    const membershipId = this.ports.newId();

    await this.ports.createMembership({
      id: membershipId,
      organizationId: input.organizationId,
      userId,
      invitedBy: input.invitedBy,
      status: 'pending',
    });

    /**
     * The role is assigned now rather than on acceptance, so the invitation
     * says what it is an invitation TO. Assignments without an active
     * membership grant nothing — the access check reads membership status.
     */
    await this.ports.assignRole({
      organizationId: input.organizationId,
      userId,
      roleId: role.id,
    });

    const secret = generateToken(32);
    const now = this.ports.now();
    const expiresAt = expiryFor('invitation', now);
    await this.ports.createToken({
      id: this.ports.newId(),
      userId: userId as UserId,
      purpose: 'invitation',
      tokenHash: hashToken(secret),
      status: 'pending',
      expiresAt,
      usedAt: null,
      createdAt: now,
    });

    const organizationName = await this.ports.organizationName(input.organizationId);
    const inviter = input.invitedBy ? await this.ports.displayName(input.invitedBy) : null;
    const invitedByName = inviter ?? 'A colleague';

    const template = invitationTemplate({
      // Colleagues usually share a language, which beats guessing English.
      language: mailLanguage(
        await this.ports.localeOf(userId),
        input.invitedBy ? await this.ports.localeOf(input.invitedBy) : null,
      ),
      brand: this.ports.brandName(),
      url: verificationUrl({ baseUrl: this.ports.baseUrl(), purpose: 'invitation', token: secret }),
      organizationName,
      invitedByName: inviter,
      expiresInDays: Math.round(TOKEN_TTL_SECONDS.invitation / 86400),
    });

    /**
     * A failed send un-invites.
     *
     * This is the R5 line. Leaving a Pending row behind when no email went out
     * would tell the merchant their colleague was contacted when nobody was,
     * and they would wait instead of trying another address. A mail server's
     * refusal comes later, and `emailFailed` does the same then.
     */
    try {
      await this.mailer.send({
        to: email,
        subject: template.subject,
        html: template.html,
        text: template.text,
        expiresAt,
        metadata: { kind: 'invitation', organizationId: input.organizationId, membershipId },
      });
    } catch (error) {
      await this.ports.setMembershipStatus(membershipId, 'revoked');
      console.warn(
        `WARN [Invitations] ${membershipId} was not emailed: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
      throw new InvitationError(
        'email',
        'The invitation could not be emailed, so nobody was invited. Check the address and try again.',
      );
    }

    return {
      membershipId,
      userId,
      email,
      name: existing?.name ?? null,
      status: 'pending',
      roleName: role.name,
      invitedByName,
      invitedAt: now.toISOString(),
    };
  }

  /** The mail server refused it for good, so nobody was invited. */
  async emailFailed(organizationId: OrganizationId, membershipId: string): Promise<void> {
    const invitations = await this.ports.listInvitations(organizationId);
    // Withdrawn or accepted meanwhile: that decision stands.
    if (!invitations.some((entry) => entry.membershipId === membershipId && entry.status === 'pending')) return;
    await this.ports.setMembershipStatus(membershipId, 'revoked');
  }

  /** Withdraws an invitation. The link stops working because the membership does. */
  async revoke(organizationId: OrganizationId, membershipId: string): Promise<void> {
    const invitations = await this.ports.listInvitations(organizationId);
    const found = invitations.find((entry) => entry.membershipId === membershipId);
    if (!found) throw new IdentityRuleError('membershipId', 'is not an invitation in this organization');
    if (found.status !== 'pending') {
      throw new InvitationError(
        'membershipId',
        'That person has already accepted. Removing an active colleague is not part of this install.',
      );
    }
    await this.ports.setMembershipStatus(membershipId, 'revoked');
  }

  /**
   * Takes a colleague's seat away.
   *
   * Three refusals, and each is a different way this goes wrong.
   *
   * Not yourself: a person who removes their own seat is locked out by the next
   * request, mid-action, with no way back in — and it reads as a bug, not a
   * choice they made.
   *
   * Not the last person who can manage users: an organisation whose only
   * administrator removes the other one still has an administrator; an
   * organisation that removes its LAST one has nobody who can invite anybody,
   * and no screen anywhere can undo that.
   *
   * And their sessions end. Revoking membership while leaving a live cookie is
   * removal in name only.
   */
  async removeMember(
    organizationId: OrganizationId,
    userId: string,
    actingUserId: string | null,
  ): Promise<{ email: string; seatsRemoved: number; sessionsEnded: number }> {
    const members = await this.ports.activeMembers(organizationId);

    /**
     * By PERSON, not by membership row.
     *
     * Somebody with access to three stores holds three rows; revoking one would
     * report a colleague removed while they still had two seats and a working
     * session. The Users screen already folds them into one person, and this
     * has to remove the person the screen shows.
     */
    const seats = members.filter((entry) => entry.userId === userId);
    if (seats.length === 0) {
      throw new InvitationError('userId', 'That person does not hold a seat in this organization.');
    }
    if (actingUserId && userId === actingUserId) {
      throw new InvitationError(
        'userId',
        'You cannot remove your own seat. Ask another administrator to do it.',
      );
    }

    const managing = new Set(await this.ports.rolesThatManageUsers(organizationId));
    const administrators = new Set(
      members
        .filter((entry) => entry.roleIds.some((roleId) => managing.has(roleId)))
        .map((entry) => entry.userId),
    );
    if (administrators.size <= 1 && administrators.has(userId)) {
      throw new InvitationError(
        'userId',
        'That is the only person who can manage this organization. Give somebody else that role first.',
      );
    }

    await this.ports.removeRoleAssignments(organizationId, userId);
    for (const seat of seats) await this.ports.setMembershipStatus(seat.membershipId, 'revoked');
    const sessionsEnded = await this.ports.revokeSessions(userId);

    return { email: seats[0]!.email, seatsRemoved: seats.length, sessionsEnded };
  }

  /**
   * What the link is, without spending it.
   *
   * The landing page used to accept on sight, mirroring email confirmation.
   * That stopped being right the moment accepting could also set a password:
   * consuming the token to render a form means a person who closes the tab —
   * or whose mail client prefetched the link — comes back to "already used"
   * holding an account they cannot sign into. So the page asks first, and
   * nothing is spent until they answer.
   */
  async preview(token: string): Promise<{
    organizationName: string;
    invitedByName: string | null;
    email: string | null;
    needsPassword: boolean;
  }> {
    const found = await this.tokenFor(token);
    const membership = await this.ports.findMembershipByUser(found.userId);
    if (!membership || membership.status !== 'pending') {
      throw new InvitationError('token', 'That invitation is no longer open.', 'invitation.error.closed');
    }

    return {
      organizationName: await this.ports.organizationName(membership.organizationId),
      invitedByName: null,
      email: await this.ports.emailOf(found.userId),
      // An invited account has no password yet. Somebody who already had one —
      // a colleague joining a second organisation — is not asked to pick again.
      needsPassword: !(await this.ports.hasPassword(found.userId)),
    };
  }

  /** Reads and validates a token without marking it used. */
  private async tokenFor(token: string) {
    const found = await this.ports.findToken(hashToken(token));
    if (!found || found.purpose !== 'invitation') {
      throw new InvitationError('token', 'That invitation link is not valid.', 'invitation.error.invalid');
    }
    if (found.status !== 'pending') {
      throw new InvitationError('token', 'That invitation has already been used.', 'invitation.error.used');
    }
    if (found.expiresAt.getTime() <= this.ports.now().getTime()) {
      throw new InvitationError('token', 'That invitation has expired. Ask for a new one.', 'invitation.error.expired');
    }
    return found;
  }

  /**
   * Turns a link into membership, and into an account that can sign in.
   *
   * The token is burned first. A double-click on the button in a mail client
   * must not produce two acceptances, and burning after the write is the window
   * where it would.
   */
  async accept(token: string, password?: string): Promise<{ organizationName: string }> {
    const found = await this.tokenFor(token);

    /**
     * The password is checked BEFORE the token is spent.
     *
     * Burning it first and then refusing a weak password would leave somebody
     * with a dead link and no account — the one outcome an invitation must
     * never produce.
     */
    const needsPassword = !(await this.ports.hasPassword(found.userId));
    if (needsPassword) {
      if (!password) {
        throw new InvitationError('password', 'Choose a password so you can sign in.', 'invitation.error.password');
      }
      const email = (await this.ports.emailOf(found.userId)) ?? '';
      const policy = checkPasswordPolicy(password, { email });
      if (!policy.ok) throw new InvitationError('password', policy.problems.join('; '));
    }

    await this.ports.markTokenUsed(found.id, this.ports.now());

    if (needsPassword && password) {
      await this.ports.setPassword(found.userId, await hashPassword(password));
    }

    const membership = await this.ports.findMembershipByUser(found.userId);
    if (!membership) throw new InvitationError('token', 'That invitation is no longer open.', 'invitation.error.closed');
    if (membership.status !== 'pending') {
      throw new InvitationError('token', 'That invitation was withdrawn.', 'invitation.error.withdrawn');
    }

    await this.ports.setMembershipStatus(membership.id, 'active');
    return { organizationName: await this.ports.organizationName(membership.organizationId) };
  }
}
