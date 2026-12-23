/**
 * Content · domain/publish-moment.ts
 * Turning "9 March at 09:00" into the instant a merchant meant.
 *
 * Every time on this platform is stored in UTC. A date that arrives WITH an
 * offset already names an instant and is taken as it is. One that arrives
 * without — what a date field and most importers send — means nine o'clock on
 * the wall of the shop, and reading it in the server's own zone publishes a
 * launch hours early or late depending on where the process happens to run.
 *
 * Twice a year the wall clock lies. An hour that is skipped has no instant, so
 * it moves forward by the length of the gap; an hour that happens twice is the
 * first of the two. Both are what a calendar does.
 * Layer: domain (pure).
 */

import { ContentInvariantError } from './content';

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?)?$/;
// slow-pattern: the contract takes a moment of at most 64 characters.
const HAS_ZONE = /[T ]\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/i;
const DAY = 86_400_000;
/** Longer than any spelling of a moment, and refused before it is searched. */
const LONGEST = 64;

/** How far ahead of UTC this zone's wall clock is at an instant, in ms. */
function offsetAt(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant));
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const wall = Date.UTC(
    read('year'), read('month') - 1, read('day'), read('hour'), read('minute'), read('second'),
  );
  return wall - Math.floor(instant / 1000) * 1000;
}

/** A zone this runtime knows, or UTC: a bad setting must not block publishing. */
function usableZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return timeZone;
  } catch {
    return 'UTC';
  }
}

function invalid(field: string): ContentInvariantError {
  return new ContentInvariantError(
    field,
    'is not a date this platform can read',
    'content.publishDate.invalid',
  );
}

/** The instant a submitted date means, in a shop's own time zone. */
export function publishMoment(raw: unknown, timeZone: string, field = 'publishedAt'): Date | null {
  if (raw === null || raw === '') return null;
  const text = String(raw).trim();

  if (text.length > LONGEST) throw invalid(field);

  if (HAS_ZONE.test(text)) {
    const at = new Date(text);
    if (Number.isNaN(at.getTime())) throw invalid(field);
    return at;
  }

  const match = LOCAL.exec(text);
  if (!match) throw invalid(field);
  const [year, month, day, hour, minute, second] = match.slice(1).map((part) => Number(part ?? 0));
  const wall = Date.UTC(year!, month! - 1, day!, hour!, minute!, second!);

  // `Date.UTC` rolls 31 February into March; a date nobody has is a typo.
  const check = new Date(wall);
  if (
    check.getUTCMonth() !== month! - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    throw invalid(field);
  }

  const zone = usableZone(timeZone);
  const before = offsetAt(wall - DAY, zone);
  const after = offsetAt(wall + DAY, zone);
  const real = [wall - before, wall - after].filter(
    (instant) => instant + offsetAt(instant, zone) === wall,
  );

  // None is a skipped hour; the offset from before the change moves it on.
  return new Date(real.length > 0 ? Math.min(...real) : wall - before);
}
