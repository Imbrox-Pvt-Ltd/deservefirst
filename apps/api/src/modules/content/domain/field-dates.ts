/**
 * Content · domain/field-dates.ts
 * The two forms of a date in a merchant's field, both sorting as they read.
 * Layer: domain (pure).
 */

import { publishMoment } from './publish-moment';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `2026-12-23`, or null for a day nobody has. */
export function calendarDate(text: string): string | null {
  const day = text.trim();
  if (!DATE.test(day)) return null;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day) ? day : null;
}

const OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;

/**
 * The instant in UTC. A time without an offset is refused: the store's clock,
 * the sender's and the server's would each make another moment of it.
 */
export function instantOf(text: string): string | null {
  const sent = text.trim();
  // The day is asked about on its own: with an offset, 30 February is read as 2 March.
  if (!OFFSET.test(sent.slice(-6)) || calendarDate(sent.slice(0, 10)) === null) return null;
  try {
    const at = publishMoment(sent, 'UTC');
    const iso = at?.toISOString() ?? null;
    // A year beyond four digits is written with a sign, and would sort before every other.
    return iso !== null && /^\d{4}-/.test(iso) ? iso : null;
  } catch {
    return null;
  }
}
