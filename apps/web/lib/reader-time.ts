'use client';

/**
 * Web · lib/reader-time.ts
 * The reader's own clock, for the pages of a person, which belong to no store.
 *
 * Only their browser knows it. So nothing is written until the page is there:
 * a time the server wrote on another clock would differ from the browser's, and
 * React would draw the page again. Inside a store, ask `useStoreTime`.
 * Layer: web/lib.
 */

import { useEffect, useState } from 'react';

import { useLocale } from '@deservefirst/ui';

import { formatMerchantDate } from '../app/format-merchant-date';

/** Writes a moment on the reader's clock; null until that clock is known. */
export function useReaderTime(): (
  value: string | null | undefined,
  options?: { readonly withTime?: boolean },
) => string | null {
  const locale = useLocale();
  const [timeZone, setTimeZone] = useState<string | null>(null);
  useEffect(() => setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone), []);
  return (value, { withTime = true } = {}) =>
    (timeZone ? formatMerchantDate(value, locale, { withTime, timeZone }) : null);
}
