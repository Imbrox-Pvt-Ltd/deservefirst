'use client';

/**
 * Web · components/custom-fields/HiddenFields.tsx
 * Fields that were taken away and still hold values, and the one place where
 * those values can be destroyed.
 *
 * Says how many records hold one before it asks, and sends that number: if
 * there are others by now, nothing is erased and the new number is shown.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import type { FieldOwner } from '@deservefirst/contracts';
import { Badge, BlockStack, Button, Card, InlineStack, Text, useTranslate } from '@deservefirst/ui';

import { eraseHiddenValues } from '../../app/actions/custom-fields';
import { ConfirmDelete } from '../content/ConfirmDelete';

export interface HiddenFieldDto {
  /** A post's field has an id; one of a content type's is known by its key. */
  readonly id?: string;
  readonly namespace?: string;
  readonly key: string;
  readonly name: string;
  readonly type: string;
  readonly contentTypeId?: string | null;
  readonly records: number;
  /** Those of them readers have or will have, and would see it in again at once. */
  readonly published?: number;
}

/** How many records hold a value of it, in words. */
export function useHolds(): (field: HiddenFieldDto) => string {
  const t = useTranslate();
  return ({ records }) =>
    t(records === 0 ? 'hiddenField.holds.none' : records === 1 ? 'hiddenField.holds.one' : 'hiddenField.holds.many', { count: records });
}

export function HiddenFields({
  from, fields, disabled = false, held = false, onBringBack,
}: {
  readonly from: { readonly owner: FieldOwner } | { readonly contentTypeId: string };
  readonly fields: readonly HiddenFieldDto[];
  readonly disabled?: boolean;
  /**
   * Changing what readers see takes a right this person does not have: of every
   * field here, or only of those that published content `filled`.
   */
  readonly held?: boolean | 'filled';
  /** Puts the field back on the form it was taken from. Absent where adding it again does that. */
  onBringBack?(key: string): void;
}) {
  const t = useTranslate();
  const router = useRouter();
  const holds = useHolds();
  const [asked, setAsked] = useState<HiddenFieldDto | null>(null);
  if (fields.length === 0) return null;
  const filled = ({ published }: HiddenFieldDto) => held !== false && Boolean(published);

  return (
    <Card>
      <BlockStack gap="300">
        <Text as="h2" variant="headingSm">{t('hiddenField.title')}</Text>
        <Text as="p" tone="subdued" variant="bodySm">{t(onBringBack ? 'hiddenField.lead.type' : 'hiddenField.lead')}</Text>
        {fields.map((field) => (
          <BlockStack key={field.id ?? field.key} gap="100">
            <InlineStack align="space-between" blockAlign="center" gap="200">
              <InlineStack gap="200" blockAlign="center">
                <Text as="span" breakWord>{field.name}</Text>
                <Badge>{t(`metaobject.fieldType.${field.type}`)}</Badge>
                <Text as="span" tone="subdued" variant="bodySm">{holds(field)}</Text>
              </InlineStack>
              <InlineStack gap="200">
                {onBringBack ? (
                  <Button size="slim" disabled={disabled || filled(field)} accessibilityLabel={t('hiddenField.back.named', { name: field.name })} onClick={() => onBringBack(field.key)}>
                    {t('hiddenField.back')}
                  </Button>
                ) : null}
                <Button size="slim" tone="critical" disabled={disabled || held === true || filled(field)} accessibilityLabel={t('kit.about', { name: t('hiddenField.erase'), value: field.name })} onClick={() => setAsked(field)}>
                  {t('hiddenField.erase')}
                </Button>
              </InlineStack>
            </InlineStack>
            {held === 'filled' && filled(field) ? <Text as="p" tone="subdued" variant="bodySm">{t('hiddenField.held')}</Text> : null}
          </BlockStack>
        ))}
      </BlockStack>
      <ConfirmDelete
        open={asked !== null}
        title={t('hiddenField.erase.title', { name: asked?.name ?? '' })}
        body={asked ? `${holds(asked)} ${t('hiddenField.erase.body')}` : ''}
        run={() => eraseHiddenValues(from, asked!.id ?? asked!.key, asked!.records)}
        onClose={() => {
          setAsked(null);
          // A refusal names a new number; the list should show it too.
          router.refresh();
        }}
        onDone={() => {
          setAsked(null);
          router.refresh();
        }}
      />
    </Card>
  );
}
