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
 * One invitation may open several stores: one pending membership for each, all
 * naming the link that opens them. The link opens those seats and no others,
 * whatever else the same person has been invited to meanwhile.
 *
 * The link is an ordinary verification token with a new purpose. An invitation
 * link is the same object as a password-reset link — a secret sent to an
 * address, single-use, expiring — and a second implementation would mean a
 * second chance to get hashing, expiry or single-use wrong.
 * Layer: application.
 */

import type { OrganizationId, UserId } from '@deservefirst/contracts';
import { PASSWORD_LIMITS, isValidEmail } from '@deservefirst/contracts';

import { invitationTemplate, mailLanguage, type Mailer } from '../../core/mail';
import {
  AuthRuleError,
  cleanPersonName,
  decideAccess,
  managesOrganization,
  managesStore,
  nearestAdminLocale,
  type AccessChoice,
  type StaffSeat,
} from '../domain';
import { refuseWait } from '../domain/mail-limit';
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
import type { InvitationMember, OpenInvitation, StaffStorage } from './staff-ports';

export interface InvitationPorts extends StaffStorage {
  newId(): string;
  now(): Date;
  baseUrl(): string;
  brandName(): string;
  /** Counts one invitation to this address: 0 when it may be sent, else the seconds to wait. */
  mailWait(email: string): Promise<number>;
  organizationName(organizationId: OrganizationId): Promise<string>;
  findToken(tokenHash: string): Promise<VerificationToken | null>;
  displayName(userId: UserId): Promise<string | null>;
  /** Whether this account can already sign in. An invited one cannot. */
  hasPassword(userId: string): Promise<boolean>;
  emailOf(userId: string): Promise<string | null>;
  /** The language they chose, or null: somebody just invited has not chosen one. */
  localeOf(userId: string): Promise<string | null>;
  isOrganizationOnly(permission: string): boolean;
}

/** A refusal a merchant can act on, in the shape the transport already maps. */
export class InvitationError extends AuthRuleError {
  constructor(...refusal: ConstructorParameters<typeof AuthRuleError>) {
    super(...refusal);
    this.name = 'InvitationError';
  }
}

const refuse = {
  invalid: () =>
    new InvitationError('token', 'That invitation link is not valid.', 'invitation.error.invalid'),
  used: () =>
    new InvitationError('token', 'That invitation has already been used.', 'invitation.error.used'),
  expired: () =>
    new InvitationError(
      'token',
      'That invitation has expired. Ask for a new one.',
      'invitation.error.expired',
    ),
  withdrawn: () =>
    new InvitationError('token', 'That invitation was withdrawn.', 'invitation.error.withdrawn'),
};

const notWaiting = () =>
  new InvitationError(
    'membershipId',
    'That invitation is no longer waiting for an answer.',
    'staff.error.notWaiting',
  );

/** Whoever runs every store it opens may withdraw it or send it again. */
const answersFor = (actor: StaffSeat | undefined, invitation: InvitationMember): boolean =>
  actor !== undefined &&
  (managesOrganization(actor) ||
    (invitation.storeIds.length > 0 &&
      invitation.storeIds.every((id) => managesStore(actor, id))));

export class InvitationService {
  constructor(
    private readonly ports: InvitationPorts,
    private readonly mailer: Mailer,
  ) {}

