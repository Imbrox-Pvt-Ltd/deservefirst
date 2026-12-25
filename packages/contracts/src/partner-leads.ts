/**
 * Contracts · partner-leads.ts
 * A merchant a partner puts forward: who to talk to, their business, and what
 * they want.
 *
 * The form and the API check the same rules here. The person in a lead is not
 * the one who fills it in, so a refusal never repeats what was typed.
 * Layer: contracts (pure).
 */

import { isValidEmail } from './email';
import { withoutInvisible } from './handles';
import { COUNTRY_CODES, isPhoneNumber, regionsOf } from './partner-profile';
import { EMAIL_MAX } from './text-limits';
import { PARTNER_LEAD_KINDS, type PartnerLeadKind } from './urls';

/** A lead is sent once and answered once. */
export const PARTNER_LEAD_STATUSES = ['submitted', 'accepted', 'declined'] as const;
export type PartnerLeadStatus = (typeof PARTNER_LEAD_STATUSES)[number];

/**
 * The one question each kind asks about the opportunity, by its answers.
 * `plus` asks what they sell in a year, as `b2b` does for wholesale alone.
 */
export const PARTNER_LEAD_OPPORTUNITIES: Readonly<Record<PartnerLeadKind, readonly string[]>> = {
  plus: ['under-1m', '1m-5m', '5m-20m', 'over-20m', 'unknown'],
  pos: ['first-system', 'replace-system', 'more-locations', 'unknown'],
  b2b: ['none', 'under-1m', '1m-5m', '5m-20m', 'over-20m', 'unknown'],
};

export interface PartnerLeadAnswers {
  /** `yes` or `no`, asked only where it changes who takes the lead. */
  readonly onPlatform: string | null;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly businessName: string | null;
  readonly website: string | null;
  readonly countryCode: string | null;
  /** Its code where the country's regions are known, otherwise as it was written. */
  readonly region: string | null;
  readonly opportunity: string | null;
  readonly note: string | null;
}

export type PartnerLeadField = keyof PartnerLeadAnswers;

/** Characters in each field. None is longer than its column. */
export const PARTNER_LEAD_MAX: Readonly<Record<PartnerLeadField, number>> = {
  onPlatform: 3, firstName: 100, lastName: 100, email: EMAIL_MAX, phone: 40, businessName: 200,
  website: 255, countryCode: 2, region: 100, opportunity: 40, note: 2000,
};

/** What an operator writes back. */
export const PARTNER_LEAD_ANSWER_MAX = 1000;

export const PARTNER_LEAD_FIELDS = Object.keys(PARTNER_LEAD_MAX) as readonly PartnerLeadField[];

export const isPartnerLeadKind = (kind: string): kind is PartnerLeadKind =>
  (PARTNER_LEAD_KINDS as readonly string[]).includes(kind);

/** A shop with a till may have no site, so its address is asked for by name and has to be there. */
export function requiredLeadFields(kind: PartnerLeadKind): readonly PartnerLeadField[] {
  return [
    ...(kind === 'plus' ? (['onPlatform'] as const) : []),
    'firstName', 'lastName', 'email', 'businessName',
    ...(kind === 'pos' ? (['website'] as const) : []),
    'countryCode', 'opportunity',
  ];
}

/** An address on the web as people write one, with `https://` put in front when it has none. */
export function webAddress(value: string): string | null {
  const written = /^[a-z][a-z0-9+.-]*:/i.test(value) && !/^[^/]+:\d/.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(written);
    const plain = /^https?:$/.test(url.protocol) && url.hostname.includes('.') && !url.username && !url.password;
    return plain ? url.href : null;
  } catch {
    return null;
  }
}

/** Every field of a lead, trimmed, without what nobody sees; an empty one is null. */
export function cleanPartnerLead(kind: PartnerLeadKind, sent: Readonly<Record<string, unknown>>): PartnerLeadAnswers {
  const clean: Record<string, string | null> = {};
  for (const field of PARTNER_LEAD_FIELDS) {
    const value = Object.hasOwn(sent, field) ? sent[field] : null;
    // Anything but text becomes something its rule refuses.
    const text = value === null || value === undefined ? '' : typeof value === 'string' ? withoutInvisible(value).trim() : '\u0000';
    clean[field] = text === '' ? null : text;
  }
  if (kind !== 'plus') clean.onPlatform = null;
  if (clean.website) clean.website = webAddress(clean.website) ?? clean.website;
  return clean as unknown as PartnerLeadAnswers;
}

export interface PartnerLeadProblem {
  readonly field: PartnerLeadField;
  /** For a log. Never carries what was typed. */
  readonly detail: string;
  readonly reason: string;
  readonly params?: Readonly<Record<string, number>>;
}

/** The first thing wrong with a cleaned lead, or null. */
export function partnerLeadProblem(kind: PartnerLeadKind, lead: PartnerLeadAnswers): PartnerLeadProblem | null {
  const problem = (
    field: PartnerLeadField,
    reason: string,
    params?: Readonly<Record<string, number>>,
  ): PartnerLeadProblem => ({
    field, detail: `The ${field} of the lead is not accepted.`, reason, ...(params ? { params } : {}),
  });

  const required = requiredLeadFields(kind);
  for (const field of PARTNER_LEAD_FIELDS) {
    const value = lead[field];
    if (value === null) {
      if (required.includes(field)) return problem(field, 'partner.lead.error.required');
      continue;
    }
    if (value.length > PARTNER_LEAD_MAX[field]) {
      return problem(field, 'partner.error.tooLong', { max: PARTNER_LEAD_MAX[field] });
    }
    // Lines are a note's; everything else is one line.
    const text = field === 'note' ? value.replace(/[\r\n\t]/g, '') : value;
    if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(text)) return problem(field, 'partner.error.characters');
  }
  if (lead.onPlatform && !['yes', 'no'].includes(lead.onPlatform)) return problem('onPlatform', 'partner.lead.error.required');
  // An operator writes to it from a link, where these three would add receivers and words.
  if (lead.email && (!isValidEmail(lead.email) || /[?&%]/.test(lead.email))) return problem('email', 'partner.error.email');
  if (lead.phone && !isPhoneNumber(lead.phone)) return problem('phone', 'partner.error.phone');
  if (lead.website && !webAddress(lead.website)) return problem('website', 'partner.lead.error.website');
  if (lead.countryCode && !COUNTRY_CODES.includes(lead.countryCode)) return problem('countryCode', 'partner.error.country');
  const regions = regionsOf(lead.countryCode);
  if (lead.region && regions.length > 0 && !regions.some(({ value }) => value === lead.region)) {
    return problem('region', 'partner.error.region');
  }
  if (lead.opportunity && !PARTNER_LEAD_OPPORTUNITIES[kind].includes(lead.opportunity)) {
    return problem('opportunity', 'partner.lead.error.required');
  }
  return null;
}
