/**
 * Contracts · partner-profile.ts
 * What a partner organization says about itself: its focus, where it is and how
 * to reach the person who set it up.
 *
 * The form and the API check the same rules here. Every part may be empty: the
 * organizations from before this have none of it and lose nothing by that.
 * Layer: contracts (pure).
 */

import { EMAIL_MAX } from './text-limits';
import { isValidEmail } from './email';
import { withoutInvisible } from './handles';

export const PARTNER_FOCUSES = ['build-stores', 'build-apps', 'build-themes', 'services', 'other'] as const;
export type PartnerFocus = (typeof PARTNER_FOCUSES)[number];

export interface PartnerProfile {
  readonly focus: PartnerFocus | null;
  readonly countryCode: string | null;
  /** Its code where the country is in `REGIONS`, otherwise as it was written. */
  readonly region: string | null;
  readonly jobTitle: string | null;
  readonly contactEmail: string | null;
  readonly phone: string | null;
  readonly address1: string | null;
  readonly address2: string | null;
  readonly city: string | null;
  readonly postalCode: string | null;
  readonly linkedinUrl: string | null;
  readonly facebookUrl: string | null;
}

export const EMPTY_PARTNER_PROFILE: PartnerProfile = {
  focus: null, countryCode: null, region: null, jobTitle: null, contactEmail: null, phone: null,
  address1: null, address2: null, city: null, postalCode: null, linkedinUrl: null, facebookUrl: null,
};

export const PARTNER_PROFILE_FIELDS = Object.keys(EMPTY_PARTNER_PROFILE) as readonly (keyof PartnerProfile)[];

/** Characters in each field. None is longer than its column. */
export const PARTNER_PROFILE_MAX: Readonly<Record<keyof PartnerProfile, number>> = {
  focus: 20, countryCode: 2, region: 100, jobTitle: 100, contactEmail: EMAIL_MAX, phone: 40,
  address1: 200, address2: 200, city: 100, postalCode: 20, linkedinUrl: 255, facebookUrl: 255,
};

/** ISO 3166-1, the officially assigned codes. Their names are the reader's language's business. */
export const COUNTRY_CODES: readonly string[] = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO ' +
  'FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE ' +
  'JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO ' +
  'MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW ' +
  'PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM ' +
  'TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

type Region = readonly [code: string, name: string, french?: string];

/** The countries whose regions we know, by their ISO 3166-2 codes without the country. */
const REGIONS: Readonly<Record<string, readonly Region[]>> = {
  US: [
    ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California', 'Californie'],
    ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'],
    ['DC', 'District of Columbia', 'District de Columbia'], ['FL', 'Florida', 'Floride'],
    ['GA', 'Georgia', 'Géorgie'], ['HI', 'Hawaii', 'Hawaï'], ['ID', 'Idaho'], ['IL', 'Illinois'],
    ['IN', 'Indiana'], ['IA', 'Iowa'], ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana', 'Louisiane'],
    ['ME', 'Maine'], ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'], ['MN', 'Minnesota'],
    ['MS', 'Mississippi'], ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'], ['NV', 'Nevada'],
    ['NH', 'New Hampshire'], ['NJ', 'New Jersey'], ['NM', 'New Mexico', 'Nouveau-Mexique'],
    ['NY', 'New York'], ['NC', 'North Carolina', 'Caroline du Nord'],
    ['ND', 'North Dakota', 'Dakota du Nord'], ['OH', 'Ohio'], ['OK', 'Oklahoma'], ['OR', 'Oregon'],
    ['PA', 'Pennsylvania', 'Pennsylvanie'], ['RI', 'Rhode Island'], ['SC', 'South Carolina', 'Caroline du Sud'],
    ['SD', 'South Dakota', 'Dakota du Sud'], ['TN', 'Tennessee'], ['TX', 'Texas'], ['UT', 'Utah'],
    ['VT', 'Vermont'], ['VA', 'Virginia', 'Virginie'], ['WA', 'Washington'],
    ['WV', 'West Virginia', 'Virginie-Occidentale'], ['WI', 'Wisconsin'], ['WY', 'Wyoming'],
  ],
  CA: [
    ['AB', 'Alberta'], ['BC', 'British Columbia', 'Colombie-Britannique'], ['MB', 'Manitoba'],
    ['NB', 'New Brunswick', 'Nouveau-Brunswick'], ['NL', 'Newfoundland and Labrador', 'Terre-Neuve-et-Labrador'],
    ['NT', 'Northwest Territories', 'Territoires du Nord-Ouest'], ['NS', 'Nova Scotia', 'Nouvelle-Écosse'],
    ['NU', 'Nunavut'], ['ON', 'Ontario'], ['PE', 'Prince Edward Island', 'Île-du-Prince-Édouard'],
    ['QC', 'Quebec', 'Québec'], ['SK', 'Saskatchewan'], ['YT', 'Yukon'],
  ],
  AU: [
    ['ACT', 'Australian Capital Territory', 'Territoire de la capitale australienne'],
    ['NSW', 'New South Wales', 'Nouvelle-Galles du Sud'], ['NT', 'Northern Territory', 'Territoire du Nord'],
    ['QLD', 'Queensland'], ['SA', 'South Australia', 'Australie-Méridionale'], ['TAS', 'Tasmania', 'Tasmanie'],
    ['VIC', 'Victoria'], ['WA', 'Western Australia', 'Australie-Occidentale'],
  ],
};