  /**
   * Invites somebody into the chosen stores with one role, or refuses and says why.
   *
   * The account is created here when there is none, in `invited`: that is what
   * makes the link work for somebody who has never heard of this platform. They
   * are not a member of anything until they accept, and the role written beside
   * the pending seats grants nothing until then.
   */
  async invite(input: {
    organizationId: OrganizationId;
    invitedBy: UserId;
    email: string;
    choice: AccessChoice;
  }): Promise<InvitationMember> {
    const email = input.email.trim().toLowerCase();
    if (!isValidEmail(email)) {
      throw new InvitationError(
        'email',
        'Enter the email address to invite.',
        'staff.error.email',
      );
    }

    // Said for what it is, before anything is written: no address would do.
    this.mailer.assertEnabled();

    const secret = generateToken(32);
    const now = this.ports.now();
    const expiresAt = expiryFor('invitation', now);
    const linkId = this.ports.newId();

    const invited = await this.ports.exclusively(input.organizationId, async (records) => {
      const seats = await records.seats();
      const decided = decideAccess({
        actor: seats.find((seat) => seat.userId === input.invitedBy),
        stores: await records.stores(),
        roles: await records.roles(),
        choice: input.choice,
        isOrganizationOnly: (key) => this.ports.isOrganizationOnly(key),
      });

      const account = await records.accountFor(email);
      if (account && seats.some((seat) => seat.userId === account.id)) {
        throw new InvitationError(
          'email',
          'That person already works here. Change their access in the list instead.',
          'staff.error.alreadyHere',
        );
      }
      if (account && (await records.isInvited(account.id))) {
        throw new InvitationError(
          'email',
          'That person has already been invited. Withdraw the invitation first to send a new one.',
          'staff.error.alreadyInvited',
        );
      }
      // Last, so a refusal above costs nothing, and before anything is written.
      refuseWait(await this.ports.mailWait(email));

      const userId = account?.id ?? (await records.createAccount(email)).id;
      const roleId = await records.storedRoleId(decided.role);
      await records.replaceUndelivered(userId);
      // Whatever an earlier stay left behind must not add to this one.
      await records.clearRoles(userId, 'everywhere');
      for (const storeId of decided.wholeOrganization ? [null] : decided.storeIds) {
        await records.addRole(userId, roleId, storeId);
      }
      const [membershipId] = await records.addSeats(userId, decided.storeIds, {
        status: 'pending',
        invitedBy: input.invitedBy,
        invitationId: linkId,
      });
      await records.saveLink({
        id: linkId,
        userId,
        tokenHash: hashToken(secret),
        expiresAt,
      });
      return { ...decided, roleId, membershipId: membershipId!, userId, name: account?.name ?? null };
    });

    /**
     * A failed send un-invites.
     *
     * This is the R5 line. Leaving a Pending row behind when no email went out
     * would tell the merchant their colleague was contacted when nobody was,
     * and they would wait instead of trying another address. A mail server's
     * refusal comes later, and `emailFailed` does the same then.
     */
    const inviter = await this.ports.displayName(input.invitedBy);
    try {
      const template = invitationTemplate({
        // Colleagues usually share a language, which beats guessing English.
        language: mailLanguage(
          await this.ports.localeOf(invited.userId),
          await this.ports.localeOf(input.invitedBy),
        ),
        brand: this.ports.brandName(),
        url: verificationUrl({ baseUrl: this.ports.baseUrl(), purpose: 'invitation', token: secret }),
        organizationName: await this.ports.organizationName(input.organizationId),
        invitedByName: inviter,
        expiresInDays: Math.round(TOKEN_TTL_SECONDS.invitation / 86400),
      });
      await this.mailer.send({
        to: email,
        subject: template.subject,
        html: template.html,
        text: template.text,
        expiresAt,
        metadata: {
          kind: 'invitation',
          organizationId: input.organizationId,
          membershipId: invited.membershipId,
        },
      });
    } catch (error) {
      console.warn(
        `WARN [Invitations] ${invited.membershipId} was not emailed: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
      await this.ports.exclusively(input.organizationId, (records) =>
        records.closeInvitation(invited.membershipId, 'undelivered'),
      );
      throw new InvitationError(
        'email',
        'The invitation could not be emailed, so nobody was invited. Check the address and try again.',
        'staff.error.notSent',
      );
    }

    return {
      membershipId: invited.membershipId,
      userId: invited.userId,
      email,
      name: invited.name,
      status: 'pending',
      roleId: invited.roleId,
      roleName: invited.role.name,
      rolePreset: invited.role.preset,
      roleSystem: invited.role.system,
      storeIds: invited.storeIds,
      wholeOrganization: invited.wholeOrganization,
      invitedByName: inviter,
      invitedAt: now.toISOString(),
    };
  }

  /** The mail server refused it for good, so nobody was reached. Listed as that, to be corrected. */
  async emailFailed(organizationId: OrganizationId, membershipId: string): Promise<void> {
    await this.ports.exclusively(organizationId, async (records) => {
      const waiting = (await records.invitations()).some(
        (entry) => entry.membershipId === membershipId && entry.status === 'pending',
      );
      // Withdrawn or accepted meanwhile: that decision stands.
      if (waiting) await records.closeInvitation(membershipId, 'undelivered');
    });
  }

  /**
   * Sends an invitation that never arrived again, to the address as corrected.
   *
   * The access is the one chosen the first time and is decided afresh, so it
   * cannot give more than the person sending it now may give.
   */
  async resend(input: {
    organizationId: OrganizationId;
    invitedBy: UserId;
    membershipId: string;
    email: string;
  }): Promise<InvitationMember> {
    const records = this.ports.records(input.organizationId);
    const failed = (await records.invitations()).find(
      (entry) => entry.membershipId === input.membershipId,
    );
    const actor = (await records.seats()).find((seat) => seat.userId === input.invitedBy);
    if (!failed || !failed.roleId || failed.status !== 'undelivered' || !answersFor(actor, failed)) {
      throw notWaiting();
    }
    const sent = await this.invite({
      organizationId: input.organizationId,
      invitedBy: input.invitedBy,
      email: input.email,
      choice: {
        roleId: failed.roleId,
        storeIds: failed.wholeOrganization ? [] : failed.storeIds,
        wholeOrganization: failed.wholeOrganization,
      },
    });
    if (sent.userId !== failed.userId) {
      await this.ports.exclusively(input.organizationId, async (fresh) => {
        await fresh.replaceUndelivered(failed.userId);
        await fresh.clearRoles(failed.userId, 'everywhere');
      });
    }
    return sent;
  }

  /** Withdraws an invitation: its seats, the role beside them, and the link. */
  async revoke(input: {
    organizationId: OrganizationId;
    actorId: string;
    membershipId: string;
  }): Promise<void> {
    await this.ports.exclusively(input.organizationId, async (records) => {
      const actor = (await records.seats()).find((seat) => seat.userId === input.actorId);
      const found = (await records.invitations()).find(
        (entry) => entry.membershipId === input.membershipId,
      );
      if (!found || found.status === 'revoked' || !answersFor(actor, found)) throw notWaiting();
      await records.closeInvitation(input.membershipId);
    });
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
    email: string | null;
    needsPassword: boolean;
    storeNames: readonly string[];
    role: OpenInvitation['role'];
    wholeOrganization: boolean;
  }> {
    const { link, invitation } = await this.open(token);
    return {
      organizationName: await this.ports.organizationName(invitation.organizationId),
      email: await this.ports.emailOf(link.userId),
      // An invited account has no password yet. Somebody who already had one —
      // a colleague joining a second organisation — is not asked to pick again.
      needsPassword: !(await this.ports.hasPassword(link.userId)),
      storeNames: invitation.storeNames,
      role: invitation.role,
      wholeOrganization: invitation.wholeOrganization,
    };
  }

  /** Reads and validates a link, and what it opens, without spending it. */
  private async open(
    token: string,
  ): Promise<{ link: VerificationToken; invitation: OpenInvitation }> {
    const link = await this.ports.findToken(hashToken(token));
    if (!link || link.purpose !== 'invitation') throw refuse.invalid();
    if (link.status === 'revoked') throw refuse.withdrawn();
    if (link.status !== 'pending') throw refuse.used();
    if (link.expiresAt.getTime() <= this.ports.now().getTime()) throw refuse.expired();
    const invitation = await this.ports.invitationOf(link);
    if (!invitation || invitation.status !== 'pending') throw refuse.withdrawn();
    return { link, invitation };
  }

  /**
   * Turns a link into the seats it was sent for, and into an account that can
   * sign in.
   *
   * Everything a person can correct is checked BEFORE the link is spent: burning
   * it and then refusing a weak password would leave a dead link and no account.
   * Spending it, opening the seats and setting the password are then one write.
   */
  async accept(input: {
    token: string;
    password?: string;
    firstName?: string;
    lastName?: string;
    /** The language the page was read in, for an account that has none yet. */
    locale?: string | null;
  }): Promise<{ organizationName: string }> {
    const { link, invitation } = await this.open(input.token);

    let account = null;
    if (!(await this.ports.hasPassword(link.userId))) {
      const password = input.password;
      if (!password) {
        throw new InvitationError(
          'password',
          'Choose a password so you can sign in.',
          'invitation.error.password',
        );
      }
      const email = (await this.ports.emailOf(link.userId)) ?? '';
      const policy = checkPasswordPolicy(password, { email });
      if (!policy.ok) {
        throw new InvitationError(
          'password',
          policy.problems.join('; '),
          `password.error.${policy.problem}`,
          PASSWORD_LIMITS,
        );
      }
      account = {
        passwordHash: await hashPassword(password),
        firstName: cleanPersonName('firstName', input.firstName),
        lastName: cleanPersonName('lastName', input.lastName),
        locale: nearestAdminLocale(input.locale),
      };
    }

    await this.ports.exclusively(invitation.organizationId, async (records) => {
      // A double click sends two of these; only one changes the row.
      if (!(await records.spendLink(link.id, this.ports.now()))) throw refuse.used();
      if ((await records.openSeats(link)) === 0) throw refuse.withdrawn();
      if (account) await records.completeAccount(link.userId, account);
    });
    return { organizationName: await this.ports.organizationName(invitation.organizationId) };
  }
}
