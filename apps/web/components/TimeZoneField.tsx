'use client';

/**
 * Web · components/TimeZoneField.tsx
 * Choosing one of some four hundred time zones.
 *
 * The full list is a plain select. Beside it, typing a city or a zone's name
 * brings the matches up as buttons, because nobody scrolls through four hundred
 * lines to find Paris.
 * Layer: web.
 */

import { useState } from 'react';

import { BlockStack, Button, InlineStack, Select, Text, TextField, useTranslate } from '@deservefirst/ui';

const SHOWN = 8;

/** Accents and punctuation do not have to be typed: `sao paulo`, `los_angeles`. */
const plain = (text: string) =>
  text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[_/·,()]+/g, ' ').toLowerCase();

export function TimeZoneField({
  label,
  helpText,
  zones,
  value,
  disabled,
  onChange,
}: {
  readonly label: string;
  readonly helpText: string;
  readonly zones: readonly { readonly value: string; readonly label: string }[];
  readonly value: string;
  readonly disabled: boolean;
  readonly onChange: (zone: string) => void;
}) {
  const t = useTranslate();
  const [search, setSearch] = useState('');
  const terms = plain(search).split(' ').filter(Boolean);
  const matches =
    terms.length === 0
      ? []
      : zones.filter((zone) => {
          const words = plain(`${zone.label} ${zone.value}`);
          return terms.every((term) => words.includes(term));
        });
  // A zone saved before this list existed is still the store's zone.
  const listed = zones.some((zone) => zone.value === value)
    ? zones
    : [{ value, label: value }, ...zones];

  return (
    <BlockStack gap="200">
      <Select
        label={label}
        options={listed as { label: string; value: string }[]}
        value={value}
        disabled={disabled}
        onChange={onChange}
        helpText={helpText}
      />
      {disabled ? null : (
        <TextField
          label={t('settings.general.timezone.search')}
          value={search}
          autoComplete="off"
          placeholder={t('settings.general.timezone.search.example')}
          onChange={setSearch}
        />
      )}
      {matches.length > 0 ? (
        <InlineStack gap="200">
          {matches.slice(0, SHOWN).map((zone) => (
            <Button
              key={zone.value}
              size="slim"
              pressed={zone.value === value}
              onClick={() => {
                onChange(zone.value);
                setSearch('');
              }}
            >
              {zone.label}
            </Button>
          ))}
        </InlineStack>
      ) : null}
      {terms.length > 0 && matches.length !== 0 && matches.length <= SHOWN ? null : terms.length > 0 ? (
        <Text as="p" tone="subdued" variant="bodySm">
          {matches.length === 0
            ? t('settings.general.timezone.search.none', { search: search.trim() })
            : t('settings.general.timezone.search.more', { shown: SHOWN, total: matches.length })}
        </Text>
      ) : null}
    </BlockStack>
  );
}
