/**
 * Storefront · domain/visitor-regions.ts
 * Where a visitor probably is, from the time zone of their own device.
 *
 * Nobody is asked: no address is looked up and no outside service is called.
 * It is an estimate, and it is worked out in the browser, so one kept page
 * serves every region. A device that names no place (`UTC`, as some browsers
 * say to protect their owner) is unknown, and unknown is treated as inside.
 *
 * The names are those of the IANA time zone database, old spellings included,
 * because browsers still answer with them. A time zone does not tell one state
 * of a country from another, so no region here is smaller than a country.
 * Layer: domain (pure).
 */

/** The European Economic Area is one answer: its countries are chosen together. */
export const REGION_ZONES = {
  EEA:
    'Africa/Ceuta America/Cayenne,Guadeloupe,Marigot,Martinique Arctic/Longyearbyen Asia/Famagusta,' +
    'Nicosia Atlantic/Azores,Canary,Jan_Mayen,Madeira,Reykjavik Europe/Amsterdam,Athens,Berlin,' +
    'Bratislava,Brussels,Bucharest,Budapest,Busingen,Copenhagen,Dublin,Helsinki,Lisbon,Ljubljana,' +
    'Luxembourg,Madrid,Malta,Mariehamn,Nicosia,Oslo,Paris,Prague,Riga,Rome,Sofia,Stockholm,Tallinn,Vaduz,' +
    'Vienna,Vilnius,Warsaw,Zagreb Indian/Mayotte,Reunion',
  GB: 'Europe/Belfast,London',
  CH: 'Europe/Zurich',
  US:
    'America/Adak,Anchorage,Atka,Boise,Chicago,Denver,Detroit,Fort_Wayne,Indiana/Indianapolis,' +
    'Indiana/Knox,Indiana/Marengo,Indiana/Petersburg,Indiana/Tell_City,Indiana/Vevay,Indiana/Vincennes,' +
    'Indiana/Winamac,Indianapolis,Juneau,Kentucky/Louisville,Kentucky/Monticello,Knox_IN,Los_Angeles,' +
    'Louisville,Menominee,Metlakatla,New_York,Nome,North_Dakota/Beulah,North_Dakota/Center,' +
    'North_Dakota/New_Salem,Phoenix,Shiprock,Sitka,Yakutat Pacific/Honolulu,Johnston US/Alaska,Aleutian,' +
    'Arizona,Central,East-Indiana,Eastern,Hawaii,Indiana-Starke,Michigan,Mountain,Pacific',
  CA:
    'America/Atikokan,Blanc-Sablon,Cambridge_Bay,Creston,Dawson,Dawson_Creek,Edmonton,Fort_Nelson,' +
    'Glace_Bay,Goose_Bay,Halifax,Inuvik,Iqaluit,Moncton,Montreal,Nipigon,Pangnirtung,Rainy_River,' +
    'Rankin_Inlet,Regina,Resolute,St_Johns,Swift_Current,Thunder_Bay,Toronto,Vancouver,Whitehorse,' +
    'Winnipeg,Yellowknife Canada/Atlantic,Central,Eastern,Mountain,Newfoundland,Pacific,Saskatchewan,' +
    'Yukon',
  BR:
    'America/Araguaina,Bahia,Belem,Boa_Vista,Campo_Grande,Cuiaba,Eirunepe,Fortaleza,Maceio,Manaus,' +
    'Noronha,Porto_Acre,Porto_Velho,Recife,Rio_Branco,Santarem,Sao_Paulo Brazil/Acre,DeNoronha,East,West',
  IN: 'Asia/Calcutta,Kolkata',
  AU:
    'Antarctica/Macquarie Australia/ACT,Adelaide,Brisbane,Broken_Hill,Canberra,Currie,Darwin,Eucla,' +
    'Hobart,LHI,Lindeman,Lord_Howe,Melbourne,NSW,North,Perth,Queensland,South,Sydney,Tasmania,Victoria,' +
    'West,Yancowinna',
  NZ: 'Antarctica/South_Pole Pacific/Auckland,Chatham',
  JP: 'Asia/Tokyo',
  KR: 'Asia/Seoul',
  SG: 'Asia/Singapore',
  ZA: 'Africa/Johannesburg',
} as const;

export type VisitorRegion = keyof typeof REGION_ZONES;

/** Everybody, wherever they are. */
export const EVERYWHERE = '*';

export const VISITOR_REGIONS = Object.keys(REGION_ZONES) as readonly VisitorRegion[];

export const isRegionChoice = (value: unknown): value is VisitorRegion | typeof EVERYWHERE =>
  value === EVERYWHERE || (typeof value === 'string' && Object.hasOwn(REGION_ZONES, value));
