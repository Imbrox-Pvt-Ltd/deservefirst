/**
 * Storefront · application/privacy-service.ts
 * Reading and changing what a store asks its visitors about cookies.
 * Layer: application.
 */

import { preferenceText } from '../domain/preferences';
import {
  BANNER_POSITIONS,
  BANNER_SCHEMES,
  BANNER_TEXT_MAX,
  BANNER_TITLE_MAX,
  NO_PRIVACY,
  OPT_OUT_TEXT_MAX,
  regionsOf,
  type CookieBanner,
  type OptOutPage,
  type PrivacyRefusal,
  type VisitorPrivacy,
} from '../domain/visitor-privacy';

type Field = 'regions' | 'title' | 'text';

export class PrivacyRefused extends Error {
  readonly status: number;
  readonly code: string;
  constructor(
    readonly reason: PrivacyRefusal,
    readonly pointer?: Field,
    readonly params: Readonly<Record<string, number>> = {},
  ) {
    super(`Privacy settings refused: ${reason}`);
    this.name = 'PrivacyRefused';
    const conflict = reason === 'privacy.error.changed';
    this.status = conflict ? 409 : 422;
    this.code = conflict ? 'conflict' : 'validation_failed';
  }
}

export interface PrivacyPorts {
  read(): Promise<VisitorPrivacy | null>;
  /** False when the stored version is no longer `next.version - 1`. */
  write(next: VisitorPrivacy): Promise<boolean>;
  changed(): Promise<void>;
}

type Given = Readonly<Record<string, unknown>>;

export class PrivacyService {
  constructor(private readonly ports: PrivacyPorts) {}

  async get(): Promise<VisitorPrivacy> {
    return (await this.ports.read()) ?? NO_PRIVACY;
  }

  /** Only the part that is named changes, and in it only what is named. */
  async save(input: {
    readonly banner?: unknown;
    readonly optOut?: unknown;
    readonly expectedVersion?: unknown;
  }): Promise<VisitorPrivacy> {
    const current = await this.get();
    if (typeof input.expectedVersion === 'number' && input.expectedVersion !== current.version) {
      throw new PrivacyRefused('privacy.error.changed');
    }
    const next: VisitorPrivacy = {
      banner: isGiven(input.banner) ? bannerFrom(input.banner, current.banner) : current.banner,
      optOut: isGiven(input.optOut) ? optOutFrom(input.optOut, current.optOut) : current.optOut,
      version: current.version + 1,
    };
    if (!(await this.ports.write(next))) throw new PrivacyRefused('privacy.error.changed');
    await this.ports.changed();
    return next;
  }
}

const isGiven = (value: unknown): value is Given => typeof value === 'object' && value !== null && !Array.isArray(value);

function bannerFrom(given: Given, current: CookieBanner): CookieBanner {
  return within({
    on: choice(given.on, [true, false], current.on),
    regions: regions(given.regions, current.regions),
    title: words(given.title, current.title, BANNER_TITLE_MAX, 'title'),
    text: words(given.text, current.text, BANNER_TEXT_MAX, 'text'),
    position: choice(given.position, BANNER_POSITIONS, current.position),
    scheme: choice(given.scheme, BANNER_SCHEMES, current.scheme),
  });
}

function optOutFrom(given: Given, current: OptOutPage): OptOutPage {
  return within({
    on: choice(given.on, [true, false], current.on),
    regions: regions(given.regions, current.regions),
    text: words(given.text, current.text, OPT_OUT_TEXT_MAX, 'text', true),
  });
}

/** Switched on for nowhere would say it is on while nobody ever sees it. */
function within<T extends CookieBanner | OptOutPage>(next: T): T {
  if (next.on && next.regions.length === 0) throw new PrivacyRefused('privacy.error.regions', 'regions');
  return next;
}

function choice<T>(value: unknown, known: readonly T[], current: T): T {
  if (value === undefined) return current;
  if (!known.includes(value as T)) throw new PrivacyRefused('privacy.error.choice');
  return value as T;
}

function regions(value: unknown, current: CookieBanner['regions']): CookieBanner['regions'] {
  if (value === undefined) return current;
  const known = regionsOf(value);
  if (!known) throw new PrivacyRefused('privacy.error.regions', 'regions');
  return known;
}

/** Plain text. Blank means our own words. */
function words(value: unknown, current: string | null, max: number, field: Field, lines = false): string | null {
  if (value === undefined) return current;
  const text = lines ? withLines(value) : preferenceText(value);
  if (text !== null && text.length > max) {
    throw new PrivacyRefused(field === 'title' ? 'privacy.error.titleLong' : 'privacy.error.textLong', field, { max });
  }
  return text;
}

function withLines(value: unknown): string | null {
  const text = (typeof value === 'string' ? value : '')
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .trim();
  return text === '' ? null : text;
}
