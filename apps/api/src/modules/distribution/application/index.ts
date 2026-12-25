/**
 * Distribution · application/index.ts
 * Sending a lead, reading an organization's own, and an operator's answer.
 * Layer: application.
 */

import {
  cleanPartnerLead, isPartnerLeadKind, partnerLeadProblem, type PartnerLeadStatus,
} from '@deservefirst/contracts';

import type { KeysetPage, KeysetRequest } from '../../../core/list-engine/keyset-page';
import { answerOf, LEADS_WAITING_MAX, PartnerLeadError, type PartnerLead } from '../domain';

/** A store the partner opened, and whether it is still with them. */
export interface PartnerReferral {
  readonly id: string;
  /** Null once the store is gone. */
  readonly storeName: string | null;
  readonly storeHandle: string | null;
  readonly storeStatus: string | null;
  readonly referredAt: Date;
  readonly transferredAt: Date | null;
}

export interface PartnerLeadRecords {
  /** False when the same person waits for an answer already. `room` is refused inside the same lock. */
  insert(lead: PartnerLead, room: (waiting: number) => void): Promise<boolean>;
  list(organizationId: string, page: KeysetRequest): Promise<KeysetPage<PartnerLead>>;
  counts(organizationId: string, since: Date): Promise<{ readonly total: number; readonly since: number }>;
  forOperator(
    page: KeysetRequest & { readonly text: string; readonly status: PartnerLeadStatus | null },
  ): Promise<KeysetPage<PartnerLead & { readonly partnerName: string | null }>>;
  /** False when it is not waiting any more. */
  decide(id: string, decision: { status: PartnerLeadStatus; answer: string | null; by: string; at: Date }): Promise<boolean>;
  exists(id: string): Promise<boolean>;
}

export interface PartnerLeadPorts {
  newId(): string;
  now(): Date;
  readonly leads: PartnerLeadRecords;
  referrals(partnerId: string, page: KeysetRequest): Promise<KeysetPage<PartnerReferral>>;
  /** The referrals whose store is open, and those of them opened since. */
  referralCounts(partnerId: string, since: Date): Promise<{ readonly active: number; readonly since: number }>;
  /** Runs a read that belongs to no store and no organization. */
  across<T>(work: () => Promise<T>): Promise<T>;
}

export class PartnerLeadService {
  constructor(private readonly ports: PartnerLeadPorts) {}

  async submit(input: {
    readonly organizationId: string;
    readonly userId: string;
    readonly kind: unknown;
    readonly answers: Readonly<Record<string, unknown>>;
  }): Promise<PartnerLead> {
    const kind = String(input.kind ?? '');
    if (!isPartnerLeadKind(kind)) {
      throw new PartnerLeadError('There is no such kind of lead.', 'partner.lead.error.kind', {}, 'kind');
    }
    const answers = cleanPartnerLead(kind, input.answers);
    const problem = partnerLeadProblem(kind, answers);
    if (problem) throw new PartnerLeadError(problem.detail, problem.reason, problem.params, problem.field);

    const lead: PartnerLead = {
      ...answers,
      id: this.ports.newId(),
      organizationId: input.organizationId,
      kind,
      status: 'submitted',
      submittedBy: input.userId,
      answer: null,
      createdAt: this.ports.now(),
      decidedAt: null,
    };
    const added = await this.ports.leads.insert(lead, (waiting) => {
      if (waiting >= LEADS_WAITING_MAX) {
        throw new PartnerLeadError('Too many leads wait for an answer.', 'partner.lead.error.tooMany', { max: LEADS_WAITING_MAX }, undefined, 409);
      }
    });
    if (!added) {
      throw new PartnerLeadError('This person is in a lead that waits for an answer.', 'partner.lead.error.already', {}, 'email', 409);
    }
    return lead;
  }

  list(organizationId: string, page: KeysetRequest) {
    return this.ports.leads.list(organizationId, page);
  }

  referrals(organizationId: string, page: KeysetRequest) {
    return this.ports.referrals(organizationId, page);
  }

  /** The two figures of the partner's home, each with its share of this year. */
  async figures(organizationId: string) {
    const year = new Date(Date.UTC(this.ports.now().getUTCFullYear(), 0, 1));
    const [leads, referrals] = await Promise.all([
      this.ports.leads.counts(organizationId, year),
      this.ports.referralCounts(organizationId, year),
    ]);
    return {
      leads: { total: leads.total, thisYear: leads.since },
      referrals: { active: referrals.active, thisYear: referrals.since },
    };
  }

  // --- the operator's side ---------------------------------------------------

  forOperator(page: KeysetRequest & { readonly text: string; readonly status: PartnerLeadStatus | null }) {
    return this.ports.across(() => this.ports.leads.forOperator(page));
  }

  async decide(input: { readonly id: string; readonly accept: unknown; readonly answer: unknown; readonly actorId: string }) {
    // Said outright: an absent answer must not read as a no.
    if (typeof input.accept !== 'boolean') {
      throw new PartnerLeadError('Say whether the lead is accepted.', 'platform.leads.error.decision', {}, 'accept');
    }
    const status = input.accept ? 'accepted' as const : 'declined' as const;
    const answer = answerOf(input.accept, input.answer);
    return this.ports.across(async () => {
      if (!(await this.ports.leads.decide(input.id, { status, answer, by: input.actorId, at: this.ports.now() }))) {
        if (!(await this.ports.leads.exists(input.id))) throw noSuchLead();
        throw new PartnerLeadError('This lead has been answered.', 'platform.leads.error.answered', {}, undefined, 409);
      }
      return { id: input.id, status };
    });
  }
}

const noSuchLead = () =>
  new PartnerLeadError('There is no such lead.', 'partner.lead.error.gone', {}, undefined, 404);