/** The regions to choose from, by name in this language. None: the country's are not known here. */
export function regionsOf(country: string | null, locale = 'en'): readonly { value: string; label: string }[] {
  const french = locale.startsWith('fr');
  return (Object.hasOwn(REGIONS, country ?? '') ? (REGIONS[country ?? ''] ?? []) : [])
    .map(([value, name, inFrench]) => ({ value, label: (french && inFrench) || name }))
    .sort((one, other) => one.label.localeCompare(other.label, locale));
}

/** Whose addresses each link may lead to, and those under them. */
const PROFILE_SITES = { linkedinUrl: ['linkedin.com'], facebookUrl: ['facebook.com', 'fb.com'] } as const;

/** A profile address: https, on that site by its host name, and no name or password hidden in it. */
export function profileLink(field: keyof typeof PROFILE_SITES, value: string): string | null {
  try {
    const url = new URL(value.trim());
    const onSite = PROFILE_SITES[field].some((site) => url.hostname === site || url.hostname.endsWith(`.${site}`));
    const plain = url.protocol === 'https:' && onSite && !url.username && !url.password;
    return plain ? url.href : null;
  } catch {
    return null;
  }
}

/** Digits with the marks people put between them, and an extension after them. */
const PHONE = /^\+?[\d ().\/-]{5,32}( ?(ext\.?|x|poste|#) ?\d{1,6})?$/i;

export const isPhoneNumber = (value: string): boolean => PHONE.test(value) && value.replace(/\D/g, '').length >= 5;

export interface PartnerProfileProblem {
  readonly field: keyof PartnerProfile;
  /** For a log. Never carries what was typed. */
  readonly detail: string;
  readonly reason: string;
  readonly params?: Readonly<Record<string, number>>;
}

/**
 * Trims every part, takes out what nobody sees (a number copied from a phone
 * often has a direction mark around it), and makes an empty one null. Only
 * the parts that were sent.
 */
export function cleanPartnerProfile(sent: Readonly<Record<string, unknown>>): Partial<PartnerProfile> {
  const clean: Record<string, string | null> = {};
  for (const field of PARTNER_PROFILE_FIELDS) {
    if (!Object.hasOwn(sent, field) || sent[field] === undefined) continue;
    const value = sent[field];
    // Anything but text becomes something its rule refuses.
    const text = value === null ? '' : typeof value === 'string' ? withoutInvisible(value).trim() : '\u0000';
    clean[field] = text === '' ? null : text;
  }
  for (const field of ['linkedinUrl', 'facebookUrl'] as const) {
    const value = clean[field];
    if (value) clean[field] = profileLink(field, value) ?? value;
  }
  return clean as Partial<PartnerProfile>;
}

/** The first thing wrong with a cleaned profile, or null. */
export function partnerProfileProblem(profile: PartnerProfile): PartnerProfileProblem | null {
  const problem = (
    field: keyof PartnerProfile,
    reason: string,
    params?: Readonly<Record<string, number>>,
  ): PartnerProfileProblem => ({
    field,
    detail: `The ${field} of the partner organization is not accepted.`,
    reason,
    ...(params ? { params } : {}),
  });

  for (const field of PARTNER_PROFILE_FIELDS) {
    const value = profile[field];
    if (value === null) continue;
    const max = PARTNER_PROFILE_MAX[field];
    if (value.length > max) return problem(field, 'partner.error.tooLong', { max });
    // One line of text each: nothing that ends a line or steers a screen.
    if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(value)) return problem(field, 'partner.error.characters');
  }
  const { focus, countryCode, region, contactEmail, phone, linkedinUrl, facebookUrl } = profile;
  if (focus && !PARTNER_FOCUSES.includes(focus)) return problem('focus', 'partner.error.focus');
  if (countryCode && !COUNTRY_CODES.includes(countryCode)) return problem('countryCode', 'partner.error.country');
  const regions = regionsOf(countryCode);
  if (region && (!countryCode || (regions.length > 0 && !regions.some(({ value }) => value === region)))) {
    return problem('region', 'partner.error.region');
  }
  if (contactEmail && !isValidEmail(contactEmail)) return problem('contactEmail', 'partner.error.email');
  if (phone && !isPhoneNumber(phone)) return problem('phone', 'partner.error.phone');
  if (linkedinUrl && !profileLink('linkedinUrl', linkedinUrl)) return problem('linkedinUrl', 'partner.error.linkedin');
  if (facebookUrl && !profileLink('facebookUrl', facebookUrl)) return problem('facebookUrl', 'partner.error.facebook');
  return null;
}
