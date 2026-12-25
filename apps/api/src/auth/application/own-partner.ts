/**
 * Auth · application/own-partner.ts
 * Nobody with a seat at a partner, or invited to one, opens a store to it: not
 * by approving it, and not by letting it back in. Otherwise somebody could keep
 * a way in for themselves, past the day they are removed. Ending it stays open
 * to them.
 * Layer: application.
 */

import type { UserId } from '@deservefirst/contracts';

import type { Query } from '../../core/query';

/** The transaction it is decided in. */
type Within = { readonly tx: Query };

export interface PartnerSeats {
  /** Of these partners, the ones this person has a seat at, or was invited to. */
  seatsAmong(userId: UserId, partnerIds: readonly string[], within?: Within): Promise<ReadonlySet<string>>;
}

export class PartnerAccessError extends Error {
  readonly status = 403;
  constructor(
    detail: string,
    /** The catalogue key a screen says it with. */
    readonly reason?: string,
  ) {
    super(detail);
    this.name = 'PartnerAccessError';
  }
}

export async function assertNotTheirOwn(
  seats: PartnerSeats,
  userId: UserId,
  partnerIds: readonly string[],
  within?: Within,
): Promise<void> {
  if ((await seats.seatsAmong(userId, partnerIds, within)).size > 0) {
    throw new PartnerAccessError(
      'You work for this partner, so somebody else has to decide about its access.', 'partner.error.yourOwnPartner',
    );
  }
}
