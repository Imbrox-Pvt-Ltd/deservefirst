/**
 * Ads · domain/index.ts
 * A campaign request and the moves it may make.
 *
 * The state machine is the whole feature. Without it this is a form that writes
 * a row and a badge that never changes — which is the shape Batch 13 refused to
 * ship, correctly, as a dashboard of invented numbers. With it there are two
 * actors who can each do exactly one thing to a request, and every screen can
 * be read as "whose turn is it".
 *
 * `draft → submitted` is the partner's. `submitted → accepted | declined` is
 * the operator's. `withdrawn` is the partner taking it back, and only while
 * nobody has answered — pulling a request out from under a decision already
 * made would leave the operator's answer describing something that no longer
 * exists.
 *
 * A decided request is final. Reopening it would mean an operator's "no" could
 * become "yes" without a second decision, and nobody could tell from the row
 * which one they were looking at.
 * Layer: domain (pure).
 */

export type CampaignStatus = 'draft' | 'submitted' | 'accepted' | 'declined' | 'withdrawn';

export type Placement = 'app-directory' | 'app-detail-related' | 'partner-newsletter';

export const PLACEMENTS: readonly Placement[] = [
  'app-directory',
  'app-detail-related',
  'partner-newsletter',
];

export interface AdCampaign {
  readonly id: string;
  readonly organizationId: string;
  readonly name: string;
  readonly appId: string;
  readonly placement: Placement;
  readonly status: CampaignStatus;
  readonly startsOn: Date | null;
  readonly endsOn: Date | null;
  readonly note: string | null;
  readonly decisionReason: string | null;
  readonly decidedAt: Date | null;
  readonly version: number;
}

export class AdRuleError extends Error {
  readonly status = 422;
  constructor(
    readonly field: string,
    detail: string,
  ) {
    super(detail);
    this.name = 'AdRuleError';
  }
}

/** Who may move a request where. Anything absent is refused. */
const MOVES: Readonly<Record<CampaignStatus, readonly CampaignStatus[]>> = {
  draft: ['submitted', 'withdrawn'],
  submitted: ['accepted', 'declined', 'withdrawn'],
  accepted: [],
  declined: [],
  withdrawn: [],
};

export function assertCanMove(from: CampaignStatus, to: CampaignStatus): void {
  if (from === to) {
    throw new AdRuleError('status', `That request is already ${from}.`);
  }
  if (!MOVES[from].includes(to)) {
    /**
     * The message names the current state rather than the attempted one. The
     * person reading it knows what they clicked; what they do not know is why
     * the platform disagrees.
     */
    throw new AdRuleError(
      'status',
      from === 'accepted' || from === 'declined'
        ? `That request has already been ${from} — decisions are final, so ask for a new placement instead.`
        : `A ${from} request cannot be ${to}.`,
    );
  }
}

export function isPlacement(value: string): value is Placement {
  return (PLACEMENTS as readonly string[]).includes(value);
}

export function assertCampaignValid(campaign: {
  name: string;
  appId: string;
  placement: string;
  startsOn: Date | null;
  endsOn: Date | null;
}): void {
  if (campaign.name.trim() === '') {
    throw new AdRuleError('name', 'Give the campaign a name you will recognise in a list.');
  }
  if (campaign.name.trim().length > 255) {
    throw new AdRuleError('name', 'That name is too long for the field it is stored in.');
  }
  if (campaign.appId.trim() === '') {
    throw new AdRuleError('appId', 'Choose which of your apps this promotes.');
  }
  if (!isPlacement(campaign.placement)) {
    throw new AdRuleError('placement', 'That is not a placement this platform offers.');
  }

  /**
   * Dates are optional together, and ordered when both are given.
   *
   * A window that ends before it starts is a typo the platform can catch, and
   * one nobody would catch later — there is no delivery to notice it going
   * wrong.
   */
  if (campaign.startsOn && campaign.endsOn && campaign.endsOn <= campaign.startsOn) {
    throw new AdRuleError('endsOn', 'The end date has to be after the start date.');
  }
}

/**
 * Whether this request is waiting on somebody.
 *
 * Used by the screens to say whose turn it is rather than showing a status
 * word and leaving the reader to work it out.
 */
export function awaiting(status: CampaignStatus): 'you' | 'the platform' | null {
  if (status === 'draft') return 'you';
  if (status === 'submitted') return 'the platform';
  return null;
}
