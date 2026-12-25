/**
 * Auth · application/staff-ports.ts
 * What inviting, changing and removing staff need from storage.
 *
 * One organisation at a time, and every change inside `exclusively`.
 * Layer: application (ports).
 */

import type { OrganizationId } from '@deservefirst/contracts';

import type { AddressChoice, HeldRole, StaffRole, StaffSeat, StaffStore } from '../domain';

export interface InvitationMember {
  readonly membershipId: string;
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  /** `undelivered`: the mail server refused the address, so nobody was reached. */
  readonly status: 'pending' | 'undelivered' | 'revoked';
  readonly roleId: string | null;
  readonly roleName: string | null;
  readonly rolePreset: string | null;
  readonly roleSystem: boolean;
  readonly storeIds: readonly string[];
  readonly wholeOrganization: boolean;
  readonly invitedByName: string | null;
  readonly invitedAt: string;
}

/** An invitation as the person who holds its link may see it. */
export interface OpenInvitation {
  readonly organizationId: OrganizationId;
  readonly status: string;
  readonly storeNames: readonly string[];
  readonly role: { readonly name: string; readonly preset: string | null; readonly system: boolean } | null;
  readonly wholeOrganization: boolean;
}

/** What somebody chose on the page a mailed link opened. */
export interface NewCredentials {
  readonly passwordHash: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly locale: string | null;
}

/** The account that is the mailbox owner's once their link was followed. */
export interface ProvenAccount {
  readonly userId: string;
  /** A new account took the address: see `domain/address-proof.ts`. */
  readonly replaced: boolean;
  /** The same account went on, by its owner's choice. */
  readonly kept: boolean;
  /** Others had access to what was kept, and wait for the owner to look at them. */
  readonly toReview: boolean;
}

/** A partner somebody let into a store of this organisation, still let in. */
export interface PartnerLetIn {
  readonly linkId: string;
  readonly partnerId: string;
  readonly partnerName: string;
  readonly storeId: string;
  readonly storeName: string;
  readonly confirmedBy: string;
  /** Whoever let it in also works for it, or was invited to. */
  readonly worksThere: boolean;
}

export interface StaffRecords {
  stores(): Promise<readonly StaffStore[]>;
  seats(): Promise<readonly StaffSeat[]>;
  roles(): Promise<readonly StaffRole[]>;
  rolesOf(userId?: string): Promise<readonly (HeldRole & { userId: string })[]>;
  storedRoleId(role: StaffRole): Promise<string>;

  clearRoles(userId: string, where: 'everywhere' | 'organization' | readonly string[]): Promise<void>;
  addRole(userId: string, roleId: string, storeId: string | null): Promise<void>;
  addSeats(
    userId: string,
    storeIds: readonly string[],
    seat: { status: 'active' | 'pending'; invitedBy: string | null; invitationId: string | null },
  ): Promise<readonly string[]>;
  endSeats(userId: string, which: 'everywhere' | 'storeless' | readonly string[]): Promise<void>;

  partnersLetIn(confirmedBy?: string): Promise<readonly PartnerLetIn[]>;
  endPartners(linkIds: readonly string[]): Promise<void>;

  accountFor(email: string): Promise<{ id: string; name: string | null } | null>;
  createAccount(email: string): Promise<{ id: string }>;
  isInvited(userId: string): Promise<boolean>;
  invitations(): Promise<readonly InvitationMember[]>;
  closeInvitation(membershipId: string, as?: 'revoked' | 'undelivered'): Promise<void>;
  replaceUndelivered(userId: string): Promise<void>;
  saveLink(link: { id: string; userId: string; tokenHash: string; expiresAt: Date }): Promise<void>;
  spendLink(id: string, at: Date): Promise<boolean>;
  openSeats(link: { id: string; userId: string }): Promise<number>;
  /** Null when the account is gone: another link to the same address came first. */
  settleAccount(
    userId: string,
    given: NewCredentials | null,
    at: Date,
    choice: AddressChoice | null,
  ): Promise<ProvenAccount | null>;
}

export interface StaffStorage {
  records(organizationId: OrganizationId): StaffRecords;
  /** Asks again, with the rows held, whether the caller of this request is still let in. */
  exclusively<T>(
    organizationId: OrganizationId,
    body: (records: StaffRecords) => Promise<T>,
  ): Promise<T>;
  /** For whoever holds the mailed link, which `body` spends. */
  byLink<T>(
    link: { organizationId: OrganizationId; userId: string },
    body: (records: StaffRecords) => Promise<T>,
  ): Promise<T>;
  /** The platform taking back what did not come about. Gives nobody anything. */
  takingBack<T>(
    organizationId: OrganizationId,
    body: (records: StaffRecords) => Promise<T>,
  ): Promise<T>;
  invitationOf(token: { id: string; userId: string }): Promise<OpenInvitation | null>;
}
