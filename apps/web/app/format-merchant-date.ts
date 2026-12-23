/**
 * Web · app/format-merchant-date.ts
 * Every date the admin shows, in the reader's language and the right zone.
 *
 * There are two kinds. A MOMENT — when a comment was left, a theme saved — is
 * shown on the store's clock: pass its zone. A CALENDAR DATE — the day a
 * delivery is due, a gift card ends — is stored as midnight UTC and has no
 * zone: pass none, or the day would move for anybody west of Greenwich.
 *
 * `toLocaleDateString()` with neither uses the SERVER's language and zone, so a
 * French reader got `12/21/2026`, and the browser then drew something else.
 * Layer: web.
 */

import { formatStoreTime } from '@deservefirst/contracts';

export interface DateOptions {
  /** The store's zone, for a moment. */
  readonly timeZone?: string;
  readonly withTime?: boolean;
}

export function formatMerchantDate(
  value: unknown,
  locale: string,
  { timeZone = 'UTC', withTime = false }: DateOptions = {},
): string | null {
  if (value === null || value === undefined || value === '') return null;
  return formatStoreTime(String(value), { timeZone, locale, withTime }) ?? String(value);
}

/** The same formatter, applied to one field of every list row. */
export function withMerchantDates<T extends Record<string, unknown>>(
  rows: readonly T[],
  field: string,
  locale: string,
  options?: DateOptions,
): T[] {
  return rows.map((row) => {
    const formatted = formatMerchantDate(row[field], locale, options);
    return formatted === null ? row : { ...row, [field]: formatted };
  });
}
