'use client';

/**
 * Web · components/CustomDataSettings.tsx
 * Settings for custom data: a store's own fields, and its content types.
 *
 * Fields are defined here, for each kind of record that can carry them.
 * Content types are listed here and changed on their own screens, under this one;
 * a rival editor for the same rows would drift from the first.
 * Layer: web.
 */

import { FIELD_OWNERS, settingsPaths, type CustomFieldDefinition } from '@deservefirst/contracts';
import { Banner, BlockStack, Button, InlineStack, Link, SettingsCard, Text, useTranslate, type Translator } from '@deservefirst/ui';

import type { CustomDataView } from '../lib/custom-data-paths';
import { FieldDefinitionForm, type ContentTypeChoice } from './custom-fields/FieldDefinitionForm';
import { FieldDefinitionList } from './custom-fields/FieldDefinitionList';
import type { ErasedFieldDto } from './custom-fields/ErasedFields';
import type { HiddenFieldDto } from './custom-fields/HiddenFields';
import type { FieldReach } from './custom-fields/held-fields';

/** The page's own name and what is above it, for a list of fields or for one. */
export function customDataHead(t: Translator, handle: string, { view, fields }: CustomData) {
  if (!view) return null;
  const list = t(`customField.fields.${view.owner}`);
  return view.field === null
    ? { title: list, parent: { title: t('settings.section.custom_data'), href: settingsPaths.customData(handle) } }
    : {
        title: fields?.find(({ id }) => id === view.field)?.name ?? t('customField.addDefinition'),
        parent: { title: list, href: settingsPaths.entityMetafields(handle, view.owner) },
      };
}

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
          {contentTypes.length === 0 ? <Text as="p">{t('settings.customData.none')}</Text> : null}
          {contentTypes.map((type) => (
            <Link key={type.id} url={settingsPaths.metaobjectDefinition(handle, type)}>{type.name}</Link>
          ))}
          <div>
            <Button url={settingsPaths.createMetaobjectDefinition(handle)}>{t('customField.addDefinition')}</Button>
          </div>
        </BlockStack>
      </SettingsCard>
    </BlockStack>
  );
}
