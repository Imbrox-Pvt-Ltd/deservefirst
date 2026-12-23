/**
 * Web · app/format-merchant-date.ts
 * A calendar date in the reader's locale.
 *
 * `toLocaleDateString()` with no locale uses the SERVER's, which on this
 * platform is `en-US` — so a French seat read `12/21/2026` under a heading
 * that already said « Attendu le ». `EntityList` prints a date column as the
 * wire wrote it, which is an ISO timestamp. Both surfaces are route-owned:
 * the page is what hands the list its rows, and the detail is what formats
 * the one date the receiving screen shows.
 *
 * UTC, because these values are stored as midnight UTC. Formatting in the
 * server's zone would move the calendar day for anybody west of Greenwich.
 * Layer: web.
 */

export function formatMerchantDate(value: unknown, locale: string): string | null {
  if (value === null || value === undefined || value === '') return null;

  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);

  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** The same formatter, applied to one field of every list row. */
export function withMerchantDates<T extends Record<string, unknown>>(
  rows: readonly T[],
  field: string,
  locale: string,
): T[] {
  return rows.map((row) => {
    const formatted = formatMerchantDate(row[field], locale);
    return formatted === null ? row : { ...row, [field]: formatted };
  });
}
