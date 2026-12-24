'use client';

/**
 * Web · components/CustomDataSettings.tsx
 * Settings for custom data: a store's own fields, and its content types.
 *
 * Fields are defined here, for each kind of record that can carry them.
 * Content types have had screens of their own under Content since the module
 * was built, so this points at them; a rival editor for the same rows would
 * drift from the first.
 * Layer: web.
 */

import { FIELD_OWNERS, settingsPaths, type CustomFieldDefinition } from '@deservefirst/contracts';
import { Banner, BlockStack, InlineStack, Link, SettingsCard, Text, useTranslate } from '@deservefirst/ui';

import type { CustomDataView } from '../lib/custom-data-paths';
import { FieldDefinitionForm, type ContentTypeChoice } from './custom-fields/FieldDefinitionForm';
import { FieldDefinitionList } from './custom-fields/FieldDefinitionList';
import type { ErasedFieldDto } from './custom-fields/ErasedFields';
import type { HiddenFieldDto } from './custom-fields/HiddenFields';
import type { FieldReach } from './custom-fields/held-fields';

export interface CustomData {
  readonly view: CustomDataView | null;
  /** Null when they could not be read, which is not the same as having none. */
  readonly fields: readonly CustomFieldDefinition[] | null;
  readonly contentTypes: readonly ContentTypeChoice[] | null;
  /** Fields that were deleted and still hold values, for the kind of record that is open. */
  readonly hidden: readonly HiddenFieldDto[];
  readonly erased: readonly ErasedFieldDto[];
  /** How far the records reach that fill each field. */
  readonly reaches: readonly { readonly id: string; readonly reach: FieldReach }[];
  readonly canPublish: boolean;
}

export function CustomDataSettings({ handle, data }: { readonly handle: string; readonly data: CustomData }) {
  const t = useTranslate();
  const { view, fields, contentTypes, hidden, erased, reaches, canPublish } = data;

  if (!fields || !contentTypes) {
    return (
      <Banner tone="critical" title={t('customField.unread')}>
        <Text as="p">{t('customField.unread.body')}</Text>
      </Banner>
    );
  }

  if (view) {
    const own = fields.filter((field) => field.owner === view.owner);
    if (view.field === null) {
      return <FieldDefinitionList handle={handle} owner={view.owner} fields={own} hidden={hidden} erased={erased} canPublish={canPublish} />;
    }
    const field = own.find(({ id }) => id === view.field) ?? null;
    return (
      <FieldDefinitionForm
        key={view.field}
        handle={handle}
        owner={view.owner}
        field={field}
        contentTypes={contentTypes}
        hidden={hidden}
        reach={reaches.find(({ id }) => id === view.field)?.reach ?? 'draft'}
        canPublish={canPublish}
      />
    );
  }

  const count = contentTypes.length;
  return (
    <BlockStack gap="400">
      <SettingsCard title={t('customField.title')}>
        <BlockStack gap="300">
          <Text as="p" tone="subdued" variant="bodySm">
            {t('customField.lead')}
          </Text>
          {FIELD_OWNERS.map((owner) => (
            <InlineStack key={owner} align="space-between" gap="200">
              <Link url={settingsPaths.entityMetafields(handle, owner)}>{t(`customField.owner.${owner}`)}</Link>
              <Text as="span" tone="subdued">
                {fields.filter((field) => field.owner === owner).length}
              </Text>
            </InlineStack>
          ))}
        </BlockStack>
      </SettingsCard>
      <SettingsCard title={t('customField.contentTypes')}>
        <BlockStack gap="300">
          <Text as="p" tone="subdued" variant="bodySm">
            {t('settings.customData.lead')}
          </Text>
          <Text as="p">
            {count === 0
              ? t('settings.customData.none')
              : count === 1
                ? t('settings.customData.one')
                : t('settings.customData.many', { count })}{' '}
            <Link url={`/store/${handle}/content/metaobjects`}>{t('settings.customData.manage')}</Link>
          </Text>
        </BlockStack>
      </SettingsCard>
    </BlockStack>
  );
}
