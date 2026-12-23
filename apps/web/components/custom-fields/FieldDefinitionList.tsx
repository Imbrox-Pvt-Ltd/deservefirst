'use client';

/**
 * Web · components/custom-fields/FieldDefinitionList.tsx
 * The fields one kind of record has, in the order its form shows them.
 * Layer: web.
 */

import { settingsPaths, type CustomFieldDefinition, type FieldOwner } from '@deservefirst/contracts';
import { Badge, BlockStack, InlineStack, Link, SettingsCard, Text, useTranslate } from '@deservefirst/ui';

import { fieldPath } from '../../lib/custom-data-paths';

export function FieldDefinitionList({
  handle,
  owner,
  fields,
}: {
  readonly handle: string;
  readonly owner: FieldOwner;
  readonly fields: readonly CustomFieldDefinition[];
}) {
  const t = useTranslate();
  const heading = t(`customField.owner.${owner}`);
  return (
    <SettingsCard title={heading}>
      <BlockStack gap="400">
        <Link url={settingsPaths.customData(handle)}>{t('customField.back')}</Link>
        <Text as="p" tone="subdued" variant="bodySm">
          {t(`customField.lead.${owner}`)}
        </Text>
        {fields.length === 0 ? <Text as="p">{t('customField.none')}</Text> : null}
        {fields.map((field) => (
          <BlockStack key={field.id} gap="50">
            <InlineStack gap="200" blockAlign="center">
              <Link url={fieldPath(handle, owner, field.id)}>{field.name}</Link>
              <Badge>{t(`metaobject.fieldType.${field.type}`)}</Badge>
              {field.onStorefront ? null : <Badge tone="info">{t('customField.private')}</Badge>}
            </InlineStack>
            <Text as="p" tone="subdued" variant="bodySm" breakWord>
              {field.namespace}.{field.key}
            </Text>
          </BlockStack>
        ))}
        <Link url={settingsPaths.createMetafieldDefinition(handle, owner)}>{t('customField.add')}</Link>
      </BlockStack>
    </SettingsCard>
  );
}
