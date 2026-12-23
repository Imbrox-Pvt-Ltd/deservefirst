/**
 * Storefront · domain/store-moment.ts
 * A moment as a theme is given it: on the store's clock, with its offset.
 *
 * `2026-07-01T00:30:00+02:00` is the same instant as the UTC it is stored as,
 * so nothing that reads it as a moment changes. What prints it no longer shows
 * the day before to a store east of Greenwich.
 * Layer: domain (pure).
 */

import { storeTimeFrom, usableTimeZone } from '@deservefirst/contracts';

const two = (part: number): string => String(Math.trunc(part)).padStart(2, '0');

/** Minutes the store's clock is ahead of UTC at this instant, summer time included. */
export function storeOffset(instant: Date, timeZone: string | null | undefined): number {
  const zone = usableTimeZone(timeZone);
  if (zone === 'UTC') return 0;
  const minute = Math.floor(instant.getTime() / 60_000);
  return Date.parse(`${storeTimeFrom(instant.toISOString(), zone)}Z`) / 60_000 - minute;
}

/** The moment on the store's clock, or null when there is none. UTC is written as it always was. */
export function storeMoment(value: unknown, timeZone: string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  const instant = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(instant.getTime())) return null;
  const offset = storeOffset(instant, timeZone);
  if (offset === 0) return instant.toISOString();
  const wall = new Date(instant.getTime() + offset * 60_000).toISOString().slice(0, 19);
  const size = Math.abs(offset);
  return `${wall}${offset < 0 ? '-' : '+'}${two(size / 60)}:${two(size % 60)}`;
}

const DAY_ALONE = /^\d{4}-\d{2}-\d{2}$/;
const SAYS_ITS_ZONE = /(?:\b(?:gmt|utc?|[ecmp][sd]t)|\dz|\d[+-]\d{2}:?\d{2})$/i;
const AT_AN_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/;

/**
 * What a theme pipes through `date`, written so that its own clock is known.
 *
 * The present and a timestamp are instants, and are put on the store's clock. A
 * text without a zone is a day or an hour somebody wrote, and keeps it: read in
 * the server's zone, `2026-07-01` was 30 June on a server in New York.
 */
export function writtenMoment(value: unknown, timeZone: string | null | undefined): unknown {
  if (value === 'now' || value === 'today') return storeMoment(new Date(), timeZone);
  if (value instanceof Date) return storeMoment(value, timeZone) ?? value;
  if (typeof value === 'number') return storeMoment(new Date(value * 1000), timeZone) ?? value;
  if (typeof value !== 'string') return value;

  const text = value.trim();
  if (/^\d+$/.test(text)) return storeMoment(new Date(Number(text) * 1000), timeZone) ?? value;
  if (DAY_ALONE.test(text)) return `${text}T00:00:00Z`;
  const read = new Date(text);
  if (Number.isNaN(read.getTime())) return value;
  if (SAYS_ITS_ZONE.test(text)) return AT_AN_OFFSET.test(text) ? text : read.toISOString();
  // Read again as UTC, so that an hour the server's own clock skips is kept.
  const written = new Date(`${text}${/\d{2}:\d{2}/.test(text) ? '' : ' 00:00'} UTC`);
  if (!Number.isNaN(written.getTime())) return written.toISOString();
  const asUtc = new Date(`${text}Z`);
  return Number.isNaN(asUtc.getTime()) ? value : asUtc.toISOString();
}
