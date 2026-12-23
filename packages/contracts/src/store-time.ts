/**
 * Contracts · store-time.ts
 * A moment, as the clock on the shop's wall shows it, and back again.
 *
 * Every time here is stored as a UTC instant. A date field shows a wall clock
 * and says nothing about whose. Two screens each guessed: one sliced the UTC
 * string and read it back in the browser's zone, so scheduling a post again
 * moved it by the offset; the other used the browser's zone throughout, so two
 * people scheduling "09:00" for one shop meant two different moments.
 *
 * The answer is the STORE's zone, always, in both directions. Twice a year that
 * clock is ambiguous: a skipped hour moves forward by the length of the gap,
 * and an hour that happens twice is the first of the two.
 * Layer: contracts (pure functions).
 */

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const DAY = 86_400_000;

/** A zone this runtime knows, or UTC. The caller names whichever was used. */
export function usableTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return timeZone;
  } catch {
    return 'UTC';
  }
}

/** The zone's wall clock at an instant, expressed as if it were UTC. */
function wallClock(instant: number, timeZone: string): number {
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
  return Date.UTC(
    read('year'), read('month') - 1, read('day'), read('hour'), read('minute'), read('second'),
  );
}

const offsetAt = (instant: number, timeZone: string): number =>
  wallClock(instant, timeZone) - Math.floor(instant / 1000) * 1000;

/** What a `datetime-local` field shows for this instant: `YYYY-MM-DDTHH:mm`. */
export function storeTimeFrom(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return '';
  const instant = new Date(iso).getTime();
  if (Number.isNaN(instant)) return '';
  return new Date(wallClock(instant, usableTimeZone(timeZone))).toISOString().slice(0, 16);
}

/** The instant a `datetime-local` value means in the store, or null if it is not one. */
export function instantFromStoreTime(local: string, timeZone: string): string | null {
  const match = LOCAL.exec(local);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wall = Date.UTC(year!, month! - 1, day!, hour!, minute!);
  // `Date.UTC` rolls 31 February into March; that is a typo, not a date.
  if (Number.isNaN(wall) || new Date(wall).toISOString().slice(0, 16) !== local) return null;

  const zone = usableTimeZone(timeZone);
  const before = offsetAt(wall - DAY, zone);
  const after = offsetAt(wall + DAY, zone);
  const real = [wall - before, wall - after].filter(
    (instant) => instant + offsetAt(instant, zone) === wall,
  );
  return new Date(real.length > 0 ? Math.min(...real) : wall - before).toISOString();
}

/** The next full or half hour, which is where a new schedule starts. */
export function nextHalfHour(now: number, timeZone: string): string {
  const half = 1_800_000;
  return storeTimeFrom(new Date((Math.floor(now / half) + 1) * half).toISOString(), timeZone);
}

/** A date a person reads, in the store's zone and the reader's language. */
export function formatStoreTime(
  iso: string | null | undefined,
  options: { readonly timeZone: string; readonly locale: string; readonly withTime?: boolean },
): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(options.locale, {
    timeZone: usableTimeZone(options.timeZone),
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(options.withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  }).format(date);
}
