'use client';

/**
 * Web · components/account/AccessPausedNotice.tsx
 * Told to a colleague whose access waits for the owner: what, and whom to ask.
 *
 * They did nothing wrong and nothing is broken, so it is not an error.
 * Layer: web.
 */

import { Banner, Text, useLocale, useTranslate } from '@deservefirst/ui';

export interface PausedSeatDto {
  readonly storeNames: readonly string[];
  readonly ask: readonly string[];
}

export function AccessPausedNotice({ paused }: { readonly paused: readonly PausedSeatDto[] }) {
  const t = useTranslate();
  const and = new Intl.ListFormat(useLocale(), { type: 'conjunction' });
  const or = new Intl.ListFormat(useLocale(), { type: 'disjunction' });
  return (
    <Banner tone="info" title={t('access.paused.title')}>
      {paused.map((seat, index) => (
        <Text as="p" key={index}>
          {t(seat.ask.length > 0 ? 'access.paused.ask' : 'access.paused.owner', {
            stores: and.format(seat.storeNames),
            email: or.format(seat.ask),
          })}
        </Text>
      ))}
    </Banner>
  );
}
