/**
 * Distribution · domain/index.ts
 * A lead: sent once by a partner, answered once by an operator.
 *
 * A decided lead is final. Reopening it would let a "no" become a "yes" with
 * nothing on the row to say that it had been answered before.
 * Layer: domain (pure).
 */

import { PARTNER_LEAD_ANSWER_MAX, type PartnerLeadAnswers, type PartnerLeadKind, type PartnerLeadStatus } from '@deservefirst/contracts';

/** How many may wait for an answer at once, so that one organization cannot bury everybody else's. */
export const LEADS_WAITING_MAX = 200;

export interface PartnerLead extends PartnerLeadAnswers {
  readonly id: string;
  readonly organizationId: string;
  readonly kind: PartnerLeadKind;
  readonly status: PartnerLeadStatus;
  readonly submittedBy: string;
  readonly answer: string | null;
  readonly createdAt: Date;
  readonly decidedAt: Date | null;
}

export class PartnerLeadError extends Error {
  constructor(
    detail: string,
    /** The catalogue key of the sentence a person reads. */
    readonly reason: string,
    readonly params: Readonly<Record<string, string | number>> = {},
    readonly pointer?: string,
    readonly status: number = 422,
    readonly code: string = status === 404 ? 'not_found' : status === 409 ? 'conflict' : 'validation_failed',
  ) {
    super(detail);
    this.name = 'PartnerLeadError';
  }
}

/** What goes back to the partner. A no needs one: they have to act on it. */
export function answerOf(accept: boolean, raw: unknown): string | null {
  const answer = typeof raw === 'string' ? raw.trim() : '';
  if (answer === '' && !accept) {
    throw new PartnerLeadError('A declined lead needs a reason.', 'platform.leads.error.reason', {}, 'answer');
  }
  if (answer.length > PARTNER_LEAD_ANSWER_MAX) {
    throw new PartnerLeadError('The answer is too long.', 'partner.error.tooLong', { max: PARTNER_LEAD_ANSWER_MAX }, 'answer');
  }
  return answer || null;
}
