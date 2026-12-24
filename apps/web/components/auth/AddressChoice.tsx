'use client';

/**
 * Web · components/auth/AddressChoice.tsx
 * What an account nobody confirmed holds, and whether to keep it.
 *
 * Asked of whoever followed a link mailed to its address. Nothing is chosen
 * beforehand: one answer gives up a site somebody may have worked on for
 * months, the other goes on with one a stranger may have made. Each says what
 * it costs before it is picked.
 * Layer: web.
 */

import { useId } from 'react';

import { Banner, BlockStack, Text, useLocale, useTranslate } from '@deservefirst/ui';

import { formatMerchantDate } from '../../app/format-merchant-date';
import type { AddressChoice as Choice, HeldThings } from '../../app/actions/confirm-address';

const CHOICES = ['keep', 'fresh'] as const;

const peopleKey = (count: number): string =>
  count === 0 ? 'auth.choice.people.none' : count === 1 ? 'auth.choice.people.one' : 'auth.choice.people.many';

export function AddressChoice({
  holds,
  value,
  disabled,
  onChange,
}: {
  readonly holds: HeldThings;
  readonly value: Choice | null;
  readonly disabled?: boolean;
  onChange(next: Choice): void;
}) {
  const t = useTranslate();
  const id = useId();
  // UTC, so the server and the browser write the same day.
  const locale = useLocale();

  return (
    <BlockStack gap="300">
      <Banner tone="info" title={t('auth.choice.title')}>
        <BlockStack gap="200">
          <Text as="p">{t('auth.choice.why')}</Text>
          {holds.stores.map((store, index) => (
            <Text as="p" key={index}>
              <strong>{store.name}</strong>
              <br />
              {t('auth.choice.made', { date: formatMerchantDate(store.createdAt, locale, { timeZone: 'UTC' }) ?? '' })}
              {' · '}
              {t(peopleKey(store.otherPeople), { count: store.otherPeople })}
            </Text>
          ))}
          {holds.companies.map((name) => (
            <Text as="p" key={name}>
              <strong>{name}</strong>
            </Text>
          ))}
        </BlockStack>
      </Banner>
      <fieldset className="df-opchoice" disabled={disabled}>
        <legend>
          <Text fontWeight="medium">{t('auth.choice.question')}</Text>
        </legend>
        {CHOICES.map((choice) => (
          <label key={choice} htmlFor={`${id}-${choice}`}>
            <input
              type="radio"
              id={`${id}-${choice}`}
              name={id}
              checked={value === choice}
              aria-labelledby={`${id}-${choice}-name`}
              aria-describedby={`${id}-${choice}-help`}
              onChange={() => onChange(choice)}
            />
            <BlockStack>
              <span id={`${id}-${choice}-name`}>
                <Text fontWeight="medium">{t(`auth.choice.${choice}`)}</Text>
              </span>
              <span id={`${id}-${choice}-help`}>
                <Text tone="subdued" variant="bodySm">{t(`auth.choice.${choice}.help`)}</Text>
              </span>
            </BlockStack>
          </label>
        ))}
      </fieldset>
    </BlockStack>
  );
}
