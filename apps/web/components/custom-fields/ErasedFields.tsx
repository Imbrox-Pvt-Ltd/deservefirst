'use client';

/**
 * Web · components/custom-fields/ErasedFields.tsx
 * Which removed fields had their values destroyed, by whom and when.
 *
 * It cannot be undone, so what is left is to be able to say who did it.
 * Layer: web.
 */

import { formatStoreTime } from '@deservefirst/contracts';
import { BlockStack, Card, Text, useTranslate } from '@deservefirst/ui';

import { useStoreClock } from '../StoreTime';

export interface ErasedFieldDto {
  readonly id: string;
  readonly name: string;
  readonly records: number;
  readonly by: string | null;
  readonly at: string;
}

export function ErasedFields({ erased }: { readonly erased: readonly ErasedFieldDto[] }) {
  const t = useTranslate();
  const clock = useStoreClock();
  if (erased.length === 0) return null;
  return (
    <Card>
      <BlockStack gap="300">
        <Text as="h2" variant="headingSm">{t('erasedField.title')}</Text>
        {erased.map(({ id, name, records, by, at }) => (
          <BlockStack key={id} gap="50">
            <Text as="p" breakWord>{t(records === 1 ? 'erasedField.one' : 'erasedField.many', { name, count: records })}</Text>
            <Text as="p" tone="subdued" variant="bodySm">
              {t('erasedField.by', { when: formatStoreTime(at, { ...clock, withTime: true }) ?? at, who: by ?? t('erasedField.nobody') })}
            </Text>
          </BlockStack>
        ))}
      </BlockStack>
    </Card>
  );
}
